import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  Plus,
  Star
} from 'lucide-react';
import {
  DEFAULT_SEASON_ID,
  getTeam,
  getTeamAwards,
  getTeamEvents,
  getTeamMatches,
  getTeamRankings,
  getWorldSkills
} from '../../utils/eventsApi';
import {
  VIQRC_SEASONS,
  computeTeamRadarAxes,
  findTeamWorldSkills
} from '../../utils/worldSkills';
import { extractCooperativeMatch } from '../../utils/viqrc';
import {
  getFavorites,
  getTeamNotes,
  setTeamNotes,
  subscribeToStorage,
  toggleFavorite
} from '../../utils/eventsStorage';
import TeamRadarChart from './TeamRadarChart';

const COPY = {
  en: {
    back: 'Events',
    teamsCrumb: 'Teams',
    favorite: 'Favorite',
    favorited: 'Favorited',
    compare: 'Compare',
    inCompare: 'In Compare',
    worldSkills: 'World Skills',
    countryRank: 'Country',
    bestEventRank: 'Best Event Rank',
    seasonAvg: 'Season Avg',
    seasonByEvent: 'Season by Event',
    scoreByMatch: 'Score by Match',
    backToSeason: 'Season',
    matchHistory: 'Match History',
    teamProfile: 'Team Profile',
    seasonEvents: 'Season Events',
    pitNotes: 'Pit Scouting Notes',
    pitNotesPlaceholder: 'Add scouting notes for this team...',
    saved: 'Saved',
    viewWorldSkills: 'World Skills',
    noEvents: 'No events recorded in this season.',
    noMatches: 'No matches found for this event.',
    notFound: (num) => `Team ${num} could not be found in VIQRC.`,
    loadError: 'Unable to load team profile right now.',
    eventsLabel: (n) => `${n} event${n === 1 ? '' : 's'}`,
    awardsLabel: (n) => `${n} award${n === 1 ? '' : 's'}`,
    highLabel: (n) => `High ${n}`,
    driver: 'Driver',
    auto: 'Auto',
    partner: 'Partner'
  },
  vi: {
    back: 'Giải đấu',
    teamsCrumb: 'Đội thi',
    favorite: 'Lưu đội',
    favorited: 'Đã lưu',
    compare: 'So sánh',
    inCompare: 'Đang so sánh',
    worldSkills: 'World Skills',
    countryRank: 'Quốc gia',
    bestEventRank: 'Hạng cao nhất',
    seasonAvg: 'Điểm TB mùa',
    seasonByEvent: 'Điểm theo giải',
    scoreByMatch: 'Điểm theo trận',
    backToSeason: 'Cả mùa',
    matchHistory: 'Lịch sử trận đấu',
    teamProfile: 'Hồ sơ đội',
    seasonEvents: 'Các giải trong mùa',
    pitNotes: 'Ghi chú Pit',
    pitNotesPlaceholder: 'Thêm ghi chú khảo sát cho đội này...',
    saved: 'Đã lưu',
    viewWorldSkills: 'World Skills',
    noEvents: 'Chưa có giải đấu nào trong mùa này.',
    noMatches: 'Chưa có trận đấu cho giải này.',
    notFound: (num) => `Không tìm thấy đội VIQRC ${num}.`,
    loadError: 'Không thể tải hồ sơ đội lúc này.',
    eventsLabel: (n) => `${n} giải đấu`,
    awardsLabel: (n) => `${n} giải thưởng`,
    highLabel: (n) => `Cao nhất ${n}`,
    driver: 'Lái',
    auto: 'Tự hành',
    partner: 'Đồng minh'
  }
};

function getDateChip(iso, lang) {
  if (!iso) return { day: '—', month: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: '—', month: '' };
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  return {
    day: String(d.getDate()),
    month: new Intl.DateTimeFormat(locale, { month: 'short' })
      .format(d)
      .replace('.', '')
      .toUpperCase()
  };
}

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${m}/${day}`;
}

function formatClock(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function getTier(level) {
  const s = String(level || '').trim();
  if (!s || /^other$/i.test(s)) return '';
  if (/world/i.test(s)) return 'World';
  if (/signature/i.test(s)) return 'Signature';
  if (/national/i.test(s)) return 'National';
  if (/regional|state/i.test(s)) return 'Regional';
  return '';
}

function LineChartSvg({ points, ariaLabel }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!Array.isArray(points) || points.length === 0) return null;

  const maxVal = Math.max(...points.map((p) => p.value), 20);
  const niceMax = Math.ceil(maxVal / 50) * 50;
  const width = 460;
  const height = 165;
  const padL = 36;
  const padR = 18;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padL + plotW / 2
        : padL + (idx / (points.length - 1)) * plotW;
    const y = padT + plotH - (p.value / niceMax) * plotH;
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const hovered = hoveredIdx != null ? coords[hoveredIdx] : null;

  return (
    <div className="space-y-1.5">
      <div className="h-5 flex items-center justify-end text-xs font-mono tabular-nums text-terra-text">
        {hovered ? hovered.tooltip : ''}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-40 overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        <line x1={padL} y1={padT} x2={width - padR} y2={padT} stroke="currentColor" className="text-warm-border" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + plotH / 2} x2={width - padR} y2={padT + plotH / 2} stroke="currentColor" className="text-warm-border" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + plotH} x2={width - padR} y2={padT + plotH} stroke="currentColor" className="text-warm-border" />

        <text x={padL - 6} y={padT + 4} textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
          {niceMax}
        </text>
        <text x={padL - 6} y={padT + plotH / 2 + 4} textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
          {Math.round(niceMax / 2)}
        </text>
        <text x={padL - 6} y={padT + plotH + 4} textAnchor="end" className="fill-warm-muted text-[10px] font-mono">
          0
        </text>

        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
            className="text-terra"
            points={polyline}
          />
        )}

        {coords.map((pt, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={`${pt.xLabel}_${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 5.5 : 4}
                className="fill-warm-surface stroke-terra"
                strokeWidth="2.2"
              >
                <title>{pt.tooltip}</title>
              </circle>
              {(coords.length <= 8 || idx === 0 || idx === coords.length - 1 || idx % Math.ceil(coords.length / 6) === 0) && (
                <text
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-warm-muted text-[10px] font-mono"
                >
                  {pt.xLabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function TeamProfilePage({
  teamNumber = '',
  compareTeams = [],
  onToggleCompareTeam,
  onSelectEvent,
  onSelectTeamProfile,
  onOpenWorldSkills,
  onBack,
  lang = 'en'
}) {
  const t = COPY[lang] || COPY.en;
  const normTeam = String(teamNumber || '').trim().toUpperCase();

  const [seasonId, setSeasonId] = useState(DEFAULT_SEASON_ID);
  const [team, setTeam] = useState(null);
  const [events, setEvents] = useState([]);
  const [rankings, setRankings] = useState([]);
  const [awards, setAwards] = useState([]);
  const [worldSkillsPool, setWorldSkillsPool] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Selected event for "Score by match" drill-down
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [eventMatches, setEventMatches] = useState([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  // Favorites & Pit Notes
  const [favTeams, setFavTeams] = useState(() => getFavorites().teams);
  const [notes, setNotes] = useState(() => (normTeam ? getTeamNotes(normTeam) : ''));
  const [showSaved, setShowSaved] = useState(false);
  const savedTimerRef = useRef(null);

  useEffect(() => {
    setNotes(normTeam ? getTeamNotes(normTeam) : '');
    setShowSaved(false);
  }, [normTeam]);

  useEffect(() => {
    return subscribeToStorage((detail) => {
      if (!detail?.key || detail.key === 'vexiq_live_favorites') {
        setFavTeams(getFavorites().teams);
      }
      if (normTeam && detail?.key === 'vexiq_live_scouting_notes' && detail?.action === 'storage_sync') {
        setNotes(getTeamNotes(normTeam));
      }
    });
  }, [normTeam]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  // Load team + season data + real World Skills pool
  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!normTeam) {
        setLoading(false);
        setError(t.notFound(''));
        return;
      }

      setLoading(true);
      setError(null);
      setSelectedEvent(null);
      setEventMatches([]);

      try {
        const teamData = await getTeam(normTeam);
        if (cancelled) return;
        if (!teamData?.id) {
          setTeam(null);
          setError(t.notFound(normTeam));
          setLoading(false);
          return;
        }
        setTeam(teamData);

        const isElementary = /elementary/i.test(String(teamData.grade || ''));
        const gradeKey = isElementary ? 'es' : 'ms';

        const [eventsRes, rankingsRes, awardsRes, skillsRes] = await Promise.allSettled([
          getTeamEvents(teamData.id, seasonId),
          getTeamRankings(teamData.id, seasonId),
          getTeamAwards(teamData.id, seasonId),
          getWorldSkills(gradeKey, DEFAULT_SEASON_ID)
        ]);

        if (cancelled) return;

        setEvents(eventsRes.status === 'fulfilled' && Array.isArray(eventsRes.value?.data) ? eventsRes.value.data : []);
        setRankings(rankingsRes.status === 'fulfilled' && Array.isArray(rankingsRes.value?.data) ? rankingsRes.value.data : []);
        setAwards(awardsRes.status === 'fulfilled' && Array.isArray(awardsRes.value?.data) ? awardsRes.value.data : []);
        setWorldSkillsPool(skillsRes.status === 'fulfilled' && Array.isArray(skillsRes.value?.data) ? skillsRes.value.data : []);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError(err?.message || t.loadError);
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [normTeam, seasonId]);

  const handleOpenScoreByMatch = async (ev) => {
    if (!ev || !team?.id) return;
    setSelectedEvent(ev);
    setLoadingMatches(true);
    try {
      const res = await getTeamMatches(team.id, { event: [ev.id] });
      setEventMatches(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setEventMatches([]);
    } finally {
      setLoadingMatches(false);
    }
  };

  const isFav = useMemo(() => favTeams.includes(normTeam), [favTeams, normTeam]);
  const isCompared = useMemo(() => compareTeams.includes(normTeam), [compareTeams, normTeam]);

  const worldSkillsInfo = useMemo(
    () => findTeamWorldSkills(worldSkillsPool, normTeam),
    [worldSkillsPool, normTeam]
  );

  // Map rankings & awards by event id / sku
  const rankByEvent = useMemo(() => {
    const map = new Map();
    for (const r of rankings) {
      const eid = r?.event?.id;
      const code = r?.event?.code ? String(r.event.code).toUpperCase() : '';
      if (eid != null) map.set(String(eid), r);
      if (code) map.set(code, r);
    }
    return map;
  }, [rankings]);

  const awardsByEvent = useMemo(() => {
    const map = new Map();
    for (const a of awards) {
      const key = a?.event?.id != null ? String(a.event.id) : String(a?.event?.code || '').toUpperCase();
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(a);
    }
    return map;
  }, [awards]);

  const sortedEvents = useMemo(() => {
    return [...events].sort((a, b) => (Date.parse(a?.start || '') || 0) - (Date.parse(b?.start || '') || 0));
  }, [events]);

  // Derived Season KPIs
  const seasonStats = useMemo(() => {
    let bestRank = null;
    let avgSum = 0;
    let avgCount = 0;
    let highScore = 0;
    let approxMatches = 0;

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
        approxMatches += Math.round(tot / avg);
      }
    }

    return {
      bestRank,
      seasonAvg: avgCount > 0 ? avgSum / avgCount : null,
      highScore: highScore > 0 ? highScore : null,
      approxMatches,
      awardsCount: awards.length
    };
  }, [rankings, awards]);

  // Season by Event Chart points
  const seasonChartPoints = useMemo(() => {
    const pts = [];
    for (const ev of sortedEvents) {
      const r =
        rankByEvent.get(String(ev.id)) ||
        (ev.sku ? rankByEvent.get(String(ev.sku).toUpperCase()) : null);
      const avg = Number(r?.average_points);
      if (!Number.isFinite(avg) || avg <= 0) continue;
      pts.push({
        xLabel: formatShortDate(ev.start),
        value: avg,
        tooltip: `${ev.name}: avg ${avg.toFixed(1)}${r?.rank ? ` · #${r.rank}` : ''}`
      });
    }
    return pts;
  }, [sortedEvents, rankByEvent]);

  // Score by Match points & rows when an event is selected
  const parsedEventMatches = useMemo(() => {
    return eventMatches.map((raw, idx) => ({
      parsed: extractCooperativeMatch(raw),
      key: raw?.id ?? idx
    }));
  }, [eventMatches]);

  const matchChartPoints = useMemo(() => {
    return parsedEventMatches
      .filter(({ parsed }) => parsed.isScored && parsed.roundType !== 'practice')
      .map(({ parsed }, idx) => ({
        xLabel:
          parsed.roundType === 'finals'
            ? `F${parsed.matchnum ?? idx + 1}`
            : `Q${parsed.matchnum ?? idx + 1}`,
        value: parsed.score,
        tooltip: `${parsed.name}: ${parsed.score}`
      }));
  }, [parsedEventMatches]);

  const radarAxes = useMemo(
    () =>
      computeTeamRadarAxes(
        {
          avgScore: seasonStats.seasonAvg,
          bestRank: seasonStats.bestRank,
          driver: worldSkillsInfo?.driver ?? null,
          programming: worldSkillsInfo?.programming ?? null,
          matchesPlayed: seasonStats.approxMatches,
          awardsCount: seasonStats.awardsCount
        },
        worldSkillsPool,
        lang
      ),
    [seasonStats, worldSkillsInfo, worldSkillsPool, lang]
  );

  const handleNotesChange = (value) => {
    setNotes(value);
    if (!normTeam) return;
    setTeamNotes(normTeam, value);
    setShowSaved(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setShowSaved(false), 1600);
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="rounded-2xl border border-warm-border bg-warm-surface p-5 space-y-3">
          <div className="h-4 w-36 rounded bg-warm-subtle" />
          <div className="h-9 w-32 rounded bg-warm-subtle" />
          <div className="h-4 w-2/3 rounded bg-warm-subtle" />
        </div>
        <div className="h-20 rounded-2xl border border-warm-border bg-warm-surface" />
      </div>
    );
  }

  if (error || !team) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-warm-muted hover:text-warm-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t.back}</span>
        </button>
        <div
          role="alert"
          className="rounded-2xl border border-status-danger/40 bg-warm-surface p-6 flex items-center gap-3 text-sm text-status-danger"
        >
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{error || t.notFound(normTeam)}</span>
        </div>
      </div>
    );
  }

  const loc = team.location || {};
  const subtitleParts = [
    team.team_name && team.team_name !== normTeam ? team.team_name : '',
    team.organization,
    [loc.city, loc.region, loc.country].filter(Boolean).join(', ')
  ].filter(Boolean);

  const gradeKey = /elementary/i.test(String(team.grade || '')) ? 'es' : 'ms';
  const driverShare =
    worldSkillsInfo && worldSkillsInfo.total > 0
      ? (worldSkillsInfo.driver / worldSkillsInfo.total) * 100
      : 0;
  const progShare =
    worldSkillsInfo && worldSkillsInfo.total > 0
      ? (worldSkillsInfo.programming / worldSkillsInfo.total) * 100
      : 0;

  return (
    <div className="space-y-4 pb-16 sm:pb-8">
      {/* Team Hero Header */}
      <header className="rounded-2xl border border-warm-border bg-warm-surface p-4 sm:p-5 space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-warm-muted">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 font-medium hover:text-terra-text transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.back}</span>
          </button>
          <span className="opacity-50">/</span>
          <span>{t.teamsCrumb}</span>
          <span className="opacity-50">/</span>
          <span className="font-mono font-semibold text-warm-ink">{normTeam}</span>
        </nav>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-terra-soft text-terra-text border border-terra-border">
            VIQRC
          </span>
          {team.grade && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle text-warm-ink border border-warm-border">
              {team.grade}
            </span>
          )}
          {loc.country && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-bg text-warm-muted border border-warm-border">
              {loc.country}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-tight text-warm-ink">
              {normTeam}
            </h1>
            {subtitleParts.length > 0 && (
              <p className="mt-1 text-sm text-warm-muted leading-snug">
                {subtitleParts.join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleFavorite('teams', normTeam)}
              aria-pressed={isFav}
              className={`h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                isFav
                  ? 'bg-terra-soft text-terra-text border-terra-border'
                  : 'bg-warm-bg hover:bg-warm-subtle text-warm-ink border-warm-border'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
              <span>{isFav ? t.favorited : t.favorite}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleCompareTeam?.(normTeam)}
              aria-pressed={isCompared}
              className={`h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                isCompared
                  ? 'bg-terra text-white border-terra'
                  : 'bg-warm-bg hover:bg-warm-subtle text-warm-ink border-warm-border'
              }`}
            >
              {isCompared ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isCompared ? t.inCompare : t.compare}</span>
            </button>
          </div>
        </div>

        {/* Season Selector Pills */}
        <nav aria-label="Season" className="pt-1 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {VIQRC_SEASONS.map((s) => {
            const active = seasonId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSeasonId(s.id)}
                className={`shrink-0 px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-terra text-white border-terra'
                    : 'bg-warm-bg text-warm-muted hover:text-warm-ink border-warm-border'
                }`}
              >
                {s.name}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Unified 4-KPI Strip */}
      <section className="rounded-2xl border border-warm-border bg-warm-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-warm-border overflow-hidden">
        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.worldSkills}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-bold text-warm-ink">
              {worldSkillsInfo ? `#${worldSkillsInfo.worldRank}` : '—'}
            </span>
            {worldSkillsInfo && (
              <span className="text-xs text-warm-muted">{worldSkillsInfo.total} pts</span>
            )}
          </div>
          {worldSkillsInfo && (
            <div className="mt-0.5 text-[11px] font-mono text-warm-muted">
              {t.driver} {worldSkillsInfo.driver} · {t.auto} {worldSkillsInfo.programming}
            </div>
          )}
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted truncate">
            {worldSkillsInfo?.country || loc.country || t.countryRank}
          </div>
          <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
            <span className="text-2xl font-bold text-terra-text">
              {worldSkillsInfo?.countryRank != null ? `#${worldSkillsInfo.countryRank}` : '—'}
            </span>
            {worldSkillsInfo?.countryTotal != null && (
              <span className="text-xs text-warm-muted">/ {worldSkillsInfo.countryTotal}</span>
            )}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.bestEventRank}
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-warm-ink">
            {seasonStats.bestRank != null ? `#${seasonStats.bestRank}` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-warm-muted">
            {t.eventsLabel(events.length)}
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
            {t.seasonAvg}
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-warm-ink">
            {seasonStats.seasonAvg != null ? seasonStats.seasonAvg.toFixed(1) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-warm-muted">
            {[
              t.awardsLabel(seasonStats.awardsCount),
              seasonStats.highScore != null ? t.highLabel(seasonStats.highScore) : ''
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      </section>

      {/* 2-Column Main Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-4 items-start">
        {/* Left: Season by Event / Score by Match + Match History + Season Events */}
        <div className="space-y-4">
          {/* Chart Card */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted truncate">
                {selectedEvent
                  ? `${t.scoreByMatch} — ${selectedEvent.name}`
                  : t.seasonByEvent}
              </h2>
              {selectedEvent && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEvent(null);
                    setEventMatches([]);
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink transition-colors"
                >
                  {t.backToSeason}
                </button>
              )}
            </header>

            <div className="p-4">
              {selectedEvent ? (
                loadingMatches ? (
                  <div className="h-40 rounded-xl bg-warm-subtle animate-pulse" />
                ) : matchChartPoints.length > 0 ? (
                  <LineChartSvg points={matchChartPoints} ariaLabel={t.scoreByMatch} />
                ) : (
                  <p className="py-10 text-center text-xs text-warm-muted">{t.noMatches}</p>
                )
              ) : seasonChartPoints.length > 0 ? (
                <LineChartSvg points={seasonChartPoints} ariaLabel={t.seasonByEvent} />
              ) : (
                <p className="py-10 text-center text-xs text-warm-muted">{t.noEvents}</p>
              )}
            </div>
          </section>

          {/* Match History Card (shown when Score by Match event is active) */}
          {selectedEvent && (
            <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
              <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                  {t.matchHistory}
                </h2>
                {selectedEvent.sku && (
                  <button
                    type="button"
                    onClick={() => onSelectEvent?.(selectedEvent)}
                    className="font-mono text-[11px] px-2 py-0.5 rounded-md border border-warm-border bg-warm-surface hover:text-terra-text transition-colors"
                  >
                    {selectedEvent.sku}
                  </button>
                )}
              </header>

              {loadingMatches ? (
                <div className="p-4 space-y-2 animate-pulse">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-9 rounded-lg bg-warm-subtle" />
                  ))}
                </div>
              ) : parsedEventMatches.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-warm-muted">{t.noMatches}</p>
              ) : (
                <div className="divide-y divide-warm-border/70">
                  {parsedEventMatches.map(({ parsed, key }) => {
                    const partners = parsed.teams.filter((tm) => tm.number !== normTeam);
                    const clock = formatClock(parsed.scheduled);
                    return (
                      <div key={key} className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-semibold text-warm-ink">
                              {parsed.name}
                            </span>
                            {clock && (
                              <span className="font-mono tabular-nums text-[11px] text-warm-muted">
                                {clock}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-warm-muted">
                            <span>{t.partner}:</span>
                            {partners.length > 0 ? (
                              partners.map((p) => (
                                <button
                                  key={p.number}
                                  type="button"
                                  onClick={() => onSelectTeamProfile?.(p.number)}
                                  className="font-mono tabular-nums font-semibold text-status-partner hover:underline"
                                >
                                  {p.number}
                                </button>
                              ))
                            ) : (
                              <span>—</span>
                            )}
                          </div>
                        </div>

                        <span
                          className={`font-mono tabular-nums text-base font-bold shrink-0 ${
                            parsed.isScored ? 'text-warm-ink' : 'text-warm-muted/60'
                          }`}
                        >
                          {parsed.isScored ? parsed.score : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Season Events Card */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {t.seasonEvents}
              </h2>
              <span className="font-mono tabular-nums text-xs text-warm-muted">
                {sortedEvents.length}
              </span>
            </header>

            {sortedEvents.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-warm-muted">{t.noEvents}</p>
            ) : (
              <div className="divide-y divide-warm-border/70">
                {sortedEvents.map((ev) => {
                  const chip = getDateChip(ev.start, lang);
                  const tier = getTier(ev.level);
                  const evRank =
                    rankByEvent.get(String(ev.id)) ||
                    (ev.sku ? rankByEvent.get(String(ev.sku).toUpperCase()) : null);
                  const evAwards =
                    awardsByEvent.get(String(ev.id)) ||
                    (ev.sku ? awardsByEvent.get(String(ev.sku).toUpperCase()) : []) ||
                    [];
                  const evLoc = [ev.location?.city, ev.location?.region, ev.location?.country]
                    .filter(Boolean)
                    .join(', ');
                  const isActiveEvent = selectedEvent?.id === ev.id;

                  return (
                    <div
                      key={ev.id ?? ev.sku}
                      className={`px-4 py-3 space-y-2 transition-colors ${
                        isActiveEvent ? 'bg-terra-soft/35' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-xl border border-warm-border bg-warm-subtle/70 flex flex-col items-center justify-center shrink-0 leading-none">
                          <span className="font-mono tabular-nums text-sm font-bold text-warm-ink">
                            {chip.day}
                          </span>
                          <span className="mt-0.5 text-[10px] font-semibold text-warm-muted">
                            {chip.month}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectEvent?.(ev)}
                              className="text-left text-sm font-semibold text-warm-ink hover:text-terra-text transition-colors line-clamp-1"
                            >
                              {ev.name}
                            </button>
                            {tier && (
                              <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium bg-terra-soft text-terra-text border border-terra-border">
                                {tier}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-warm-muted truncate">
                            {[evLoc, ev.sku].filter(Boolean).join(' · ')}
                          </div>

                          {/* Rank + Avg + Inline Awards + Score by Match button */}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {evRank?.rank != null && (
                              <span className="px-2 py-0.5 rounded-md bg-warm-subtle border border-warm-border font-mono tabular-nums text-[11px] font-semibold text-warm-ink">
                                #{evRank.rank}
                              </span>
                            )}
                            {typeof evRank?.average_points === 'number' && evRank.average_points > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-warm-bg border border-warm-border font-mono tabular-nums text-[11px] text-warm-muted">
                                Avg {evRank.average_points.toFixed(1)}
                              </span>
                            )}
                            {evAwards.map((a, aIdx) => (
                              <span
                                key={a.id ?? aIdx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-terra-soft border border-terra-border text-[11px] font-medium text-terra-text"
                              >
                                <Award className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{a.title}</span>
                              </span>
                            ))}

                            <button
                              type="button"
                              onClick={() => handleOpenScoreByMatch(ev)}
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors ${
                                isActiveEvent
                                  ? 'bg-terra text-white border-terra'
                                  : 'bg-warm-surface border-warm-border text-warm-ink hover:border-terra-border hover:text-terra-text'
                              }`}
                            >
                              {t.scoreByMatch}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Team Profile Radar + World Skills Bar + Pit Notes */}
        <div className="space-y-4">
          {/* 6-Axis Team Profile Radar */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {t.teamProfile}
              </h2>
            </header>
            <div className="p-4">
              <TeamRadarChart
                teamNumber={normTeam}
                axes={radarAxes}
                subtitle={
                  worldSkillsPool.length > 0
                    ? `VIQRC · ${team.grade || 'Middle School'} · ${worldSkillsPool.length.toLocaleString()} teams ranked`
                    : `VIQRC · ${team.grade || 'Middle School'}`
                }
                lang={lang}
              />
            </div>
          </section>

          {/* World Skills Breakdown Bar */}
          {worldSkillsInfo && (
            <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
              <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                  {t.worldSkills}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    onOpenWorldSkills?.(
                      gradeKey,
                      worldSkillsInfo.country ? [worldSkillsInfo.country] : []
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-terra-text hover:underline"
                >
                  <span>{t.viewWorldSkills}</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </header>
              <div className="p-4 space-y-2.5">
                <div className="flex items-baseline justify-between font-mono tabular-nums">
                  <span className="text-sm font-semibold text-warm-ink">
                    #{worldSkillsInfo.worldRank.toLocaleString()}{' '}
                    <span className="text-xs font-normal text-warm-muted">
                      / {worldSkillsInfo.worldTotal.toLocaleString()}
                    </span>
                  </span>
                  <span className="text-xl font-bold text-warm-ink">
                    {worldSkillsInfo.total}
                  </span>
                </div>

                <div className="h-3 w-full rounded-full bg-warm-subtle overflow-hidden flex gap-0.5">
                  {driverShare > 0 && (
                    <span
                      style={{ width: `${driverShare}%` }}
                      className="h-full bg-status-partner rounded-l-full"
                    />
                  )}
                  {progShare > 0 && (
                    <span
                      style={{ width: `${progShare}%` }}
                      className="h-full bg-terra rounded-r-full"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-warm-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-status-partner inline-block" />
                    {t.driver} {worldSkillsInfo.driver}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-terra inline-block" />
                    {t.auto} {worldSkillsInfo.programming}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Pit Scouting Notes */}
          <section className="rounded-2xl border border-warm-border bg-warm-surface p-4 space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor={`profile-pit-notes-${normTeam}`}
                className="text-xs font-semibold uppercase tracking-wider text-warm-muted"
              >
                {t.pitNotes}
              </label>
              {showSaved && (
                <span className="text-[11px] font-medium text-status-live">{t.saved}</span>
              )}
            </div>
            <textarea
              id={`profile-pit-notes-${normTeam}`}
              rows={3}
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder={t.pitNotesPlaceholder}
              className="w-full px-3 py-2 rounded-xl bg-warm-bg border border-warm-border text-sm text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none resize-y"
            />
          </section>
        </div>
      </div>
    </div>
  );
}
