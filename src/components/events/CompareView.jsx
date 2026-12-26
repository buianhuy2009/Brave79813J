import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Plus, Scale, X } from 'lucide-react';
import {
  DEFAULT_SEASON_ID,
  getTeam,
  getTeamAwards,
  getTeamEvents,
  getTeamRankings,
  getWorldSkills
} from '../../utils/eventsApi';
import {
  VIQRC_SEASONS,
  computeTeamRadarAxes,
  findTeamWorldSkills
} from '../../utils/worldSkills';
import TeamRadarChart from './TeamRadarChart';

const MAX_COMPARE_TEAMS = 4;

const COPY = {
  en: {
    eyebrow: 'SEASON · UP TO 4 TEAMS',
    title: 'Compare Teams',
    addPlaceholder: '+ Add a team (e.g. 839A)...',
    addBtn: 'Add',
    copyLink: 'Share link',
    copied: 'Link copied',
    empty: 'Add 1–4 VIQRC teams above to compare World Skills, season stats, and percentile radar profiles.',
    loadingTeam: 'Loading...',
    notFound: 'Not found in VIQRC',
    rows: {
      worldSkills: 'World Skills',
      countryRank: 'Country Rank',
      bestRank: 'Best Event Rank',
      seasonAvg: 'Season Avg',
      highScore: 'High Score',
      eventsCount: 'Events',
      matchesPlayed: 'Matches Played',
      driver: 'Driver Skills',
      programming: 'Auto / Prog Skills',
      awardsCount: 'Awards'
    }
  },
  vi: {
    eyebrow: 'MÙA GIẢI · TỐI ĐA 4 ĐỘI',
    title: 'So Sánh Đội Thi',
    addPlaceholder: '+ Thêm mã đội (vd: 839A)...',
    addBtn: 'Thêm',
    copyLink: 'Sao chép link',
    copied: 'Đã chép link',
    empty: 'Thêm 1–4 đội VIQRC ở trên để so sánh World Skills, thành tích mùa giải và biểu đồ radar.',
    loadingTeam: 'Đang tải...',
    notFound: 'Không tìm thấy trong VIQRC',
    rows: {
      worldSkills: 'World Skills',
      countryRank: 'Hạng quốc gia',
      bestRank: 'Hạng giải cao nhất',
      seasonAvg: 'Điểm TB mùa',
      highScore: 'Điểm cao nhất',
      eventsCount: 'Số giải đấu',
      matchesPlayed: 'Số trận đấu',
      driver: 'Kỹ năng Lái',
      programming: 'Kỹ năng Tự hành',
      awardsCount: 'Giải thưởng'
    }
  }
};

export default function CompareView({
  compareTeams = [],
  onChangeCompareTeams,
  onSelectTeamProfile,
  lang = 'en'
}) {
  const t = COPY[lang] || COPY.en;

  const [seasonId, setSeasonId] = useState(DEFAULT_SEASON_ID);
  const [inputVal, setInputVal] = useState('');
  const [showSuggest, setShowSuggest] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [msSkills, setMsSkills] = useState([]);
  const [esSkills, setEsSkills] = useState([]);
  const [teamProfiles, setTeamProfiles] = useState({});
  const fetchedKeysRef = useRef(new Set());
  const pickerRef = useRef(null);

  // Load MS + ES World Skills pools for instant autocomplete + World/Country rank lookup
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      getWorldSkills('ms', DEFAULT_SEASON_ID),
      getWorldSkills('es', DEFAULT_SEASON_ID)
    ]).then(([msRes, esRes]) => {
      if (cancelled) return;
      if (msRes.status === 'fulfilled' && Array.isArray(msRes.value?.data)) {
        setMsSkills(msRes.value.data);
      }
      if (esRes.status === 'fulfilled' && Array.isArray(esRes.value?.data)) {
        setEsSkills(esRes.value.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const onPointerDown = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowSuggest(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Fetch season data for each compared team
  useEffect(() => {
    let cancelled = false;

    async function loadTeam(num) {
      const cacheKey = `${num}:${seasonId}`;
      if (fetchedKeysRef.current.has(cacheKey)) return;
      fetchedKeysRef.current.add(cacheKey);

      setTeamProfiles((prev) => ({
        ...prev,
        [cacheKey]: { loading: true, error: false }
      }));

      try {
        const team = await getTeam(num);
        if (cancelled) return;
        if (!team?.id) {
          setTeamProfiles((prev) => ({
            ...prev,
            [cacheKey]: { loading: false, error: true }
          }));
          return;
        }

        const [evRes, rkRes, awRes] = await Promise.allSettled([
          getTeamEvents(team.id, seasonId),
          getTeamRankings(team.id, seasonId),
          getTeamAwards(team.id, seasonId)
        ]);
        if (cancelled) return;

        const events = evRes.status === 'fulfilled' && Array.isArray(evRes.value?.data) ? evRes.value.data : [];
        const rankings = rkRes.status === 'fulfilled' && Array.isArray(rkRes.value?.data) ? rkRes.value.data : [];
        const awards = awRes.status === 'fulfilled' && Array.isArray(awRes.value?.data) ? awRes.value.data : [];

        let bestRank = null;
        let avgSum = 0;
        let avgCount = 0;
        let highScore = 0;
        let matchesPlayed = 0;

        for (const r of rankings) {
          const rk = Number(r?.rank);
          if (Number.isFinite(rk) && rk > 0) {
            bestRank = bestRank == null ? rk : Math.min(bestRank, rk);
          }
          const avg = Number(r?.average_points);
          if (Number.isFinite(avg) && avg > 0) {
            avgSum += avg;
            avgCount += 1;
          }
          const hi = Number(r?.high_score);
          if (Number.isFinite(hi) && hi > highScore) {
            highScore = hi;
          }
          const tot = Number(r?.total_points);
          if (Number.isFinite(avg) && avg > 0 && Number.isFinite(tot) && tot > 0) {
            matchesPlayed += Math.round(tot / avg);
          }
        }

        setTeamProfiles((prev) => ({
          ...prev,
          [cacheKey]: {
            loading: false,
            error: false,
            team,
            eventsCount: events.length,
            bestRank,
            seasonAvg: avgCount > 0 ? avgSum / avgCount : null,
            highScore: highScore > 0 ? highScore : null,
            matchesPlayed,
            awardsCount: awards.length
          }
        }));
      } catch {
        if (cancelled) return;
        setTeamProfiles((prev) => ({
          ...prev,
          [cacheKey]: { loading: false, error: true }
        }));
      }
    }

    for (const num of compareTeams.slice(0, MAX_COMPARE_TEAMS)) {
      loadTeam(num);
    }

    return () => {
      cancelled = true;
    };
  }, [compareTeams, seasonId]);

  const allSkillsEntries = useMemo(() => [...msSkills, ...esSkills], [msSkills, esSkills]);

  const suggestions = useMemo(() => {
    const q = inputVal.trim().toLowerCase();
    if (!q) return [];
    const picked = new Set(compareTeams);
    const out = [];
    for (const row of allSkillsEntries) {
      if (picked.has(row.teamNumber)) continue;
      if (
        row.teamNumber.toLowerCase().includes(q) ||
        row.teamName.toLowerCase().includes(q)
      ) {
        out.push(row);
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [inputVal, allSkillsEntries, compareTeams]);

  const handleAddTeam = (rawNum) => {
    const clean = String(rawNum || inputVal || '').trim().toUpperCase();
    if (!clean || compareTeams.includes(clean) || compareTeams.length >= MAX_COMPARE_TEAMS) {
      return;
    }
    onChangeCompareTeams?.([...compareTeams, clean]);
    setInputVal('');
    setShowSuggest(false);
  };

  const handleRemoveTeam = (num) => {
    onChangeCompareTeams?.(compareTeams.filter((tNum) => tNum !== num));
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1500);
    } catch {
      // ignore
    }
  };

  const enrichedTeams = useMemo(() => {
    return compareTeams.slice(0, MAX_COMPARE_TEAMS).map((num) => {
      const data = teamProfiles[`${num}:${seasonId}`] || { loading: true };
      const msMatch = findTeamWorldSkills(msSkills, num);
      const esMatch = msMatch ? null : findTeamWorldSkills(esSkills, num);
      const ws = msMatch || esMatch;
      const pool = msMatch ? msSkills : esMatch ? esSkills : msSkills;

      const teamName =
        data?.team?.team_name ||
        ws?.teamName ||
        '';
      const grade =
        data?.team?.grade ||
        ws?.gradeLevel ||
        '';

      return {
        teamNumber: num,
        teamName,
        grade,
        loading: Boolean(data.loading),
        error: Boolean(data.error),
        worldSkills: ws?.worldRank ?? null,
        worldSkillsScore: ws?.total ?? null,
        countryRank: ws?.countryRank ?? null,
        country: ws?.country || data?.team?.location?.country || '',
        bestRank: data?.bestRank ?? null,
        seasonAvg: data?.seasonAvg ?? null,
        highScore: data?.highScore ?? null,
        eventsCount: data?.eventsCount ?? null,
        matchesPlayed: data?.matchesPlayed ?? null,
        driver: ws?.driver ?? null,
        programming: ws?.programming ?? null,
        awardsCount: data?.awardsCount ?? null,
        radarAxes: computeTeamRadarAxes(
          {
            avgScore: data?.seasonAvg ?? null,
            bestRank: data?.bestRank ?? null,
            driver: ws?.driver ?? null,
            programming: ws?.programming ?? null,
            matchesPlayed: data?.matchesPlayed ?? 0,
            awardsCount: data?.awardsCount ?? 0
          },
          pool,
          lang
        ),
        poolSize: pool.length
      };
    });
  }, [compareTeams, teamProfiles, seasonId, msSkills, esSkills, lang]);

  const metricRows = [
    { key: 'worldSkills', label: t.rows.worldSkills, better: 'min', format: (tm) => `#${tm.worldSkills}` },
    { key: 'countryRank', label: t.rows.countryRank, better: 'min', format: (tm) => `#${tm.countryRank}${tm.country ? ` · ${tm.country}` : ''}` },
    { key: 'bestRank', label: t.rows.bestRank, better: 'min', format: (tm) => `#${tm.bestRank}` },
    { key: 'seasonAvg', label: t.rows.seasonAvg, better: 'max', format: (tm) => tm.seasonAvg.toFixed(1) },
    { key: 'highScore', label: t.rows.highScore, better: 'max', format: (tm) => String(tm.highScore) },
    { key: 'eventsCount', label: t.rows.eventsCount, better: 'max', format: (tm) => String(tm.eventsCount) },
    { key: 'matchesPlayed', label: t.rows.matchesPlayed, better: 'max', format: (tm) => String(tm.matchesPlayed) },
    { key: 'driver', label: t.rows.driver, better: 'max', format: (tm) => String(tm.driver) },
    { key: 'programming', label: t.rows.programming, better: 'max', format: (tm) => String(tm.programming) },
    { key: 'awardsCount', label: t.rows.awardsCount, better: 'max', format: (tm) => String(tm.awardsCount) }
  ];

  const radarGridClass =
    enrichedTeams.length === 1
      ? 'grid-cols-1 max-w-md'
      : enrichedTeams.length === 3
      ? 'grid-cols-1 md:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.eyebrow}
          </p>
          <h1 className="mt-0.5 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-warm-ink">
            {t.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-warm-subtle border border-warm-border">
            {VIQRC_SEASONS.slice(0, 3).map((s) => {
              const active = seasonId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSeasonId(s.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                      : 'text-warm-muted hover:text-warm-ink border border-transparent'
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>

          {compareTeams.length > 0 && (
            <button
              type="button"
              onClick={handleCopyLink}
              className="h-8 px-3 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink inline-flex items-center gap-1.5 transition-colors"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-status-live" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-warm-muted" aria-hidden="true" />
              )}
              <span>{copiedLink ? t.copied : t.copyLink}</span>
            </button>
          )}
        </div>
      </div>

      {/* Team Picker + Active Chips */}
      <div className="rounded-2xl border border-warm-border bg-warm-surface p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <form
          ref={pickerRef}
          onSubmit={(e) => {
            e.preventDefault();
            handleAddTeam();
          }}
          className="relative flex items-center gap-2 sm:w-72"
        >
          <input
            type="text"
            value={inputVal}
            disabled={compareTeams.length >= MAX_COMPARE_TEAMS}
            onFocus={() => setShowSuggest(true)}
            onChange={(e) => {
              setInputVal(e.target.value);
              setShowSuggest(true);
            }}
            placeholder={t.addPlaceholder}
            aria-label={t.addPlaceholder}
            className="flex-1 h-10 px-3 rounded-xl border border-warm-border bg-warm-bg text-sm text-warm-ink placeholder:text-warm-muted focus:border-terra focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!inputVal.trim() || compareTeams.length >= MAX_COMPARE_TEAMS}
            className="h-10 px-3 rounded-xl bg-terra hover:bg-terra-hover text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.addBtn}</span>
          </button>

          {showSuggest && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-warm-border bg-warm-surface shadow-xl overflow-hidden divide-y divide-warm-border/50">
              {suggestions.map((item) => (
                <button
                  key={`${item.gradeLevel}_${item.teamNumber}`}
                  type="button"
                  onClick={() => handleAddTeam(item.teamNumber)}
                  className="w-full px-3 py-2 text-left hover:bg-warm-subtle/60 flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0">
                    <span className="font-mono tabular-nums text-xs font-semibold text-warm-ink">
                      {item.teamNumber}
                    </span>
                    {item.teamName && item.teamName !== item.teamNumber && (
                      <span className="ml-2 text-xs text-warm-muted truncate">
                        {item.teamName}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-warm-muted shrink-0">
                    #{item.rank} · {item.total}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Active Team Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {compareTeams.map((num) => (
            <span
              key={num}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl bg-terra-soft border border-terra-border text-terra-text font-mono tabular-nums text-xs font-semibold"
            >
              <span>{num}</span>
              <button
                type="button"
                onClick={() => handleRemoveTeam(num)}
                aria-label={`Remove ${num}`}
                className="p-0.5 rounded-md hover:bg-terra/15 transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {enrichedTeams.length === 0 ? (
        <div className="rounded-2xl border border-warm-border bg-warm-surface px-6 py-14 text-center space-y-2">
          <Scale className="w-7 h-7 text-warm-muted/60 mx-auto" aria-hidden="true" />
          <p className="text-sm text-warm-muted max-w-md mx-auto">{t.empty}</p>
        </div>
      ) : (
        <>
          {/* Comparison Table */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-warm-subtle/50 border-b border-warm-border">
                <tr>
                  <th scope="col" className="px-4 py-3 text-[11px] uppercase tracking-wider font-semibold text-warm-muted w-44">
                    Metric
                  </th>
                  {enrichedTeams.map((tm) => (
                    <th key={tm.teamNumber} scope="col" className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectTeamProfile?.(tm.teamNumber)}
                        className="text-right group"
                      >
                        <div className="font-mono tabular-nums text-base font-bold text-warm-ink group-hover:text-terra-text transition-colors">
                          {tm.teamNumber}
                        </div>
                        {tm.teamName && tm.teamName !== tm.teamNumber && (
                          <div className="text-xs font-normal text-warm-muted truncate max-w-[160px]">
                            {tm.teamName}
                          </div>
                        )}
                        {tm.loading && (
                          <div className="text-[10px] font-normal text-warm-muted">{t.loadingTeam}</div>
                        )}
                        {tm.error && (
                          <div className="text-[10px] font-normal text-status-danger">{t.notFound}</div>
                        )}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-border/70">
                {metricRows.map((row) => {
                  const nums = enrichedTeams
                    .map((tm) => tm[row.key])
                    .filter((v) => typeof v === 'number' && Number.isFinite(v));
                  const bestVal =
                    nums.length >= 2
                      ? row.better === 'min'
                        ? Math.min(...nums)
                        : Math.max(...nums)
                      : null;

                  return (
                    <tr key={row.key} className="hover:bg-warm-subtle/30 transition-colors">
                      <td className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-warm-muted whitespace-nowrap">
                        {row.label}
                      </td>
                      {enrichedTeams.map((tm) => {
                        const val = tm[row.key];
                        const hasVal = typeof val === 'number' && Number.isFinite(val);
                        const isBest = hasVal && bestVal !== null && val === bestVal;

                        return (
                          <td
                            key={`${row.key}_${tm.teamNumber}`}
                            className={`px-4 py-2.5 text-right font-mono tabular-nums text-sm whitespace-nowrap ${
                              isBest
                                ? 'bg-terra-soft/75 text-terra-text font-bold'
                                : hasVal
                                ? 'text-warm-ink'
                                : 'text-warm-muted/60'
                            }`}
                          >
                            {hasVal ? row.format(tm) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {/* Individual 6-Axis Radar Charts (renders ALL 1-4 teams!) */}
          <section className={`grid gap-4 ${radarGridClass}`}>
            {enrichedTeams.map((tm) => (
              <div
                key={`radar_${tm.teamNumber}`}
                className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden"
              >
                <header className="px-4 py-2.5 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onSelectTeamProfile?.(tm.teamNumber)}
                    className="font-mono tabular-nums text-sm font-bold text-warm-ink hover:text-terra-text transition-colors"
                  >
                    {tm.teamNumber}
                  </button>
                  {tm.grade && (
                    <span className="text-[11px] text-warm-muted">{tm.grade}</span>
                  )}
                </header>
                <div className="p-4">
                  <TeamRadarChart
                    teamNumber={tm.teamNumber}
                    axes={tm.radarAxes}
                    lang={lang}
                  />
                </div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
