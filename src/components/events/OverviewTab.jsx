import React, { useMemo, useState } from 'react';
import { Award, ArrowRight, ExternalLink, MapPin } from 'lucide-react';
import {
  computeScoreDistribution,
  computeTop10Threshold,
  extractCooperativeMatch,
  normalizeEventSkills,
  resolveTeamNumber
} from '../../utils/viqrc';
import { translations } from '../../constants/translations';

function formatMatchTimeShort(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString([], { weekday: 'short' });
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} ${time}`;
}

function formatClockOnly(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function RankBadge({ rank }) {
  const isTop3 = rank >= 1 && rank <= 3;
  return (
    <span
      className={`w-7 h-7 rounded-lg font-mono tabular-nums text-xs font-semibold inline-flex items-center justify-center shrink-0 ${
        isTop3
          ? 'bg-terra text-white shadow-xs'
          : 'bg-warm-subtle text-warm-muted border border-warm-border'
      }`}
    >
      {rank}
    </span>
  );
}

export default function OverviewTab({
  event = null,
  status = 'upcoming',
  divisions = [],
  matches = [],
  rankings = [],
  skills = [],
  teams = [],
  awards = [],
  finalists = [],
  kpis = { teamsCount: 0, qualsPlayed: 0, totalNonPractice: 0, avgScore: '—', highScore: '—' },
  onSelectTeam,
  onNavigateTab,
  onSelectDivisionAndTab,
  lang = 'en'
}) {
  const t = translations[lang] || translations.en;
  const [hoveredBucket, setHoveredBucket] = useState(null);

  const teamNameByNumber = useMemo(() => {
    const map = new Map();
    for (const tm of Array.isArray(teams) ? teams : []) {
      const num = resolveTeamNumber(tm);
      if (num) map.set(num, tm.team_name || tm.name || '');
    }
    return map;
  }, [teams]);

  const distribution = useMemo(() => computeScoreDistribution(matches), [matches]);
  const top10Threshold = useMemo(() => computeTop10Threshold(matches), [matches]);

  const normalizedSkills = useMemo(
    () => normalizeEventSkills(skills, teams),
    [skills, teams]
  );

  const topSkills = useMemo(() => normalizedSkills.slice(0, 5), [normalizedSkills]);
  const maxSkillsTotal = topSkills[0]?.totalScore || 1;

  const topRankings = useMemo(() => {
    return (Array.isArray(rankings) ? rankings : [])
      .map((row, idx) => {
        const number = resolveTeamNumber(row?.team, row);
        if (!number) return null;
        const avg = Number(row?.average_points);
        const rankNum = Number(row?.rank);
        return {
          key: row?.id ?? `${number}_${idx}`,
          rank: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : idx + 1,
          number,
          name: teamNameByNumber.get(number) || '',
          avg: Number.isFinite(avg) ? avg.toFixed(1) : '0.0'
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 6);
  }, [rankings, teamNameByNumber]);

  const matchFeed = useMemo(() => {
    const parsed = (Array.isArray(matches) ? matches : [])
      .map((raw, idx) => ({ parsed: extractCooperativeMatch(raw), key: raw?.id ?? idx }))
      .filter(({ parsed }) => parsed.roundType !== 'practice');

    const upcoming = parsed.filter(({ parsed: m }) => !m.isScored);
    if (upcoming.length > 0) {
      return {
        mode: 'upcoming',
        title: t.upNext,
        items: upcoming.slice(0, 5)
      };
    }

    const finals = parsed.filter(({ parsed: m }) => m.roundType === 'finals' && m.isScored);
    if (finals.length > 0) {
      return {
        mode: 'finals',
        title: t.finalsBadge,
        items: finals.slice(-5).reverse()
      };
    }

    const scored = parsed.filter(({ parsed: m }) => m.isScored);
    return {
      mode: 'recent',
      title: t.tabMatches,
      items: scored.slice(-5).reverse()
    };
  }, [matches, t]);

  const topAwards = useMemo(() => {
    if (status !== 'completed' || !Array.isArray(awards) || awards.length === 0) return [];
    return awards.slice(0, 5);
  }, [status, awards]);

  const venueInfo = useMemo(() => {
    const loc = event?.location;
    if (!loc) return null;
    const addressParts = [loc.address_1, loc.city, loc.region, loc.country].filter(Boolean);
    const fullAddress = addressParts.join(' · ');
    const query = [loc.venue, loc.address_1, loc.city, loc.region, loc.country]
      .filter(Boolean)
      .join(', ');
    if (!loc.venue && !fullAddress) return null;
    return {
      venue: loc.venue || loc.city || '',
      address: fullAddress,
      mapsUrl: query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : ''
    };
  }, [event]);

  return (
    <div className="space-y-4">
      {/* Top Awards Highlight Strip on Completed Events */}
      {topAwards.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
              {t.topAwards}
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab?.('awards')}
              className="inline-flex items-center gap-1 text-xs font-medium text-terra-text hover:underline"
            >
              <span>{t.viewAll} ({awards.length})</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {topAwards.map((award, idx) => {
              const winners = Array.isArray(award?.teamWinners) ? award.teamWinners : [];
              return (
                <div
                  key={award?.id ?? idx}
                  className="rounded-xl border border-terra-border/80 bg-terra-soft/55 p-3 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start gap-1.5">
                    <Award className="w-3.5 h-3.5 text-terra-text shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="text-xs font-semibold text-warm-ink leading-snug line-clamp-2">
                      {award?.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {winners.map((w, wIdx) => {
                      const num = resolveTeamNumber(w?.team, w);
                      if (!num) return null;
                      const nm = teamNameByNumber.get(num) || '';
                      return (
                        <button
                          key={`${num}_${wIdx}`}
                          type="button"
                          onClick={() => onSelectTeam?.(num)}
                          className="text-left text-xs group"
                        >
                          <span className="font-mono tabular-nums font-semibold text-warm-ink group-hover:text-terra-text transition-colors">
                            {num}
                          </span>
                          {nm && nm !== num && (
                            <span className="ml-1 text-[11px] text-warm-muted truncate max-w-[110px] inline-block align-bottom">
                              {nm}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Unified 4-Stat KPI Strip */}
      <section
        aria-label="Event summary"
        className="rounded-2xl border border-warm-border bg-warm-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-warm-border overflow-hidden"
      >
        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.tabTeams}
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-warm-ink">
            {kpis.teamsCount}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {lang === 'vi' ? 'Trận đã đấu' : 'Matches Played'}
          </div>
          <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-warm-ink">{kpis.qualsPlayed}</span>
            {kpis.totalNonPractice > 0 && (
              <span className="text-xs text-warm-muted">/ {kpis.totalNonPractice}</span>
            )}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.avgScore}
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-warm-ink">
            {kpis.avgScore}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.highScore}
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-terra-text">
            {kpis.highScore}
          </div>
        </div>
      </section>

      {/* Multi-Division Quick-Jump Plate */}
      {divisions.length > 1 && (
        <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
          <header className="px-4 py-2.5 border-b border-warm-border bg-warm-subtle/40">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
              {t.divisions}
            </h2>
          </header>
          <div className="divide-y divide-warm-border/70">
            {divisions.map((div) => (
              <div
                key={div.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3"
              >
                <span className="text-sm font-medium text-warm-ink truncate">
                  {div.name}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectDivisionAndTab?.(div.id, 'rankings')}
                    className="px-2.5 py-1 rounded-lg border border-warm-border bg-warm-bg hover:bg-terra-soft hover:border-terra-border hover:text-terra-text text-xs font-medium text-warm-ink transition-colors"
                  >
                    {t.tabRankings}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectDivisionAndTab?.(div.id, 'matches')}
                    className="px-2.5 py-1 rounded-lg border border-warm-border bg-warm-bg hover:bg-terra-soft hover:border-terra-border hover:text-terra-text text-xs font-medium text-warm-ink transition-colors"
                  >
                    {t.tabMatches}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2-Column Overview Dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-4 items-start">
        {/* Left Column: Score Distribution + Match Feed */}
        <div className="space-y-4">
          {/* Score Distribution Histogram */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {t.scoreDistribution}
              </h2>
              {hoveredBucket ? (
                <span className="font-mono tabular-nums text-xs text-terra-text font-medium">
                  {hoveredBucket.label} {t.pts} · {hoveredBucket.count}
                </span>
              ) : distribution.totalMatches > 0 ? (
                <span className="font-mono tabular-nums text-[11px] text-warm-muted">
                  n = {distribution.totalMatches}
                </span>
              ) : null}
            </header>

            <div className="p-4">
              {distribution.buckets.length === 0 ? (
                <p className="py-8 text-center text-xs text-warm-muted">
                  {t.noMatches}
                </p>
              ) : (
                <div className="space-y-2">
                  <svg
                    viewBox="0 0 420 150"
                    className="w-full h-36 sm:h-40 overflow-visible"
                    role="img"
                    aria-label={t.scoreDistribution}
                  >
                    {/* Baseline & Mid gridlines */}
                    <line
                      x1="28"
                      y1="12"
                      x2="412"
                      y2="12"
                      stroke="currentColor"
                      className="text-warm-border"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="28"
                      y1="68"
                      x2="412"
                      y2="68"
                      stroke="currentColor"
                      className="text-warm-border"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="28"
                      y1="124"
                      x2="412"
                      y2="124"
                      stroke="currentColor"
                      className="text-warm-border"
                    />

                    {/* Y axis labels */}
                    <text x="22" y="16" textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
                      {distribution.maxCount}
                    </text>
                    <text x="22" y="72" textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
                      {Math.round(distribution.maxCount / 2)}
                    </text>
                    <text x="22" y="127" textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
                      0
                    </text>

                    {/* Histogram bars */}
                    {distribution.buckets.map((bucket, idx) => {
                      const plotW = 380;
                      const slotW = plotW / distribution.buckets.length;
                      const barW = Math.max(8, slotW - 5);
                      const x = 30 + idx * slotW + (slotW - barW) / 2;
                      const h =
                        distribution.maxCount > 0
                          ? (bucket.count / distribution.maxCount) * 108
                          : 0;
                      const y = 124 - h;
                      const isHovered = hoveredBucket?.label === bucket.label;
                      return (
                        <g
                          key={bucket.label}
                          onMouseEnter={() => setHoveredBucket(bucket)}
                          onMouseLeave={() => setHoveredBucket(null)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={x}
                            y={Math.min(y, 122)}
                            width={barW}
                            height={Math.max(bucket.count > 0 ? 4 : 1, h)}
                            rx="4"
                            className={
                              isHovered
                                ? 'fill-terra transition-colors'
                                : 'fill-terra/75 hover:fill-terra transition-colors'
                            }
                          >
                            <title>{`${bucket.label} ${t.pts}: ${bucket.count}`}</title>
                          </rect>
                        </g>
                      );
                    })}

                    {/* X axis tick labels */}
                    <text x="30" y="142" textAnchor="start" className="fill-warm-muted text-[10px] font-mono">
                      0
                    </text>
                    <text x="220" y="142" textAnchor="middle" className="fill-warm-muted text-[10px] font-mono">
                      {Math.round(distribution.maxScore / 2)}
                    </text>
                    <text x="410" y="142" textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
                      {distribution.maxScore}
                    </text>
                  </svg>

                  <p className="text-[11px] text-warm-muted">{t.scoreDistributionSub}</p>
                </div>
              )}
            </div>
          </section>

          {/* Up Next / Recent Matches Feed */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {matchFeed.title}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab?.('matches')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-[11px] font-medium text-warm-ink transition-colors"
              >
                <span>{t.tabMatches}</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </header>

            {matchFeed.items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-warm-muted">
                {t.noMatches}
              </p>
            ) : (
              <div className="divide-y divide-warm-border/70">
                {matchFeed.items.map(({ parsed, key }) => {
                  const leftTeam = parsed.teams[0] || null;
                  const rightTeam = parsed.teams[1] || null;
                  const clock = formatClockOnly(parsed.scheduled);
                  const pillTime = formatMatchTimeShort(parsed.scheduled);
                  const isTop10 =
                    parsed.isScored &&
                    top10Threshold !== null &&
                    parsed.score >= top10Threshold;

                  return (
                    <div key={key} className="px-3.5 py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-warm-ink">
                          {parsed.name}
                        </span>
                        <span className="text-warm-muted font-mono tabular-nums truncate">
                          {[clock, parsed.field].filter(Boolean).join(' · ')}
                        </span>
                      </div>

                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                        {leftTeam ? (
                          <button
                            type="button"
                            onClick={() => onSelectTeam?.(leftTeam.number)}
                            className="px-2.5 py-1.5 rounded-lg bg-terra-soft/75 border border-terra-border/60 text-left hover:border-terra transition-colors min-w-0"
                          >
                            <div className="font-mono tabular-nums text-xs font-semibold text-terra-text truncate">
                              {leftTeam.number}
                            </div>
                            {teamNameByNumber.get(leftTeam.number) && (
                              <div className="text-[11px] text-warm-muted truncate">
                                {teamNameByNumber.get(leftTeam.number)}
                              </div>
                            )}
                          </button>
                        ) : (
                          <div />
                        )}

                        <div
                          className={`px-2.5 py-1.5 rounded-lg font-mono tabular-nums text-xs font-semibold text-center min-w-[58px] border ${
                            parsed.isOnField
                              ? 'bg-status-live/12 text-status-live border-status-live/30'
                              : isTop10
                              ? 'bg-terra text-white border-terra'
                              : parsed.isScored
                              ? 'bg-warm-subtle text-warm-ink border-warm-border'
                              : 'bg-warm-bg text-warm-muted border-warm-border'
                          }`}
                        >
                          {parsed.isScored
                            ? parsed.score
                            : parsed.isOnField
                            ? t.onField
                            : pillTime || '—'}
                        </div>

                        {rightTeam ? (
                          <button
                            type="button"
                            onClick={() => onSelectTeam?.(rightTeam.number)}
                            className="px-2.5 py-1.5 rounded-lg bg-status-partner/10 border border-status-partner/25 text-right hover:border-status-partner transition-colors min-w-0"
                          >
                            <div className="font-mono tabular-nums text-xs font-semibold text-status-partner truncate">
                              {rightTeam.number}
                            </div>
                            {teamNameByNumber.get(rightTeam.number) && (
                              <div className="text-[11px] text-warm-muted truncate">
                                {teamNameByNumber.get(rightTeam.number)}
                              </div>
                            )}
                          </button>
                        ) : (
                          <div />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Finalist/Top Rankings + Skills Leaders + Venue */}
        <div className="space-y-4">
          {/* Finalist Ranking Preview (when finals exist) */}
          {finalists.length > 0 && (
            <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
              <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                  {t.finalistRanking}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('rankings')}
                  className="px-2 py-0.5 rounded-md border border-warm-border bg-warm-surface hover:bg-warm-subtle text-[11px] font-medium text-warm-ink transition-colors"
                >
                  {t.viewAll}
                </button>
              </header>
              <div className="divide-y divide-warm-border/70">
                {finalists.slice(0, 5).map((item) => (
                  <div
                    key={item.rank}
                    className="px-4 py-2.5 flex items-center gap-3"
                  >
                    <RankBadge rank={item.rank} />
                    <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {item.teams.map((tm, idx) => (
                        <React.Fragment key={tm.number}>
                          {idx > 0 && (
                            <span className="text-[11px] text-warm-muted" aria-hidden="true">
                              &amp;
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectTeam?.(tm.number)}
                            className="font-mono tabular-nums text-xs font-semibold text-warm-ink hover:text-terra-text transition-colors"
                          >
                            {tm.number}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                    <span className="font-mono tabular-nums text-sm font-semibold text-warm-ink">
                      {item.score}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Top Rankings Preview */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {t.topRankings}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab?.('rankings')}
                className="px-2 py-0.5 rounded-md border border-warm-border bg-warm-surface hover:bg-warm-subtle text-[11px] font-medium text-warm-ink transition-colors"
              >
                {t.viewAll}
              </button>
            </header>

            {topRankings.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-warm-muted">
                {t.noRankings}
              </p>
            ) : (
              <div className="divide-y divide-warm-border/70">
                {topRankings.map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => onSelectTeam?.(row.number)}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-warm-subtle/50 transition-colors"
                  >
                    <RankBadge rank={row.rank} />
                    <div className="flex-1 min-w-0">
                      <div className="font-mono tabular-nums text-sm font-semibold text-warm-ink">
                        {row.number}
                      </div>
                      {row.name && row.name !== row.number && (
                        <div className="text-xs text-warm-muted truncate">{row.name}</div>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-sm font-semibold text-warm-ink shrink-0">
                      {row.avg}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Skills Leaders Preview */}
          {topSkills.length > 0 && (
            <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
              <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                  {t.skillsLeaders}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('skills')}
                  className="px-2 py-0.5 rounded-md border border-warm-border bg-warm-surface hover:bg-warm-subtle text-[11px] font-medium text-warm-ink transition-colors"
                >
                  {t.viewAll}
                </button>
              </header>

              <div className="divide-y divide-warm-border/70">
                {topSkills.map((row) => {
                  const driverPct = (row.driverScore / maxSkillsTotal) * 100;
                  const autoPct = (row.progScore / maxSkillsTotal) * 100;
                  return (
                    <button
                      key={row.teamNumber}
                      type="button"
                      onClick={() => onSelectTeam?.(row.teamNumber)}
                      className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-warm-subtle/50 transition-colors"
                    >
                      <RankBadge rank={row.rank} />
                      <div className="flex-1 min-w-0">
                        <div className="font-mono tabular-nums text-sm font-semibold text-warm-ink">
                          {row.teamNumber}
                        </div>
                        <div className="mt-1 h-1.5 w-full rounded-full bg-warm-subtle overflow-hidden flex gap-px">
                          {driverPct > 0 && (
                            <span
                              style={{ width: `${driverPct}%` }}
                              className="h-full bg-status-partner rounded-l-full"
                            />
                          )}
                          {autoPct > 0 && (
                            <span
                              style={{ width: `${autoPct}%` }}
                              className="h-full bg-terra rounded-r-full"
                            />
                          )}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-warm-ink shrink-0">
                        {row.totalScore}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Venue Card */}
          {venueInfo && (
            <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
              <header className="px-4 py-2.5 border-b border-warm-border bg-warm-subtle/40">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                  {t.venue}
                </h2>
              </header>
              <div className="p-4 space-y-2">
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-terra-text shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-warm-ink">
                      {venueInfo.venue}
                    </div>
                    {venueInfo.address && (
                      <p className="mt-0.5 text-xs text-warm-muted leading-relaxed">
                        {venueInfo.address}
                      </p>
                    )}
                  </div>
                </div>
                {venueInfo.mapsUrl && (
                  <a
                    href={venueInfo.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-terra-text hover:underline"
                  >
                    <span>{t.openMaps}</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
