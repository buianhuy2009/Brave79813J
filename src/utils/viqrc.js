/**
 * src/utils/viqrc.js - Single source of truth for VIQRC Level Up data parsing.
 *
 * Handles verified RobotEvents API v2 quirks:
 * - `team.code` contains grade tokens ("MS", "ES", "HS") in skills/event payloads;
 *   team numbers live in `team.name` or `team.number`.
 * - Finished VIQRC matches often report `scored: false` even when alliance score > 0.
 * - Match rounds: 1 = practice, 2 = qualification, >= 3 (including 15) = finals.
 * - Rankings omit `played` and report 0-0-0 W-L-T for cooperative VIQRC divisions.
 */

const GRADE_OR_PROGRAM_TOKENS = new Set([
  'MS',
  'ES',
  'HS',
  'VRC',
  'VIQRC',
  'VEXU',
  'IQ'
]);

const HAS_DIGIT = /\d/;

function cleanToken(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).trim().toUpperCase();
}

function isGradeOrProgramToken(token) {
  return GRADE_OR_PROGRAM_TOKENS.has(token);
}

/**
 * Resolves a clean uppercase VIQRC team number from diverse RobotEvents schemas.
 * Explicitly rejects grade/program tokens ("MS", "ES", "HS", "VRC", "VIQRC", "VEXU", "IQ").
 *
 * Priority:
 * 1. Digit-containing `teamObj.number` -> `teamObj.name` -> `teamObj.code` -> `item.team_number` -> string `item.team`
 * 2. Non-grade fallback in the same priority order.
 *
 * @param {Object|string|null} [teamObj={}]
 * @param {Object|null} [item={}]
 * @returns {string}
 */
export function resolveTeamNumber(teamObj = {}, item = {}) {
  const safeItem = item && typeof item === 'object' ? item : {};
  let obj = {};
  let directStr = '';

  if (typeof teamObj === 'string' || typeof teamObj === 'number') {
    directStr = cleanToken(teamObj);
  } else if (teamObj && typeof teamObj === 'object') {
    obj = teamObj;
  } else if (safeItem.team && typeof safeItem.team === 'object') {
    obj = safeItem.team;
  }

  const candidates = [
    directStr,
    cleanToken(obj.number),
    cleanToken(obj.name),
    cleanToken(obj.code),
    cleanToken(safeItem.team_number),
    typeof safeItem.team === 'string' || typeof safeItem.team === 'number'
      ? cleanToken(safeItem.team)
      : ''
  ].filter(Boolean);

  // Pass 1: Prefer digit-containing non-grade tokens
  for (const token of candidates) {
    if (!isGradeOrProgramToken(token) && HAS_DIGIT.test(token)) {
      return token;
    }
  }

  // Pass 2: Fallback to any non-grade token
  for (const token of candidates) {
    if (!isGradeOrProgramToken(token)) {
      return token;
    }
  }

  return '';
}

/**
 * Determines whether a VIQRC match has been scored.
 * RobotEvents API v2 frequently returns `scored: false` even when `alliances[0].score > 0`.
 *
 * @param {Object|null} match
 * @returns {boolean}
 */
export function isMatchScored(match) {
  if (!match || typeof match !== 'object') return false;
  if (match.scored === true) return true;
  if (typeof match.score === 'number' && match.score > 0) return true;

  if (Array.isArray(match.alliances)) {
    for (const alliance of match.alliances) {
      if (alliance && typeof alliance.score === 'number' && alliance.score > 0) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Classifies a VIQRC match round into 'practice' | 'qual' | 'finals'.
 * RobotEvents v2 uses round=1 (practice), round=2 (qualification), round>=3 (finals, incl. 15).
 *
 * @param {Object|null} match
 * @returns {'practice' | 'qual' | 'finals'}
 */
export function classifyMatchRound(match) {
  if (!match || typeof match !== 'object') return 'qual';

  if (typeof match.round === 'number' && Number.isFinite(match.round)) {
    if (match.round === 1) return 'practice';
    if (match.round === 2) return 'qual';
    if (match.round >= 3) return 'finals';
  }

  const name = String(match.name || '');
  if (/practice/i.test(name)) return 'practice';
  if (/final|elim|match\s*#/i.test(name)) return 'finals';

  return 'qual';
}

/**
 * Normalizes a VIQRC 2-team cooperative match from either 1 or 2 alliance entries
 * (or a flat `teams` array) into a consistent shape.
 *
 * @param {Object} match
 * @returns {{
 *   id: number|string|null,
 *   name: string,
 *   round: number|null,
 *   roundType: 'practice' | 'qual' | 'finals',
 *   matchnum: number|null,
 *   instance: number|null,
 *   field: string,
 *   scheduled: string|null,
 *   started: string|null,
 *   isScored: boolean,
 *   isOnField: boolean,
 *   score: number,
 *   teams: Array<{ id: number|string|null, number: string, name: string, sitting: boolean }>
 * }}
 */
export function extractCooperativeMatch(match) {
  if (!match || typeof match !== 'object') {
    return {
      id: null,
      name: '',
      round: null,
      roundType: 'qual',
      matchnum: null,
      instance: null,
      field: '',
      scheduled: null,
      started: null,
      isScored: false,
      isOnField: false,
      score: 0,
      teams: []
    };
  }

  const seenNumbers = new Set();
  const teams = [];
  let maxScore = null;

  const pushTeamEntry = (entry) => {
    if (!entry) return;
    const isWrapper = typeof entry === 'object' && entry.team !== undefined;
    const teamObj = isWrapper ? entry.team : entry;
    const number = resolveTeamNumber(teamObj, isWrapper ? entry : {});
    if (!number || seenNumbers.has(number)) return;
    seenNumbers.add(number);

    const obj = teamObj && typeof teamObj === 'object' ? teamObj : {};
    teams.push({
      id: obj.id ?? null,
      number,
      name: obj.name || obj.team_name || number,
      sitting: Boolean(isWrapper && entry.sitting)
    });
  };

  if (Array.isArray(match.alliances) && match.alliances.length > 0) {
    for (const alliance of match.alliances) {
      if (!alliance) continue;
      if (typeof alliance.score === 'number' && Number.isFinite(alliance.score)) {
        maxScore = maxScore === null ? alliance.score : Math.max(maxScore, alliance.score);
      }
      if (Array.isArray(alliance.teams)) {
        for (const entry of alliance.teams) {
          pushTeamEntry(entry);
        }
      }
    }
  } else if (Array.isArray(match.teams)) {
    for (const entry of match.teams) {
      pushTeamEntry(entry);
    }
  }

  const score = maxScore !== null
    ? maxScore
    : (typeof match.score === 'number' && Number.isFinite(match.score) ? match.score : 0);

  const isScored = isMatchScored(match);
  const roundType = classifyMatchRound(match);
  const isOnField = Boolean(match.started) && !isScored && roundType !== 'practice';

  return {
    id: match.id ?? null,
    name: match.name || (match.matchnum != null ? `Match #${match.matchnum}` : ''),
    round: typeof match.round === 'number' ? match.round : null,
    roundType,
    matchnum: typeof match.matchnum === 'number' ? match.matchnum : null,
    instance: typeof match.instance === 'number' ? match.instance : null,
    field: match.field || '',
    scheduled: match.scheduled || null,
    started: match.started || null,
    isScored,
    isOnField,
    score,
    teams
  };
}

function clampAttempts(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, Math.round(n)));
}

/**
 * Normalizes event skills records (both split `driver`/`programming` rows and
 * pre-aggregated objects), enriches team metadata from `teamsList`, clamps attempts
 * to `0..3`, sorts by official VIQRC tiebreakers (`total` -> `programming` -> `driver`),
 * and assigns 1-based ranks.
 *
 * @param {Array<Object>} [rawSkills=[]]
 * @param {Array<Object>} [teamsList=[]]
 * @returns {Array<{
 *   id: number|string,
 *   rank: number,
 *   teamNumber: string,
 *   teamName: string,
 *   organization: string,
 *   driverScore: number,
 *   driverAttempts: number,
 *   progScore: number,
 *   progAttempts: number,
 *   totalScore: number
 * }>}
 */
export function normalizeEventSkills(rawSkills = [], teamsList = []) {
  if (!Array.isArray(rawSkills) || rawSkills.length === 0) return [];

  const metaById = new Map();
  const metaByNumber = new Map();

  if (Array.isArray(teamsList)) {
    for (const t of teamsList) {
      if (!t || typeof t !== 'object') continue;
      const num = resolveTeamNumber(t);
      const info = {
        teamName: t.team_name || t.name || '',
        organization: t.organization || ''
      };
      if (t.id != null) metaById.set(t.id, info);
      if (num) metaByNumber.set(num, info);
    }
  }

  const teamMap = new Map();

  for (const item of rawSkills) {
    if (!item || typeof item !== 'object') continue;
    const teamNumber = resolveTeamNumber(item.team, item);
    if (!teamNumber) continue;

    const teamObj = item.team && typeof item.team === 'object' ? item.team : {};
    if (!teamMap.has(teamNumber)) {
      const meta = (teamObj.id != null && metaById.get(teamObj.id))
        || metaByNumber.get(teamNumber)
        || {};

      teamMap.set(teamNumber, {
        id: teamObj.id ?? item.id ?? teamNumber,
        teamNumber,
        teamName: meta.teamName || teamObj.team_name || teamNumber,
        organization: meta.organization || teamObj.organization || '',
        driverScore: 0,
        driverAttempts: 0,
        progScore: 0,
        progAttempts: 0,
        totalScore: 0
      });
    }

    const entry = teamMap.get(teamNumber);
    const hasExplicitAttempts = typeof item.attempts === 'number' && Number.isFinite(item.attempts);

    if (item.type === 'driver') {
      const score = Number(item.score ?? item.scores?.score ?? 0) || 0;
      const attempts = clampAttempts(hasExplicitAttempts ? item.attempts : (score > 0 ? 1 : 0));
      if (score > entry.driverScore) entry.driverScore = score;
      entry.driverAttempts = Math.max(entry.driverAttempts, attempts);
    } else if (item.type === 'programming') {
      const score = Number(item.score ?? item.scores?.score ?? 0) || 0;
      const attempts = clampAttempts(hasExplicitAttempts ? item.attempts : (score > 0 ? 1 : 0));
      if (score > entry.progScore) entry.progScore = score;
      entry.progAttempts = Math.max(entry.progAttempts, attempts);
    } else {
      const drv = Number(item.scores?.driver ?? item.driver ?? 0) || 0;
      const prg = Number(item.scores?.programming ?? item.programming ?? 0) || 0;
      const drvAtt = clampAttempts(
        item.driverAttempts ?? item.scores?.driverAttempts ?? (drv > 0 ? 1 : 0)
      );
      const prgAtt = clampAttempts(
        item.progAttempts ?? item.scores?.progAttempts ?? (prg > 0 ? 1 : 0)
      );
      if (drv > entry.driverScore) entry.driverScore = drv;
      if (prg > entry.progScore) entry.progScore = prg;
      entry.driverAttempts = Math.max(entry.driverAttempts, drvAtt);
      entry.progAttempts = Math.max(entry.progAttempts, prgAtt);
    }

    entry.totalScore = entry.driverScore + entry.progScore;
  }

  const sorted = Array.from(teamMap.values()).sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.progScore !== a.progScore) return b.progScore - a.progScore;
    if (b.driverScore !== a.driverScore) return b.driverScore - a.driverScore;
    return a.teamNumber.localeCompare(b.teamNumber);
  });

  return sorted.map((entry, idx) => ({
    ...entry,
    rank: idx + 1
  }));
}

/**
 * Derives matches played for a VIQRC ranking row (where RobotEvents omits `played`).
 *
 * Priority:
 * 1. `rankingRow.played` if > 0
 * 2. `Math.round(total_points / average_points)` if both > 0
 * 3. Count of appearances in `scoredQualMatches` for `teamNumber`
 * 4. `wins + losses + ties`
 *
 * @param {Object|null} rankingRow
 * @param {Array<Object>} [scoredQualMatches=[]]
 * @param {string} [teamNumber='']
 * @returns {number}
 */
export function deriveMatchesPlayed(rankingRow, scoredQualMatches = [], teamNumber = '') {
  const row = rankingRow && typeof rankingRow === 'object' ? rankingRow : {};

  if (typeof row.played === 'number' && Number.isFinite(row.played) && row.played > 0) {
    return row.played;
  }

  const avg = Number(row.average_points);
  const total = Number(row.total_points);
  if (Number.isFinite(avg) && avg > 0 && Number.isFinite(total) && total > 0) {
    return Math.round(total / avg);
  }

  const target = cleanToken(teamNumber || resolveTeamNumber(row.team, row));
  if (target && Array.isArray(scoredQualMatches) && scoredQualMatches.length > 0) {
    let count = 0;
    for (const match of scoredQualMatches) {
      if (!match || typeof match !== 'object') continue;
      // Support both raw RobotEvents matches and pre-extracted cooperative matches
      const scored = typeof match.isScored === 'boolean' ? match.isScored : isMatchScored(match);
      const roundType = match.roundType || classifyMatchRound(match);
      if (!scored || roundType !== 'qual') continue;

      const teams = Array.isArray(match.alliances)
        ? extractCooperativeMatch(match).teams
        : (Array.isArray(match.teams) ? match.teams : []);

      const hasTeam = teams.some((t) => {
        if (typeof t === 'string') return cleanToken(t) === target;
        return resolveTeamNumber(t?.team || t, t) === target;
      });
      if (hasTeam) count += 1;
    }
    if (count > 0) return count;
  }

  const wins = Number(row.wins) || 0;
  const losses = Number(row.losses) || 0;
  const ties = Number(row.ties) || 0;
  return wins + losses + ties;
}
