import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Star,
  Calendar,
  MapPin,
  Download,
  GitCompareArrows,
  Bell,
  Volume2,
  VolumeX,
  X,
  AlertCircle,
  Copy,
  Check,
  Play
} from 'lucide-react';
import {
  resolveEventByIdOrSku,
  getEventDivisions,
  getEventMatches,
  getEventRankings,
  getEventSkills,
  getEventAwards,
  getEventTeams
} from '../../utils/eventsApi';
import { extractCooperativeMatch } from '../../utils/viqrc';
import { calculateOPR, calculateMeanScore } from '../../utils/opr';
import {
  evaluateQueueAlert,
  shouldTriggerAudio,
  playQueueAlertChime,
  isAudioMuted,
  setAudioMuted,
  unlockAudioContext
} from '../../utils/audioAlert';
import {
  getFavorites,
  toggleFavorite,
  getQueueAlertConfig,
  setQueueAlertConfig,
  subscribeToStorage
} from '../../utils/eventsStorage';
import { exportEventCalendar } from '../../utils/icsExport';
import MatchesTab from './MatchesTab';
import RankingsTab from './RankingsTab';
import SkillsTab from './SkillsTab';
import TeamsTab from './TeamsTab';
import AwardsTab from './AwardsTab';
import TeamProfileDrawer from './TeamProfileDrawer';
import TeamCompareModal from './TeamCompareModal';

const AUTO_REFRESH_INTERVAL_MS = 60 * 1000;
const INACTIVITY_PAUSE_MS = 15 * 60 * 1000;

const COPY = {
  en: {
    back: 'All Events',
    refresh: 'Refresh',
    live: 'Live',
    upcoming: 'Upcoming',
    completed: 'Completed',
    liveAutoRefresh: 'Live · 60s',
    pausedInactivity: 'Auto-refresh paused after 15 minutes of inactivity.',
    resume: 'Resume',
    compare: 'Compare Teams',
    downloadIcs: 'Export .ics',
    favoriteAdd: 'Add to favorites',
    favoriteRemove: 'Remove from favorites',
    kpiTeams: 'Registered Teams',
    kpiQuals: 'Quals Played',
    kpiAvg: 'Avg Alliance Score',
    kpiHigh: 'High Score',
    tabMatches: 'Matches',
    tabRankings: 'Rankings',
    tabSkills: 'Skills',
    tabTeams: 'Teams',
    tabAwards: 'Awards',
    loadingEvent: 'Loading event...',
    notFound: 'Event could not be found.',
    rateLimitError: 'RobotEvents rate limit reached (100 req/min). Please wait a moment and retry.',
    partialError: 'Some event data could not be refreshed.',
    retry: 'Retry',
    mute: 'Mute chime',
    unmute: 'Unmute chime',
    dismiss: 'Dismiss alert',
    updatedAt: (str) => `Updated ${str}`
  },
  vi: {
    back: 'Tất cả giải',
    refresh: 'Làm mới',
    live: 'Trực tiếp',
    upcoming: 'Sắp tới',
    completed: 'Đã kết thúc',
    liveAutoRefresh: 'Trực tiếp · 60s',
    pausedInactivity: 'Tự động làm mới đã tạm dừng sau 15 phút không thao tác.',
    resume: 'Tiếp tục',
    compare: 'So sánh đội',
    downloadIcs: 'Xuất .ics',
    favoriteAdd: 'Thêm yêu thích',
    favoriteRemove: 'Bỏ yêu thích',
    kpiTeams: 'Đội đăng ký',
    kpiQuals: 'Trận đã chấm',
    kpiAvg: 'Điểm TB liên minh',
    kpiHigh: 'Điểm cao nhất',
    tabMatches: 'Lịch đấu',
    tabRankings: 'Bảng xếp hạng',
    tabSkills: 'Kỹ năng',
    tabTeams: 'Danh sách đội',
    tabAwards: 'Giải thưởng',
    loadingEvent: 'Đang tải giải đấu...',
    notFound: 'Không tìm thấy giải đấu này.',
    rateLimitError: 'Đã chạm giới hạn RobotEvents (100 req/phút). Vui lòng chờ và thử lại.',
    partialError: 'Một số dữ liệu giải đấu chưa thể làm mới.',
    retry: 'Thử lại',
    mute: 'Tắt âm',
    unmute: 'Bật âm',
    dismiss: 'Ẩn thông báo',
    updatedAt: (str) => `Cập nhật ${str}`
  }
};

function getEventStatus(event, nowMs = Date.now()) {
  if (!event) return 'upcoming';
  if (event.ongoing) return 'live';
  const startMs = Date.parse(event.start || '');
  const endMs = Date.parse(event.end || event.start || '');
  const bufferMs = 12 * 60 * 60 * 1000;
  if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
    if (nowMs >= startMs - bufferMs && nowMs <= endMs + bufferMs) return 'live';
    if (nowMs > endMs + bufferMs) return 'completed';
  }
  return 'upcoming';
}

function formatDateRange(start, end, lang) {
  if (!start) return '';
  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return '';
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const fmt = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
  const startStr = fmt.format(startDate);
  if (!end) return startStr;
  const endDate = new Date(end);
  if (Number.isNaN(endDate.getTime())) return startStr;
  const sameDay =
    startDate.getFullYear() === endDate.getFullYear() &&
    startDate.getMonth() === endDate.getMonth() &&
    startDate.getDate() === endDate.getDate();
  if (sameDay) return startStr;
  return `${startStr} – ${fmt.format(endDate)}`;
}

function formatTime(date) {
  if (!date) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function isMatchesInitialEvent(initialEvent, eventId) {
  if (!initialEvent || !eventId) return false;
  const target = String(eventId).trim().toUpperCase();
  if (initialEvent.id != null && String(initialEvent.id).toUpperCase() === target) return true;
  if (initialEvent.sku && String(initialEvent.sku).toUpperCase() === target) return true;
  return false;
}

export default function EventHub({ eventId, initialEvent = null, onBack, lang = 'en' }) {
  const t = COPY[lang] || COPY.en;

  const [event, setEvent] = useState(() =>
    isMatchesInitialEvent(initialEvent, eventId) ? initialEvent : null
  );
  const [divisions, setDivisions] = useState(() => {
    const ev = isMatchesInitialEvent(initialEvent, eventId) ? initialEvent : null;
    return Array.isArray(ev?.divisions)
      ? [...ev.divisions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      : [];
  });
  const [selectedDivisionId, setSelectedDivisionId] = useState(null);

  const [matches, setMatches] = useState([]);
  const [rankings, setRankings] = useState([]);
  const [skills, setSkills] = useState([]);
  const [teams, setTeams] = useState([]);
  const [awards, setAwards] = useState([]);

  const [activeTab, setActiveTab] = useState('matches');
  const [loadingEvent, setLoadingEvent] = useState(
    !isMatchesInitialEvent(initialEvent, eventId)
  );
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState(null);
  const [partialWarning, setPartialWarning] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isInactivePaused, setIsInactivePaused] = useState(false);

  const [favoriteIds, setFavoriteIds] = useState(() => getFavorites().events || []);
  const [queueConfig, setQueueConfig] = useState(() => getQueueAlertConfig());
  const [muted, setMuted] = useState(() => isAudioMuted());
  const [dismissedMatchId, setDismissedMatchId] = useState(null);
  const [copiedSku, setCopiedSku] = useState(false);

  const [selectedTeam, setSelectedTeam] = useState(null);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [compareInitialTeams, setCompareInitialTeams] = useState([]);

  const mountedRef = useRef(true);
  const reqSeqRef = useRef(0);
  const divReqSeqRef = useRef(0);
  const lastActivityRef = useRef(Date.now());
  const lastAlertedMatchIdRef = useRef(null);
  const initialEventRef = useRef(initialEvent);
  initialEventRef.current = initialEvent;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Subscribe to storage updates (favorites, queue alert config)
  useEffect(() => {
    return subscribeToStorage((detail) => {
      if (!detail?.key || detail.key === 'vexiq_live_favorites') {
        setFavoriteIds(getFavorites().events || []);
      }
      if (!detail?.key || detail.key === 'vexiq_live_queue_alerts') {
        setQueueConfig(getQueueAlertConfig());
      }
    });
  }, []);

  // Fetch event metadata + divisions + event-wide datasets
  const fetchEventData = useCallback(async (numericId, divisionId, { forceRefresh = false } = {}) => {
    if (!numericId) return;
    const seq = ++reqSeqRef.current;
    setLoadingData(true);
    setPartialWarning('');

    const opts = forceRefresh ? { forceRefresh: true } : {};

    const tasks = [
      getEventSkills(numericId, {}, opts),
      getEventAwards(numericId, opts),
      getEventTeams(numericId, {}, opts)
    ];
    if (divisionId != null) {
      tasks.push(getEventMatches(numericId, divisionId, {}, opts));
      tasks.push(getEventRankings(numericId, divisionId, {}, opts));
    }

    const results = await Promise.allSettled(tasks);
    if (!mountedRef.current || seq !== reqSeqRef.current) return;

    const [skillsRes, awardsRes, teamsRes, matchesRes, rankingsRes] = results;

    if (skillsRes.status === 'fulfilled') {
      setSkills(Array.isArray(skillsRes.value?.data) ? skillsRes.value.data : []);
    }
    if (awardsRes.status === 'fulfilled') {
      setAwards(Array.isArray(awardsRes.value?.data) ? awardsRes.value.data : []);
    }
    if (teamsRes.status === 'fulfilled') {
      setTeams(Array.isArray(teamsRes.value?.data) ? teamsRes.value.data : []);
    }
    if (matchesRes && matchesRes.status === 'fulfilled') {
      setMatches(Array.isArray(matchesRes.value?.data) ? matchesRes.value.data : []);
    }
    if (rankingsRes && rankingsRes.status === 'fulfilled') {
      setRankings(Array.isArray(rankingsRes.value?.data) ? rankingsRes.value.data : []);
    }

    const rejected = results.filter((r) => r.status === 'rejected');
    if (rejected.length > 0) {
      const rateLimited = rejected.some(
        (r) => r.reason?.isRateLimited?.() || r.reason?.status === 429
      );
      setPartialWarning(rateLimited ? tRef.current.rateLimitError : tRef.current.partialError);
    }

    setLastUpdated(new Date());
    setLoadingData(false);
  }, []);

  // Fetch only division-specific matches & rankings when switching divisions
  const fetchDivisionOnly = useCallback(async (numericId, divisionId, { forceRefresh = false } = {}) => {
    if (!numericId || divisionId == null) return;
    const seq = ++divReqSeqRef.current;
    setLoadingData(true);
    setPartialWarning('');
    const opts = forceRefresh ? { forceRefresh: true } : {};

    const [matchesRes, rankingsRes] = await Promise.allSettled([
      getEventMatches(numericId, divisionId, {}, opts),
      getEventRankings(numericId, divisionId, {}, opts)
    ]);

    if (!mountedRef.current || seq !== divReqSeqRef.current) return;

    if (matchesRes.status === 'fulfilled') {
      setMatches(Array.isArray(matchesRes.value?.data) ? matchesRes.value.data : []);
    }
    if (rankingsRes.status === 'fulfilled') {
      setRankings(Array.isArray(rankingsRes.value?.data) ? rankingsRes.value.data : []);
    }

    const rejected = [matchesRes, rankingsRes].filter((r) => r.status === 'rejected');
    if (rejected.length > 0) {
      const rateLimited = rejected.some(
        (r) => r.reason?.isRateLimited?.() || r.reason?.status === 429
      );
      setPartialWarning(rateLimited ? tRef.current.rateLimitError : tRef.current.partialError);
    }

    setLastUpdated(new Date());
    setLoadingData(false);
  }, []);

  // Initial event resolution & load
  useEffect(() => {
    let cancelled = false;

    async function init() {
      setError(null);
      setPartialWarning('');
      setSelectedTeam(null);
      setIsCompareOpen(false);
      setDismissedMatchId(null);
      lastAlertedMatchIdRef.current = null;

      let resolved = isMatchesInitialEvent(initialEventRef.current, eventId)
        ? initialEventRef.current
        : null;

      if (!resolved) {
        setLoadingEvent(true);
        try {
          resolved = await resolveEventByIdOrSku(eventId);
        } catch (err) {
          if (cancelled || !mountedRef.current) return;
          setError(
            err?.isRateLimited?.() || err?.status === 429
              ? tRef.current.rateLimitError
              : err?.message || tRef.current.notFound
          );
          setLoadingEvent(false);
          return;
        }
      }

      if (cancelled || !mountedRef.current) return;

      if (!resolved?.id) {
        setError(tRef.current.notFound);
        setLoadingEvent(false);
        return;
      }

      setEvent(resolved);

      let divs = Array.isArray(resolved.divisions)
        ? [...resolved.divisions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        : [];

      if (divs.length === 0) {
        try {
          divs = await getEventDivisions(resolved.id);
        } catch {
          divs = [];
        }
      }

      if (cancelled || !mountedRef.current) return;

      setDivisions(divs);
      const firstDivId = divs[0]?.id ?? null;
      setSelectedDivisionId(firstDivId);
      setLoadingEvent(false);

      await fetchEventData(resolved.id, firstDivId);
    }

    init();

    return () => {
      cancelled = true;
    };
  }, [eventId, fetchEventData]);

  const status = useMemo(() => getEventStatus(event), [event]);
  const isEventLive = status === 'live';

  // Track user activity to pause live auto-polling after 15 min of inactivity
  useEffect(() => {
    if (!isEventLive || typeof window === 'undefined') return;
    const onActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const evs = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    evs.forEach((name) => window.addEventListener(name, onActivity, { passive: true }));
    return () => {
      evs.forEach((name) => window.removeEventListener(name, onActivity));
    };
  }, [isEventLive]);

  // Smart Rate-Limit-Friendly Auto-Refresh: 60s ONLY on Live/Ongoing events
  useEffect(() => {
    if (!isEventLive || !event?.id || isInactivePaused) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastActivityRef.current >= INACTIVITY_PAUSE_MS) {
        setIsInactivePaused(true);
        return;
      }
      fetchEventData(event.id, selectedDivisionId, { forceRefresh: true });
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isEventLive, event?.id, selectedDivisionId, isInactivePaused, fetchEventData]);

  // Derived Cooperative OPR & 4 KPI Stats
  const oprMap = useMemo(() => calculateOPR(teams, matches), [teams, matches]);

  const kpis = useMemo(() => {
    let scoredNonPractice = 0;
    let highScore = 0;
    for (const match of matches) {
      const parsed = extractCooperativeMatch(match);
      if (parsed.isScored && parsed.roundType !== 'practice') {
        scoredNonPractice += 1;
        if (parsed.score > highScore) {
          highScore = parsed.score;
        }
      }
    }
    const avgScore = scoredNonPractice > 0 ? calculateMeanScore(matches) : null;
    return {
      teamsCount: teams.length,
      qualsPlayed: scoredNonPractice,
      avgScore: avgScore != null ? avgScore.toFixed(1) : '—',
      highScore: scoredNonPractice > 0 ? highScore : '—'
    };
  }, [teams, matches]);

  // Evaluate Queue Alert directly against live division matches
  const alertResult = useMemo(
    () => evaluateQueueAlert(matches, queueConfig),
    [matches, queueConfig]
  );

  useEffect(() => {
    if (shouldTriggerAudio(alertResult, lastAlertedMatchIdRef.current)) {
      lastAlertedMatchIdRef.current = alertResult.teamMatch.id;
      setDismissedMatchId(null);
      if (!muted) {
        playQueueAlertChime().catch(() => {});
      }
    }
  }, [alertResult, muted]);

  const selectedDivision = useMemo(
    () => divisions.find((d) => d.id === selectedDivisionId) || divisions[0] || null,
    [divisions, selectedDivisionId]
  );

  const isEventFavorited = useMemo(() => {
    if (!event) return false;
    const idStr = event.id != null ? String(event.id) : '';
    const skuStr = event.sku ? String(event.sku) : '';
    return Boolean(
      (idStr && favoriteIds.includes(idStr)) ||
        (skuStr && favoriteIds.includes(skuStr))
    );
  }, [event, favoriteIds]);

  const handleToggleFavorite = () => {
    const id = event?.id ?? event?.sku;
    if (!id) return;
    toggleFavorite('events', id);
    setFavoriteIds(getFavorites().events || []);
  };

  const handleDivisionSelect = (divId) => {
    if (divId === selectedDivisionId) return;
    setSelectedDivisionId(divId);
    lastActivityRef.current = Date.now();
    if (event?.id) {
      fetchDivisionOnly(event.id, divId);
    }
  };

  const handleManualRefresh = () => {
    lastActivityRef.current = Date.now();
    setIsInactivePaused(false);
    if (event?.id) {
      fetchEventData(event.id, selectedDivisionId, { forceRefresh: true });
    }
  };

  const handleResumeAutoRefresh = () => {
    lastActivityRef.current = Date.now();
    setIsInactivePaused(false);
    if (event?.id) {
      fetchEventData(event.id, selectedDivisionId, { forceRefresh: true });
    }
  };

  const handleChangeQueueConfig = useCallback((nextConfig) => {
    const merged = setQueueAlertConfig(nextConfig);
    setQueueConfig(merged);
    if (merged.enabled) {
      unlockAudioContext().catch(() => {});
    }
  }, []);

  const handleSetQueueAlertTeam = useCallback((teamNumber) => {
    const clean = String(teamNumber || '').trim().toUpperCase();
    if (!clean) return;
    const current = getQueueAlertConfig();
    const merged = setQueueAlertConfig({
      teamNumber: clean,
      matchesAhead: current.matchesAhead || 2,
      enabled: true
    });
    setQueueConfig(merged);
    unlockAudioContext().catch(() => {});
    setActiveTab('matches');
  }, []);

  const handleSelectTeam = useCallback((teamNumber) => {
    const clean = String(teamNumber || '').trim().toUpperCase();
    if (!clean) return;
    setSelectedTeam(clean);
  }, []);

  const handleOpenCompare = useCallback((initial = []) => {
    const list = Array.isArray(initial)
      ? initial.filter(Boolean)
      : initial
      ? [initial]
      : [];
    setCompareInitialTeams(list);
    setIsCompareOpen(true);
  }, []);

  const handleToggleMute = () => {
    const next = !muted;
    setAudioMuted(next);
    setMuted(next);
  };

  const handleCopySku = async () => {
    if (!event?.sku) return;
    try {
      await navigator.clipboard?.writeText(event.sku);
      setCopiedSku(true);
      setTimeout(() => setCopiedSku(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleExportIcs = () => {
    if (!event) return;
    exportEventCalendar(event, matches);
  };

  const showAlertBanner =
    alertResult?.shouldAlert &&
    alertResult?.teamMatch?.id !== dismissedMatchId;

  const locText = event?.location
    ? [event.location.venue, event.location.city, event.location.region, event.location.country]
        .filter(Boolean)
        .join(', ')
    : '';
  const dateText = event ? formatDateRange(event.start, event.end, lang) : '';

  const tabs = [
    { id: 'matches', label: t.tabMatches, count: matches.length },
    { id: 'rankings', label: t.tabRankings, count: rankings.length },
    { id: 'skills', label: t.tabSkills, count: null },
    { id: 'teams', label: t.tabTeams, count: teams.length },
    { id: 'awards', label: t.tabAwards, count: awards.length }
  ];

  if (loadingEvent) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-28 rounded-lg bg-warm-subtle" />
        <div className="rounded-xl border border-warm-border bg-warm-surface p-6 space-y-3">
          <div className="h-7 w-2/3 rounded bg-warm-subtle" />
          <div className="h-4 w-1/3 rounded bg-warm-subtle" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl border border-warm-border bg-warm-surface" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !event) {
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
          className="rounded-xl border border-status-danger/40 bg-warm-surface p-6 flex items-start gap-3 text-status-danger"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-medium text-sm">{error || t.notFound}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Active Queue Alert Banner */}
      {showAlertBanner && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-terra-border bg-terra-soft px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium text-terra-text">
            <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{alertResult.message}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? t.unmute : t.mute}
              title={muted ? t.unmute : t.mute}
              className="w-8 h-8 rounded-lg text-terra-text hover:bg-warm-surface/70 flex items-center justify-center transition-colors"
            >
              {muted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setDismissedMatchId(alertResult.teamMatch?.id ?? '__dismissed__')}
              aria-label={t.dismiss}
              title={t.dismiss}
              className="w-8 h-8 rounded-lg text-terra-text hover:bg-warm-surface/70 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Inactivity Auto-Refresh Paused Banner */}
      {isEventLive && isInactivePaused && (
        <div className="rounded-xl border border-warm-border bg-warm-subtle px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-warm-muted">
          <span>{t.pausedInactivity}</span>
          <button
            type="button"
            onClick={handleResumeAutoRefresh}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-warm-surface border border-warm-border text-warm-ink font-medium hover:border-terra-border transition-colors"
          >
            <Play className="w-3 h-3" aria-hidden="true" />
            <span>{t.resume}</span>
          </button>
        </div>
      )}

      {/* Top Back Row */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-warm-muted hover:text-warm-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t.back}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label={isEventFavorited ? t.favoriteRemove : t.favoriteAdd}
            aria-pressed={isEventFavorited}
            title={isEventFavorited ? t.favoriteRemove : t.favoriteAdd}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
              isEventFavorited
                ? 'bg-terra-soft text-terra-text border-terra-border'
                : 'bg-warm-surface hover:bg-warm-subtle text-warm-muted hover:text-warm-ink border-warm-border'
            }`}
          >
            <Star className={`w-4 h-4 ${isEventFavorited ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => handleOpenCompare([])}
            aria-label={t.compare}
            title={t.compare}
            className="h-9 px-2.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-warm-muted hover:text-warm-ink flex items-center gap-1.5 text-xs font-medium transition-colors"
          >
            <GitCompareArrows className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t.compare}</span>
          </button>

          <button
            type="button"
            onClick={handleExportIcs}
            aria-label={t.downloadIcs}
            title={t.downloadIcs}
            className="h-9 px-2.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-warm-muted hover:text-warm-ink flex items-center gap-1.5 text-xs font-medium transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">.ics</span>
          </button>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={loadingData}
            aria-label={t.refresh}
            className="h-9 px-3 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-warm-ink flex items-center gap-1.5 text-xs font-medium disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">{t.refresh}</span>
          </button>
        </div>
      </div>

      {/* Event Header Card */}
      <div className="rounded-xl border border-warm-border bg-warm-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
              status === 'live'
                ? 'bg-status-live/10 text-status-live border-status-live/25'
                : status === 'completed'
                ? 'bg-warm-subtle text-warm-muted border-warm-border'
                : 'bg-terra-soft text-terra-text border-terra-border'
            }`}
          >
            {status === 'live' && (
              <span className="w-1.5 h-1.5 rounded-full bg-status-live" aria-hidden="true" />
            )}
            <span>
              {status === 'live'
                ? t.live
                : status === 'completed'
                ? t.completed
                : t.upcoming}
            </span>
          </span>

          {event.sku && (
            <button
              type="button"
              onClick={handleCopySku}
              className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded bg-warm-subtle hover:bg-terra-soft text-warm-muted hover:text-terra-text border border-warm-border transition-colors"
            >
              <span>{event.sku}</span>
              {copiedSku ? (
                <Check className="w-3 h-3 text-status-live" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3 opacity-70" aria-hidden="true" />
              )}
            </button>
          )}

          {isEventLive && !isInactivePaused && (
            <span className="text-[11px] font-mono text-warm-muted">
              {t.liveAutoRefresh}
            </span>
          )}

          {lastUpdated && (
            <span className="text-[11px] font-mono text-warm-muted ml-auto">
              {t.updatedAt(formatTime(lastUpdated))}
            </span>
          )}
        </div>

        <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-warm-ink leading-tight">
          {event.name}
        </h1>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-warm-muted">
          {dateText && (
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{dateText}</span>
            </span>
          )}
          {locText && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{locText}</span>
            </span>
          )}
        </div>

        {/* Division Pills */}
        {divisions.length > 1 && (
          <div className="pt-2 border-t border-warm-border flex flex-wrap items-center gap-1.5">
            {divisions.map((div) => {
              const active = div.id === selectedDivisionId;
              return (
                <button
                  key={div.id}
                  type="button"
                  onClick={() => handleDivisionSelect(div.id)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-terra-soft text-terra-text border-terra-border'
                      : 'bg-warm-subtle/60 text-warm-muted hover:text-warm-ink hover:bg-warm-subtle border-transparent'
                  }`}
                >
                  {div.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Partial Data Warning */}
      {partialWarning && (
        <div
          role="alert"
          className="rounded-xl border border-status-warn/40 bg-warm-surface px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-status-warn"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{partialWarning}</span>
          </span>
          <button
            type="button"
            onClick={handleManualRefresh}
            className="px-2.5 py-1 rounded border border-warm-border bg-warm-subtle text-warm-ink font-medium"
          >
            {t.retry}
          </button>
        </div>
      )}

      {/* Compact 4-Stat KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-warm-border bg-warm-surface px-4 py-3.5">
          <div className="text-xs text-warm-muted font-medium">{t.kpiTeams}</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-warm-ink">
            {kpis.teamsCount}
          </div>
        </div>

        <div className="rounded-xl border border-warm-border bg-warm-surface px-4 py-3.5">
          <div className="text-xs text-warm-muted font-medium">{t.kpiQuals}</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-warm-ink">
            {kpis.qualsPlayed}
          </div>
        </div>

        <div className="rounded-xl border border-warm-border bg-warm-surface px-4 py-3.5">
          <div className="text-xs text-warm-muted font-medium">{t.kpiAvg}</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-warm-ink">
            {kpis.avgScore}
          </div>
        </div>

        <div className="rounded-xl border border-warm-border bg-warm-surface px-4 py-3.5">
          <div className="text-xs text-warm-muted font-medium">{t.kpiHigh}</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-terra-text">
            {kpis.highScore}
          </div>
        </div>
      </div>

      {/* Primary 5-Tab Bar */}
      <div className="border-b border-warm-border overflow-x-auto">
        <div role="tablist" aria-label="Event sections" className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-2.5 text-sm font-medium inline-flex items-center gap-1.5 transition-colors border-b-2 -mb-px ${
                  isSelected
                    ? 'border-terra text-terra-text'
                    : 'border-transparent text-warm-muted hover:text-warm-ink'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count != null && tab.count > 0 && (
                  <span className="font-mono text-xs tabular-nums opacity-75">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Panel */}
      <div role="tabpanel">
        {activeTab === 'matches' && (
          <MatchesTab
            matches={matches}
            teams={teams}
            event={event}
            queueConfig={queueConfig}
            onChangeQueueConfig={handleChangeQueueConfig}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}

        {activeTab === 'rankings' && (
          <RankingsTab
            rankings={rankings}
            teams={teams}
            matches={matches}
            oprMap={oprMap}
            event={event}
            division={selectedDivision}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}

        {activeTab === 'skills' && (
          <SkillsTab
            skills={skills}
            teams={teams}
            event={event}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}

        {activeTab === 'teams' && (
          <TeamsTab
            teams={teams}
            rankings={rankings}
            skills={skills}
            oprMap={oprMap}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}

        {activeTab === 'awards' && (
          <AwardsTab
            awards={awards}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}
      </div>

      {/* Team Profile Slide-Over */}
      <TeamProfileDrawer
        isOpen={Boolean(selectedTeam)}
        onClose={() => setSelectedTeam(null)}
        teamNumber={selectedTeam}
        event={event}
        division={selectedDivision}
        matches={matches}
        rankings={rankings}
        skills={skills}
        teams={teams}
        awards={awards}
        oprMap={oprMap}
        onSelectTeam={handleSelectTeam}
        onOpenCompare={handleOpenCompare}
        onSetQueueAlertTeam={handleSetQueueAlertTeam}
        lang={lang}
      />

      {/* Team Compare Modal */}
      <TeamCompareModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        initialTeams={compareInitialTeams}
        teams={teams}
        rankings={rankings}
        skills={skills}
        matches={matches}
        oprMap={oprMap}
        onSelectTeam={handleSelectTeam}
        lang={lang}
      />
    </div>
  );
}
