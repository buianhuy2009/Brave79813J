import { describe, it, expect } from 'vitest';
import {
  resolveTeamNumber,
  isMatchScored,
  classifyMatchRound,
  extractCooperativeMatch,
  normalizeEventSkills,
  deriveMatchesPlayed,
  isEventCancelled,
  computeScoreDistribution,
  computeTop10Threshold,
  computeTeamQualStats,
  computeFinalistRankings
} from './viqrc.js';

describe('viqrc.js - VIQRC Parsing & Normalization', () => {
  describe('resolveTeamNumber', () => {
    it('extracts team number from team.name when team.code is grade token MS/ES/HS', () => {
      expect(resolveTeamNumber({ id: 197371, name: '62626V', code: 'MS' })).toBe('62626V');
      expect(resolveTeamNumber({ id: 189344, name: '20259A', code: 'ES' })).toBe('20259A');
      expect(resolveTeamNumber({ id: 155597, name: '79813J', code: 'HS' })).toBe('79813J');
    });

    it('rejects program tokens like VRC, VIQRC, VEXU, IQ', () => {
      expect(resolveTeamNumber({ code: 'MS' })).toBe('');
      expect(resolveTeamNumber({ code: 'ES' })).toBe('');
      expect(resolveTeamNumber({ code: 'VIQRC' })).toBe('');
      expect(resolveTeamNumber({ code: 'VRC' })).toBe('');
      expect(resolveTeamNumber({ code: 'VEXU' })).toBe('');
      expect(resolveTeamNumber({ code: 'IQ' })).toBe('');
      expect(resolveTeamNumber({ name: 'viqrc', code: 'ms' })).toBe('');
    });

    it('prefers digit-containing number -> name -> code -> item.team_number -> item.team', () => {
      expect(resolveTeamNumber({ number: '1234a', name: '9999z', code: 'MS' })).toBe('1234A');
      expect(resolveTeamNumber({ number: '', name: '62626v', code: 'MS' })).toBe('62626V');
      expect(resolveTeamNumber({ name: 'Alpha Bots', code: '2222b' })).toBe('2222B');
      expect(resolveTeamNumber({}, { team_number: ' 8666d ' })).toBe('8666D');
      expect(resolveTeamNumber({}, { team: '31057x' })).toBe('31057X');
    });

    it('falls back to non-grade string if no digits are present', () => {
      expect(resolveTeamNumber({ name: 'TEAM_ALPHA', code: 'MS' })).toBe('TEAM_ALPHA');
    });

    it('returns empty string for null/undefined/empty inputs', () => {
      expect(resolveTeamNumber(null, null)).toBe('');
      expect(resolveTeamNumber({}, {})).toBe('');
    });
  });

  describe('isMatchScored', () => {
    it('returns true when RobotEvents returns scored: false but alliance score > 0', () => {
      const match = {
        id: 1,
        round: 2,
        scored: false,
        alliances: [{ color: 'blue', score: 117, teams: [] }]
      };
      expect(isMatchScored(match)).toBe(true);
    });

    it('returns true when scored is explicitly true (even with score 0)', () => {
      expect(isMatchScored({ scored: true, alliances: [{ score: 0 }] })).toBe(true);
      expect(isMatchScored({ scored: true, score: 0 })).toBe(true);
    });

    it('returns true when top-level match.score > 0', () => {
      expect(isMatchScored({ scored: false, score: 85 })).toBe(true);
    });

    it('returns false for unscored matches with 0 or missing scores', () => {
      expect(isMatchScored({ scored: false, alliances: [{ score: 0 }] })).toBe(false);
      expect(isMatchScored({ scored: false, score: 0 })).toBe(false);
      expect(isMatchScored({ alliances: [{ teams: [] }] })).toBe(false);
      expect(isMatchScored(null)).toBe(false);
    });
  });

  describe('classifyMatchRound', () => {
    it('classifies numeric rounds: 1=practice, 2=qual, >=3 (incl 15)=finals', () => {
      expect(classifyMatchRound({ round: 1, name: 'Practice #1' })).toBe('practice');
      expect(classifyMatchRound({ round: 2, name: 'Qualification #4' })).toBe('qual');
      expect(classifyMatchRound({ round: 3, name: 'Quarterfinal' })).toBe('finals');
      expect(classifyMatchRound({ round: 6, name: 'Finals #1' })).toBe('finals');
      expect(classifyMatchRound({ round: 15, name: 'Match #1' })).toBe('finals');
    });

    it('falls back to match name when round is missing', () => {
      expect(classifyMatchRound({ name: 'Practice 2' })).toBe('practice');
      expect(classifyMatchRound({ name: 'Finals #1' })).toBe('finals');
      expect(classifyMatchRound({ name: 'Elimination 3' })).toBe('finals');
      expect(classifyMatchRound({ name: 'Match #5' })).toBe('finals');
      expect(classifyMatchRound({ name: 'Quals 7' })).toBe('qual');
      expect(classifyMatchRound({})).toBe('qual');
    });
  });

  describe('extractCooperativeMatch', () => {
    it('normalizes VIQRC cooperative match across 2 alliances with scored: false & score: 117', () => {
      const raw = {
        id: 5001,
        name: 'Quals #12',
        round: 2,
        matchnum: 12,
        instance: 1,
        field: 'Field 1',
        scheduled: '2026-10-26T09:00:00Z',
        started: '2026-10-26T09:02:00Z',
        scored: false,
        alliances: [
          {
            color: 'red',
            score: 117,
            teams: [{ team: { id: 101, name: '62626V', code: 'MS' }, sitting: false }]
          },
          {
            color: 'blue',
            score: 117,
            teams: [{ team: { id: 102, name: '79813J', code: 'MS' }, sitting: false }]
          }
        ]
      };

      const extracted = extractCooperativeMatch(raw);
      expect(extracted.id).toBe(5001);
      expect(extracted.roundType).toBe('qual');
      expect(extracted.isScored).toBe(true);
      expect(extracted.isOnField).toBe(false);
      expect(extracted.score).toBe(117);
      expect(extracted.field).toBe('Field 1');
      expect(extracted.teams).toHaveLength(2);
      expect(extracted.teams.map((t) => t.number)).toEqual(['62626V', '79813J']);
    });

    it('marks started unscored non-practice match as isOnField', () => {
      const raw = {
        id: 5002,
        name: 'Quals #13',
        round: 2,
        matchnum: 13,
        started: '2026-10-26T09:10:00Z',
        scored: false,
        alliances: [
          { score: 0, teams: [{ team: { id: 1, name: '111A', code: 'MS' } }, { team: { id: 2, name: '222B', code: 'MS' } }] }
        ]
      };
      const extracted = extractCooperativeMatch(raw);
      expect(extracted.isScored).toBe(false);
      expect(extracted.isOnField).toBe(true);

      const practice = extractCooperativeMatch({ ...raw, round: 1, name: 'Practice #1' });
      expect(practice.isOnField).toBe(false);
      expect(practice.roundType).toBe('practice');
    });

    it('deduplicates repeated teams within a match', () => {
      const raw = {
        id: 5003,
        round: 2,
        scored: true,
        alliances: [
          { score: 50, teams: [{ team: { id: 1, name: '79813J', code: 'MS' } }] },
          { score: 50, teams: [{ team: { id: 1, name: '79813J', code: 'MS' } }] }
        ]
      };
      const extracted = extractCooperativeMatch(raw);
      expect(extracted.teams).toHaveLength(1);
    });
  });

  describe('normalizeEventSkills', () => {
    it('merges split driver/programming records, prevents MS collapse, clamps attempts 0..3, and applies tiebreakers', () => {
      const rawSkills = [
        { id: 1, type: 'driver', score: 158, attempts: 3, team: { id: 10, name: '62626V', code: 'MS' } },
        { id: 2, type: 'programming', score: 92, attempts: 5, team: { id: 10, name: '62626V', code: 'MS' } },
        { id: 3, type: 'driver', score: 130, attempts: 2, team: { id: 11, name: '20259E', code: 'MS' } },
        { id: 4, type: 'programming', score: 120, attempts: 3, team: { id: 11, name: '20259E', code: 'MS' } },
        { id: 5, type: 'driver', score: 100, attempts: -1, team: { id: 12, name: '79813J', code: 'MS' } }
      ];
      const teamsList = [
        { id: 10, number: '62626V', team_name: 'Lemon', organization: 'Edison' },
        { id: 11, number: '20259E', team_name: 'SuperNova', organization: 'Cau Giay' },
        { id: 12, number: '79813J', team_name: 'Brave', organization: 'Brave Club' }
      ];

      const result = normalizeEventSkills(rawSkills, teamsList);
      expect(result).toHaveLength(3);

      // Both 20259E and 62626V have totalScore 250; higher progScore (120 > 92) wins tiebreaker
      expect(result[0].teamNumber).toBe('20259E');
      expect(result[0].rank).toBe(1);
      expect(result[0].totalScore).toBe(250);
      expect(result[0].teamName).toBe('SuperNova');
      expect(result[0].organization).toBe('Cau Giay');

      expect(result[1].teamNumber).toBe('62626V');
      expect(result[1].rank).toBe(2);
      expect(result[1].progAttempts).toBe(3); // clamped from 5

      expect(result[2].teamNumber).toBe('79813J');
      expect(result[2].rank).toBe(3);
      expect(result[2].driverAttempts).toBe(0); // clamped from -1
      expect(result[2].progScore).toBe(0);
    });

    it('handles pre-aggregated skills records', () => {
      const result = normalizeEventSkills([
        { id: 20, team: { name: '1234A', code: 'ES' }, scores: { driver: 80, programming: 40 } }
      ]);
      expect(result).toHaveLength(1);
      expect(result[0].driverScore).toBe(80);
      expect(result[0].progScore).toBe(40);
      expect(result[0].totalScore).toBe(120);
      expect(result[0].rank).toBe(1);
    });
  });

  describe('deriveMatchesPlayed', () => {
    it('prefers rankingRow.played when > 0', () => {
      expect(deriveMatchesPlayed({ played: 6, total_points: 500, average_points: 100 })).toBe(6);
    });

    it('derives from total_points / average_points when played is missing', () => {
      expect(deriveMatchesPlayed({ total_points: 550, average_points: 110 })).toBe(5);
    });

    it('falls back to counting scored qual matches for the team', () => {
      const matches = [
        { round: 2, scored: false, alliances: [{ score: 100, teams: [{ team: { name: '79813J', code: 'MS' } }] }] },
        { round: 2, scored: true, alliances: [{ score: 80, teams: [{ team: { name: '79813J', code: 'MS' } }] }] },
        { round: 1, scored: true, alliances: [{ score: 90, teams: [{ team: { name: '79813J', code: 'MS' } }] }] }, // practice excluded
        { round: 2, scored: false, alliances: [{ score: 0, teams: [{ team: { name: '79813J', code: 'MS' } }] }] } // unscored excluded
      ];
      expect(deriveMatchesPlayed({}, matches, '79813J')).toBe(2);
    });

    it('falls back to wins + losses + ties', () => {
      expect(deriveMatchesPlayed({ wins: 2, losses: 1, ties: 1 })).toBe(4);
      expect(deriveMatchesPlayed({})).toBe(0);
    });

    it('prefers actual scored qual match count over total_points/average_points when lowest scores are dropped', () => {
      // 12 qual matches played -> 3 dropped -> RobotEvents reports total/avg = 9 kept matches
      const twelveQuals = Array.from({ length: 12 }, (_, idx) => ({
        id: idx + 1,
        round: 2,
        matchnum: idx + 1,
        scored: false,
        alliances: [
          { score: 200 + idx * 5, teams: [{ team: { name: '2285D', code: 'MS' } }] },
          { score: 200 + idx * 5, teams: [{ team: { name: '999A', code: 'MS' } }] }
        ]
      }));
      const rankingRow = { total_points: 2381, average_points: 264.6, wins: 0, losses: 0, ties: 0 };
      expect(deriveMatchesPlayed(rankingRow, twelveQuals, '2285D')).toBe(12);
    });
  });

  describe('isEventCancelled', () => {
    it('detects cancelled flag or CANCELLED/CANCELED title text', () => {
      expect(isEventCancelled({ name: 'Regional Qualifier', canceled: true })).toBe(true);
      expect(isEventCancelled({ name: 'Regional Qualifier', cancelled: true })).toBe(true);
      expect(isEventCancelled({ name: 'CANCELLED - Spring League' })).toBe(true);
      expect(isEventCancelled({ name: 'City Event (Canceled)' })).toBe(true);
      expect(isEventCancelled({ name: 'Caution Tape VEX IQ Level Up League', canceled: false })).toBe(false);
      expect(isEventCancelled(null)).toBe(false);
    });
  });

  describe('computeScoreDistribution & computeTop10Threshold', () => {
    const sampleMatches = [10, 40, 60, 80, 100, 120, 140, 160, 200, 260].map((score, i) => ({
      id: i + 1,
      round: 2,
      matchnum: i + 1,
      scored: false,
      alliances: [
        { score, teams: [{ team: { name: '100A', code: 'MS' } }] },
        { score, teams: [{ team: { name: '200B', code: 'MS' } }] }
      ]
    }));

    it('buckets scored qual matches into histogram bins and excludes practice/unscored', () => {
      const withNoise = [
        ...sampleMatches,
        { id: 99, round: 1, scored: true, alliances: [{ score: 400, teams: [] }] }, // practice
        { id: 100, round: 2, scored: false, alliances: [{ score: 0, teams: [] }] }  // unscored
      ];
      const dist = computeScoreDistribution(withNoise);
      expect(dist.totalMatches).toBe(10);
      expect(dist.buckets.length).toBeGreaterThanOrEqual(4);
      const summedCount = dist.buckets.reduce((acc, b) => acc + b.count, 0);
      expect(summedCount).toBe(10);
      expect(dist.maxCount).toBeGreaterThan(0);
    });

    it('returns empty distribution when there are no scored matches', () => {
      const dist = computeScoreDistribution([]);
      expect(dist.totalMatches).toBe(0);
      expect(dist.buckets).toEqual([]);
    });

    it('computes 90th-percentile Top 10% score threshold when >= 5 scored matches exist', () => {
      expect(computeTop10Threshold(sampleMatches)).toBe(200);
      expect(computeTop10Threshold(sampleMatches.slice(0, 4))).toBeNull();
    });
  });

  describe('computeTeamQualStats', () => {
    it('computes lowScore, dropped matches using floor(played/4), and ordered score series per team', () => {
      // 8 qual matches for 79813J -> floor(8/4) = 2 lowest dropped (Q2: 50, Q5: 70)
      const scores = [120, 50, 180, 140, 70, 210, 160, 190];
      const matches = scores.map((score, idx) => ({
        id: idx + 1,
        round: 2,
        matchnum: idx + 1,
        name: `TeamWork #${idx + 1}`,
        scored: false,
        alliances: [
          { score, teams: [{ team: { name: '79813J', code: 'MS' } }] },
          { score, teams: [{ team: { name: '62626V', code: 'MS' } }] }
        ]
      }));
      // Add a practice match and a finals match that must NOT count toward qual low/dropped
      matches.push({
        id: 99,
        round: 1,
        matchnum: 1,
        name: 'Practice #1',
        scored: true,
        alliances: [{ score: 5, teams: [{ team: { name: '79813J', code: 'MS' } }] }]
      });
      matches.push({
        id: 100,
        round: 15,
        matchnum: 1,
        name: 'Final #1',
        scored: true,
        alliances: [{ score: 250, teams: [{ team: { name: '79813J', code: 'MS' } }] }]
      });

      const stats = computeTeamQualStats(matches);
      const t = stats.get('79813J');
      expect(t).toBeDefined();
      expect(t.lowScore).toBe(50);
      expect(t.dropped).toHaveLength(2);
      expect(t.dropped[0]).toEqual({ label: 'Q2', score: 50 });
      expect(t.dropped[1]).toEqual({ label: 'Q5', score: 70 });
      expect(t.series).toHaveLength(9); // 8 quals + 1 final for trajectory sparkline
      expect(t.series[8]).toEqual({ label: 'F1', score: 250, roundType: 'finals' });
    });
  });

  describe('computeFinalistRankings', () => {
    it('ranks scored finals alliances descending by score with resolved team names', () => {
      const matches = [
        {
          id: 1,
          round: 2,
          matchnum: 1,
          scored: true,
          alliances: [{ score: 300, teams: [{ team: { name: '111A' } }, { team: { name: '222B' } }] }]
        },
        {
          id: 2,
          round: 15,
          matchnum: 1,
          name: 'Match #1-1',
          scored: false,
          alliances: [
            { score: 260, teams: [{ team: { name: '79813J', code: 'MS' } }] },
            { score: 260, teams: [{ team: { name: '62626V', code: 'MS' } }] }
          ]
        },
        {
          id: 3,
          round: 15,
          matchnum: 2,
          name: 'Match #1-2',
          scored: false,
          alliances: [
            { score: 303, teams: [{ team: { name: '8395A', code: 'MS' } }] },
            { score: 303, teams: [{ team: { name: '994J', code: 'MS' } }] }
          ]
        }
      ];
      const teams = [
        { number: '8395A', team_name: 'Caution Tape Avocado' },
        { number: '994J', team_name: 'Just Why Not' },
        { number: '79813J', team_name: 'Brave Bot' }
      ];

      const finalists = computeFinalistRankings(matches, teams);
      expect(finalists).toHaveLength(2);
      expect(finalists[0].rank).toBe(1);
      expect(finalists[0].score).toBe(303);
      expect(finalists[0].teams[0]).toEqual({ number: '8395A', name: 'Caution Tape Avocado' });
      expect(finalists[1].rank).toBe(2);
      expect(finalists[1].score).toBe(260);
    });
  });
});
