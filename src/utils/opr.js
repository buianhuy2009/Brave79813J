/**
 * src/utils/opr.js - VIQRC Cooperative Mean OPR (Offensive Power Rating) Engine
 *
 * Implements regularized least-squares OPR calculation for VIQRC 2-team collaborative matches.
 * Normal equation formulation: (A^T A + lambda * I) * x = A^T * b
 * Solved via Gaussian elimination with partial pivoting in pure JS (zero external math dependencies).
 *
 * Uses shared VIQRC parsers from ./viqrc.js so:
 * - Finished matches with `scored: false` and score > 0 are included.
 * - Practice matches (`round === 1`) are excluded from official OPR and mean score.
 * - Grade/program tokens ("MS", "ES", etc.) never replace team numbers.
 */

import { isMatchScored, resolveTeamNumber, classifyMatchRound } from './viqrc.js';

/**
 * Solves a square linear system A * x = b using Gaussian elimination with partial pivoting.
 * @param {Array<Array<number>|Float64Array>} A - n x n coefficient matrix
 * @param {Array<number>|Float64Array} b - n-dimensional right-hand side vector
 * @returns {Array<number>} n-dimensional solution vector x
 */
export function solveLinearSystem(A, b) {
  const n = A.length;
  if (n === 0) return [];
  if (b.length !== n) {
    throw new Error(`Dimension mismatch: matrix is ${n}x${n} but vector has length ${b.length}`);
  }

  const M = new Array(n);
  for (let i = 0; i < n; i++) {
    M[i] = new Float64Array(n + 1);
    for (let j = 0; j < n; j++) {
      M[i][j] = A[i][j];
    }
    M[i][n] = b[i];
  }

  for (let k = 0; k < n; k++) {
    let maxRow = k;
    let maxVal = Math.abs(M[k][k]);
    for (let i = k + 1; i < n; i++) {
      const absVal = Math.abs(M[i][k]);
      if (absVal > maxVal) {
        maxVal = absVal;
        maxRow = i;
      }
    }

    if (maxRow !== k) {
      const temp = M[k];
      M[k] = M[maxRow];
      M[maxRow] = temp;
    }

    const pivot = M[k][k];
    if (Math.abs(pivot) < 1e-12) {
      continue;
    }

    for (let i = k + 1; i < n; i++) {
      const factor = M[i][k] / pivot;
      M[i][k] = 0;
      for (let j = k + 1; j <= n; j++) {
        M[i][j] -= factor * M[k][j];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const pivot = M[i][i];
    if (Math.abs(pivot) < 1e-12) {
      x[i] = 0;
    } else {
      const val = sum / pivot;
      x[i] = Number.isFinite(val) ? val : 0;
    }
  }

  return x;
}

/**
 * Normalizes any team representation (string, number, or object) to a clean team string key.
 * Rejects grade/program tokens via `resolveTeamNumber`.
 * @param {string|number|Object} team
 * @returns {string|null}
 */
export function normalizeTeamKey(team) {
  if (team == null) return null;
  if (typeof team === 'string' || typeof team === 'number') {
    const trimmed = String(team).trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof team === 'object') {
    const resolved = resolveTeamNumber(team);
    if (resolved) return resolved;
    if (team.team_name != null) {
      const name = String(team.team_name).trim().toUpperCase();
      if (name) return name;
    }
    if (team.id != null) {
      const id = String(team.id).trim();
      if (id) return id;
    }
  }
  return null;
}

/**
 * Extracts scored status, round classification, match score, and participating team keys.
 * Supports both RobotEvents API v2 nested alliances and simplified test fixtures.
 * @param {Object} match
 * @returns {{ isScored: boolean, roundType: 'practice'|'qual'|'finals', score: number, teamKeys: string[] } | null}
 */
export function parseMatch(match) {
  if (!match || typeof match !== 'object') return null;

  let score = 0;
  let teamKeys = [];
  const roundType = classifyMatchRound(match);

  if (Array.isArray(match.teams)) {
    teamKeys = match.teams
      .map((t) => {
        if (t && typeof t === 'object' && t.team) return normalizeTeamKey(t.team);
        return normalizeTeamKey(t);
      })
      .filter(Boolean);

    score = typeof match.score === 'number' && Number.isFinite(match.score) ? match.score : 0;
  } else if (Array.isArray(match.alliances) && match.alliances.length > 0) {
    let maxScore = null;
    for (const alliance of match.alliances) {
      if (!alliance) continue;
      if (typeof alliance.score === 'number' && Number.isFinite(alliance.score)) {
        maxScore = maxScore === null ? alliance.score : Math.max(maxScore, alliance.score);
      }
      const allianceTeams = Array.isArray(alliance.teams)
        ? alliance.teams
            .map((t) => {
              if (t && typeof t === 'object' && t.team) return normalizeTeamKey(t.team);
              return normalizeTeamKey(t);
            })
            .filter(Boolean)
        : [];
      if (allianceTeams.length > 0) {
        teamKeys.push(...allianceTeams);
      }
    }
    score = maxScore !== null
      ? maxScore
      : (typeof match.score === 'number' && Number.isFinite(match.score) ? match.score : 0);
  }

  let isScored = isMatchScored(match);
  if (!isScored && (match.status === 'scored' || match.status === 'completed')) {
    isScored = true;
  }

  teamKeys = Array.from(new Set(teamKeys));

  return { isScored, roundType, score, teamKeys };
}

/**
 * Helper to round a floating point number to a given number of decimal places.
 * @param {number} num
 * @param {number|null} [decimals=1]
 * @returns {number}
 */
export function roundTo(num, decimals = 1) {
  if (num == null || Number.isNaN(num) || !Number.isFinite(num)) return 0;
  if (decimals == null) return num;
  const factor = Math.pow(10, decimals);
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

/**
 * Calculates Cooperative Mean Offensive Power Rating (OPR) for VIQRC teamwork matches.
 * Excludes practice matches (`roundType === 'practice'`) and unscored matches.
 *
 * @param {Array<string|number|Object>} [teams=[]]
 * @param {Array<Object>} [matches=[]]
 * @param {number|Object} [options={}]
 * @returns {Record<string, number>}
 */
export function calculateOPR(teams = [], matches = [], options = {}) {
  let lambda = 1e-4;
  let decimals = 1;

  if (typeof options === 'number') {
    lambda = options;
  } else if (typeof options === 'object' && options !== null) {
    if (options.lambda !== undefined) lambda = options.lambda;
    if (options.decimals !== undefined) decimals = options.decimals;
  }

  const teamKeySet = new Set();
  if (Array.isArray(teams)) {
    for (const t of teams) {
      const key = normalizeTeamKey(t);
      if (key) teamKeySet.add(key);
    }
  }

  const parsedMatches = [];
  if (Array.isArray(matches)) {
    for (const m of matches) {
      const parsed = parseMatch(m);
      if (parsed && parsed.isScored && parsed.roundType !== 'practice' && parsed.teamKeys.length > 0) {
        parsedMatches.push(parsed);
        for (const k of parsed.teamKeys) {
          teamKeySet.add(k);
        }
      }
    }
  }

  const teamList = Array.from(teamKeySet).sort();
  const n = teamList.length;
  if (n === 0) return {};

  const teamIndex = new Map();
  teamList.forEach((k, i) => teamIndex.set(k, i));

  const G = Array.from({ length: n }, () => new Float64Array(n));
  const y = new Float64Array(n);

  for (const match of parsedMatches) {
    const { score, teamKeys } = match;
    for (const t1 of teamKeys) {
      const i = teamIndex.get(t1);
      if (i === undefined) continue;
      y[i] += score;
      for (const t2 of teamKeys) {
        const j = teamIndex.get(t2);
        if (j === undefined) continue;
        G[i][j] += 1;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    G[i][i] += lambda;
  }

  const x = solveLinearSystem(G, y);

  const result = {};
  for (let i = 0; i < n; i++) {
    const rawVal = x[i];
    result[teamList[i]] = decimals != null ? roundTo(rawVal, decimals) : rawVal;
  }

  return result;
}

/**
 * Computes arithmetic mean score across scored non-practice matches.
 * @param {Array<Object>} matches
 * @returns {number}
 */
export function calculateMeanScore(matches = []) {
  if (!Array.isArray(matches) || matches.length === 0) return 0;
  let totalScore = 0;
  let count = 0;
  for (const m of matches) {
    const parsed = parseMatch(m);
    if (parsed && parsed.isScored && parsed.roundType !== 'practice') {
      totalScore += parsed.score;
      count++;
    }
  }
  return count > 0 ? totalScore / count : 0;
}

/**
 * Computes arithmetic mean across an OPR result mapping.
 * @param {Record<string, number>} oprMap
 * @returns {number}
 */
export function calculateMeanOPR(oprMap = {}) {
  if (!oprMap || typeof oprMap !== 'object') return 0;
  const values = Object.values(oprMap);
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, val) => acc + (typeof val === 'number' && Number.isFinite(val) ? val : 0), 0);
  return sum / values.length;
}
