import { describe, it, expect } from 'vitest';
import {
  VIQRC_SEASONS,
  normalizeWorldSkillsList,
  calculateSkillsPlacement,
  findTeamWorldSkills,
  computeTeamRadarAxes
} from './worldSkills.js';

const RAW_SAMPLE = [
  {
    rank: 1,
    team: {
      id: 173452,
      program: 'VIQRC',
      team: '95014X',
      teamName: 'GaGaGuGu',
      organization: 'STEM Cupertino',
      city: 'Cupertino',
      region: 'California',
      country: 'United States',
      gradeLevel: 'Middle School'
    },
    event: { sku: 'VE-IQ-26-65966', startDate: '2026-12-04' },
    scores: { score: 360, driver: 180, programming: 180 }
  },
  {
    rank: 2,
    team: {
      id: 192275,
      program: 'VIQRC',
      team: '86995G',
      teamName: '86995G',
      organization: 'Beijing Club',
      city: 'Beijing',
      region: 'Beijing',
      country: 'China',
      gradeLevel: 'Middle School'
    },
    event: { sku: 'RE-VIQRC-26-4433', startDate: '2026-12-18' },
    scores: { score: 358, driver: 182, programming: 176 }
  },
  {
    rank: 3,
    team: {
      id: 107157,
      program: 'VIQRC',
      team: '839A',
      teamName: '// Caution Tape Alpha //',
      organization: 'Caution Tape',
      city: 'Markham',
      region: 'Ontario',
      country: 'Canada',
      gradeLevel: 'Middle School'
    },
    event: { sku: 'RE-VIQRC-26-4211', startDate: '2026-12-01' },
    scores: { score: 300, driver: 160, programming: 140 }
  },
  {
    rank: 4,
    team: {
      id: 200001,
      program: 'VIQRC',
      team: '2285D',
      teamName: 'Ghostbots',
      organization: 'DC',
      city: 'Frisco',
      region: 'Texas',
      country: 'United States',
      gradeLevel: 'Middle School'
    },
    event: { sku: 'RE-VIQRC-26-4956', startDate: '2026-12-16' },
    scores: { score: 300, driver: 170, programming: 130 }
  }
];

describe('worldSkills.js - World Skills & Percentile Utilities', () => {
  it('exports official VIQRC season list with Level Up (203) first', () => {
    expect(VIQRC_SEASONS[0]).toMatchObject({ id: 203, name: 'Level Up' });
    expect(VIQRC_SEASONS.length).toBeGreaterThanOrEqual(4);
  });

  it('normalizes events.vex.com public skills payload cleanly', () => {
    const list = normalizeWorldSkillsList(RAW_SAMPLE);
    expect(list).toHaveLength(4);
    expect(list[0]).toMatchObject({
      rank: 1,
      teamId: 173452,
      teamNumber: '95014X',
      teamName: 'GaGaGuGu',
      organization: 'STEM Cupertino',
      country: 'United States',
      total: 360,
      driver: 180,
      programming: 180
    });
  });

  it('calculates World & Country placement using VEX tiebreakers (total -> programming -> driver)', () => {
    const list = normalizeWorldSkillsList(RAW_SAMPLE);

    // Total 300 with Programming 150 beats both 839A (prog 140) and 2285D (prog 130) -> World #3 / 5
    const placement = calculateSkillsPlacement(list, 150, 150, ['United States']);
    expect(placement.total).toBe(300);
    expect(placement.worldRank).toBe(3);
    expect(placement.worldTotal).toBe(5);
    // In United States: behind 95014X (360), ahead of 2285D (300, prog 130) -> Country #2 / 3
    expect(placement.countryRank).toBe(2);
    expect(placement.countryTotal).toBe(3);
  });

  it('finds a team in World Skills with exact country rank and percentiles', () => {
    const list = normalizeWorldSkillsList(RAW_SAMPLE);
    const info = findTeamWorldSkills(list, '2285d');
    expect(info).not.toBeNull();
    expect(info.worldRank).toBe(4);
    expect(info.worldTotal).toBe(4);
    expect(info.country).toBe('United States');
    expect(info.countryRank).toBe(2);
    expect(info.countryTotal).toBe(2);
    expect(info.driver).toBe(170);
    expect(info.programming).toBe(130);
  });

  it('computes 6 radar axes bounded 0..100 for Team Profile & Compare charts', () => {
    const list = normalizeWorldSkillsList(RAW_SAMPLE);
    const axes = computeTeamRadarAxes(
      {
        avgScore: 222.3,
        bestRank: 1,
        driver: 180,
        programming: 180,
        matchesPlayed: 44,
        awardsCount: 6
      },
      list
    );
    expect(axes).toHaveLength(6);
    for (const axis of axes) {
      expect(axis.percentile).toBeGreaterThanOrEqual(0);
      expect(axis.percentile).toBeLessThanOrEqual(100);
      expect(axis.valueDisplay).toBeTruthy();
    }
    expect(axes.find((a) => a.key === 'bestRank').percentile).toBe(100);
    expect(axes.find((a) => a.key === 'driver').percentile).toBeGreaterThanOrEqual(75);
  });
});
