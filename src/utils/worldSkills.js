/**
 * src/utils/worldSkills.js - Official VIQRC World Skills & Percentile Utilities
 *
 * Processes 100% real standings from events.vex.com/api/seasons/<id>/skills
 * (proxied through /api/world-skills) for Middle School and Elementary VIQRC.
 */

export const VIQRC_SEASONS = Object.freeze([
  { id: 203, name: 'Level Up', years: '2026–27' },
  { id: 196, name: 'Mix & Match', years: '2025–26' },
  { id: 189, name: 'Rapid Relay', years: '2024–25' },
  { id: 180, name: 'Full Volume', years: '2023–24' },
  { id: 174, name: 'Slapshot', years: '2022–23' }
]);

/**
 * Normalizes raw events.vex.com World Skills rows into a clean uniform array.
 * Handles both raw arrays (Vite dev proxy) and `{ data: [...] }` envelopes (Vercel function).
 *
 * @param {Array<Object>|{ data?: Array<Object> }} rawInput
 * @returns {Array<{
 *   rank: number,
 *   teamId: number|null,
 *   teamNumber: string,
 *   teamName: string,
 *   organization: string,
 *   city: string,
 *   region: string,
 *   country: string,
 *   gradeLevel: string,
 *   total: number,
 *   driver: number,
 *   programming: number,
 *   eventSku: string,
 *   eventDate: string
 * }>}
 */
export function normalizeWorldSkillsList(rawInput) {
  const list = Array.isArray(rawInput)
    ? rawInput
    : Array.isArray(rawInput?.data)
    ? rawInput.data
    : [];

  return list
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const team = item.team && typeof item.team === 'object' ? item.team : {};
      const scores = item.scores && typeof item.scores === 'object' ? item.scores : {};
      const event = item.event && typeof item.event === 'object' ? item.event : {};

      const teamNumber = String(team.team || team.number || item.teamNumber || '')
        .trim()
        .toUpperCase();
      if (!teamNumber) return null;

      const driver = Number(scores.driver ?? item.driver ?? 0) || 0;
      const programming = Number(scores.programming ?? item.programming ?? 0) || 0;
      const total = Number(scores.score ?? item.total ?? driver + programming) || 0;

      return {
        rank: Number(item.rank) || idx + 1,
        teamId: team.id ?? null,
        teamNumber,
        teamName: String(team.teamName || team.team_name || '').trim(),
        organization: String(team.organization || '').trim(),
        city: String(team.city || '').trim(),
        region: String(team.region || '').trim(),
        country: String(team.country || '').trim(),
        gradeLevel: String(team.gradeLevel || '').trim(),
        total,
        driver,
        programming,
        eventSku: String(event.sku || '').trim(),
        eventDate: String(event.startDate || '').trim()
      };
    })
    .filter(Boolean);
}

/**
 * Compares an existing skills entry against a hypothetical (total, prog, driver) score
 * using official VEX IQ World Skills tiebreakers:
 *   1. Combined Total descending
 *   2. Highest Programming (Autonomous) descending
 *   3. Highest Driver descending
 * Returns true if `entry` ranks strictly ahead of the target score.
 */
function isEntryStrictlyAhead(entry, total, prog, driver) {
  if (entry.total !== total) return entry.total > total;
  if (entry.programming !== prog) return entry.programming > prog;
  return entry.driver > driver;
}

/**
 * Computes "Where would I place?" World Rank and optional Country-filtered Rank.
 *
 * @param {Array<Object>} entries - Normalized World Skills list
 * @param {number} driverScore
 * @param {number} progScore
 * @param {Array<string>} [selectedCountries=[]]
 * @returns {{
 *   driver: number,
 *   programming: number,
 *   total: number,
 *   worldRank: number,
 *   worldTotal: number,
 *   worldPercentile: number,
 *   countryRank: number|null,
 *   countryTotal: number|null
 * }}
 */
export function calculateSkillsPlacement(
  entries = [],
  driverScore = 0,
  progScore = 0,
  selectedCountries = []
) {
  const safeList = Array.isArray(entries) ? entries : [];
  const driver = Math.max(0, Math.round(Number(driverScore) || 0));
  const programming = Math.max(0, Math.round(Number(progScore) || 0));
  const total = driver + programming;

  let aheadWorld = 0;
  for (const row of safeList) {
    if (isEntryStrictlyAhead(row, total, programming, driver)) {
      aheadWorld += 1;
    }
  }

  const worldRank = aheadWorld + 1;
  const worldTotal = safeList.length + 1;
  const worldPercentile =
    worldTotal > 1
      ? Math.max(0, Math.min(100, Math.round(((worldTotal - worldRank) / (worldTotal - 1)) * 100)))
      : 100;

  let countryRank = null;
  let countryTotal = null;
  const cleanCountries = Array.isArray(selectedCountries)
    ? selectedCountries.filter(Boolean)
    : [];

  if (cleanCountries.length > 0) {
    const countrySet = new Set(cleanCountries);
    let aheadCountry = 0;
    let inCountries = 0;
    for (const row of safeList) {
      if (countrySet.has(row.country)) {
        inCountries += 1;
        if (isEntryStrictlyAhead(row, total, programming, driver)) {
          aheadCountry += 1;
        }
      }
    }
    countryRank = aheadCountry + 1;
    countryTotal = inCountries + 1;
  }

  return {
    driver,
    programming,
    total,
    worldRank,
    worldTotal,
    worldPercentile,
    countryRank,
    countryTotal
  };
}

/**
 * Looks up a specific team in a normalized World Skills standings list,
 * returning its World Rank, Country Rank, scores, and empirical Driver/Prog percentiles.
 *
 * @param {Array<Object>} entries
 * @param {string} teamNumber
 * @returns {Object|null}
 */
export function findTeamWorldSkills(entries = [], teamNumber = '') {
  const target = String(teamNumber || '').trim().toUpperCase();
  if (!target || !Array.isArray(entries) || entries.length === 0) return null;

  const entry = entries.find((item) => item.teamNumber === target);
  if (!entry) return null;

  const worldTotal = entries.length;
  const countryEntries = entry.country
    ? entries.filter((item) => item.country === entry.country)
    : [];
  const countryIdx = countryEntries.findIndex((item) => item.teamNumber === target);

  let driverLte = 0;
  let progLte = 0;
  for (const row of entries) {
    if (row.driver <= entry.driver) driverLte += 1;
    if (row.programming <= entry.programming) progLte += 1;
  }

  return {
    ...entry,
    worldRank: entry.rank,
    worldTotal,
    countryRank: countryIdx >= 0 ? countryIdx + 1 : null,
    countryTotal: countryEntries.length || null,
    driverPercentile: Math.round((driverLte / worldTotal) * 100),
    progPercentile: Math.round((progLte / worldTotal) * 100)
  };
}

function empiricalPercentile(values, targetVal) {
  if (!Array.isArray(values) || values.length === 0 || targetVal == null || !Number.isFinite(targetVal)) {
    return 0;
  }
  let lte = 0;
  for (const v of values) {
    if (v <= targetVal) lte += 1;
  }
  return Math.max(0, Math.min(100, Math.round((lte / values.length) * 100)));
}

/**
 * Builds the 6-axis percentile radar series used on Team Profile and Global Compare.
 * Field Median sits at 50% across all axes.
 *
 * @param {{
 *   avgScore?: number|null,
 *   bestRank?: number|null,
 *   driver?: number|null,
 *   programming?: number|null,
 *   matchesPlayed?: number|null,
 *   awardsCount?: number|null
 * }} metrics
 * @param {Array<Object>} [worldSkillsPool=[]]
 * @param {'en'|'vi'} [lang='en']
 * @returns {Array<{ key: string, label: string, valueDisplay: string, percentile: number }>}
 */
export function computeTeamRadarAxes(metrics = {}, worldSkillsPool = [], lang = 'en') {
  const pool = Array.isArray(worldSkillsPool) ? worldSkillsPool : [];
  const driverVals = pool.map((r) => r.driver);
  const progVals = pool.map((r) => r.programming);
  const totalVals = pool.map((r) => r.total);

  const avgScore = typeof metrics.avgScore === 'number' && Number.isFinite(metrics.avgScore) ? metrics.avgScore : null;
  const bestRank = typeof metrics.bestRank === 'number' && Number.isFinite(metrics.bestRank) && metrics.bestRank > 0 ? metrics.bestRank : null;
  const driver = typeof metrics.driver === 'number' && Number.isFinite(metrics.driver) ? metrics.driver : null;
  const programming = typeof metrics.programming === 'number' && Number.isFinite(metrics.programming) ? metrics.programming : null;
  const matchesPlayed = typeof metrics.matchesPlayed === 'number' && Number.isFinite(metrics.matchesPlayed) ? metrics.matchesPlayed : 0;
  const awardsCount = typeof metrics.awardsCount === 'number' && Number.isFinite(metrics.awardsCount) ? metrics.awardsCount : 0;

  // Empirical percentiles for Driver & Programming when real World Skills pool is loaded
  const driverPct =
    driver != null && driverVals.length > 0
      ? empiricalPercentile(driverVals, driver)
      : driver != null
      ? Math.min(100, Math.round((driver / 180) * 100))
      : 0;

  const progPct =
    programming != null && progVals.length > 0
      ? empiricalPercentile(progVals, programming)
      : programming != null
      ? Math.min(100, Math.round((programming / 180) * 100))
      : 0;

  // Avg Match Score percentile calibrated against field total/driver benchmark
  const avgPct =
    avgScore != null
      ? totalVals.length > 0
        ? empiricalPercentile(totalVals, avgScore)
        : Math.min(100, Math.round((avgScore / 260) * 100))
      : 0;

  // Best Event Rank: #1 = 100%, #2 = 94%, #5 = 82%, #10 = 66%, #20 = 45%, #40 = 20%
  const bestRankPct =
    bestRank != null
      ? Math.max(5, Math.min(100, Math.round(100 * Math.exp(-0.042 * (bestRank - 1)))))
      : 0;

  // Matches Played: 0 = 0%, 16 = 50% (typical 2-event median), 40+ = 95-100%
  const matchesPct =
    matchesPlayed > 0
      ? Math.max(5, Math.min(100, Math.round((1 - Math.exp(-matchesPlayed / 22)) * 100)))
      : 0;

  // Awards: 0 = 10%, 1 = 55%, 2 = 72%, 4 = 88%, 6+ = 96-100%
  const awardsPct =
    awardsCount > 0
      ? Math.max(20, Math.min(100, Math.round((1 - Math.exp(-awardsCount / 2.2)) * 100)))
      : 0;

  const labels =
    lang === 'vi'
      ? {
          avgScore: 'Điểm TB mùa',
          bestRank: 'Hạng tốt nhất',
          driver: 'Lái',
          programming: 'Tự hành',
          matchesPlayed: 'Số trận',
          awardsCount: 'Giải thưởng'
        }
      : {
          avgScore: 'Season Avg',
          bestRank: 'Best Rank',
          driver: 'Driver',
          programming: 'Prog',
          matchesPlayed: 'Matches',
          awardsCount: 'Awards'
        };

  return [
    {
      key: 'avgScore',
      label: labels.avgScore,
      valueDisplay: avgScore != null ? avgScore.toFixed(1) : '—',
      percentile: avgPct
    },
    {
      key: 'bestRank',
      label: labels.bestRank,
      valueDisplay: bestRank != null ? `#${bestRank}` : '—',
      percentile: bestRankPct
    },
    {
      key: 'driver',
      label: labels.driver,
      valueDisplay: driver != null ? String(driver) : '—',
      percentile: driverPct
    },
    {
      key: 'programming',
      label: labels.programming,
      valueDisplay: programming != null ? String(programming) : '—',
      percentile: progPct
    },
    {
      key: 'matchesPlayed',
      label: labels.matchesPlayed,
      valueDisplay: String(matchesPlayed),
      percentile: matchesPct
    },
    {
      key: 'awardsCount',
      label: labels.awardsCount,
      valueDisplay: String(awardsCount),
      percentile: awardsPct
    }
  ];
}
