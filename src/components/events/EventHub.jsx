import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Star,
  Calendar,
  MapPin,
  Bell,
  Volume2,
  VolumeX,
  X,
  AlertCircle,
  Copy,
  Check,
  Play,
  ExternalLink,
  Scale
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
import {
  computeFinalistRankings,
  computeTeamQualStats,
  extractCooperativeMatch,
  normalizeEventSkills
} from '../../utils/viqrc';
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
import OverviewTab from './OverviewTab';
import MatchesTab from './MatchesTab';
import RankingsTab from './RankingsTab';
import SkillsTab from './SkillsTab';
import TeamsTab from './TeamsTab';
import AwardsTab from './AwardsTab';
import TeamProfileDrawer from './TeamProfileDrawer';
import TeamCompareModal from './TeamCompareModal';

const AUTO_REFRESH_INTERVAL_MS = 60 * 1000;
const INACTIVITY_PAUSE_MS = 15 * 60 * 1000;
const MAX_COMPARE_TEAMS = 3;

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
    compare: 'Compare',
    compareTeams: 'Compare Teams',
    downloadIcs: 'Add to calendar',
    openRobotEvents: 'RobotEvents',
    favorite: 'Favorite',
    favorited: 'Favorited',
    favoriteAdd: 'Add to favorites',
    favoriteRemove: 'Remove from favorites',
    queueAlert: 'Queue Alert',
    tabOverview: 'Overview',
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
    updatedAt: (str) => `Updated ${str}`,
    clearCompare: 'Clear'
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
    compare: 'So sánh',
    compareTeams: 'So sánh đội',
    downloadIcs: 'Thêm vào lịch',
    openRobotEvents: 'RobotEvents',
    favorite: 'Lưu giải',
    favorited: 'Đã lưu',
    favoriteAdd: 'Thêm yêu thích',
    favoriteRemove: 'Bỏ yêu thích',
    queueAlert: 'Báo lên sân',
    tabOverview: 'Tổng quan',
    tabMatches: 'Trận đấu',
    tabRankings: 'Xếp hạng',
    tabSkills: 'Skills',
    tabTeams: 'Đội thi',
    tabAwards: 'Giải thưởng',
    loadingEvent: 'Đang tải giải đấu...',
    notFound: 'Không tìm thấy giải đấu này.',
    rateLimitError: 'Đã chạm giới hạn RobotEvents (100 req/phút). Vui lòng chờ và thử lại.',
    partialError: 'Một số dữ liệu giải đấu chưa thể làm mới.',
    retry: 'Thử lại',
    mute: 'Tắt âm',
    unmute: 'Bật âm',
    dismiss: 'Ẩn thông báo',
    updatedAt: (str) => `Cập nhật ${str}`,
    clearCompare: 'Xóa'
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

function getEventTierLabel(event) {
  const level = String(event?.level || '').trim();
  if (!level || /^other$/i.test(level)) return '';
  if (/world/i.test(level)) return 'World';
  if (/signature/i.test(level)) return 'Signature';
  if (/national/i.test(level)) return 'National';
  if (/regional|state/i.test(level)) return 'Regional';
  return '';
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

export default function EventHub({
  eventId,
  initialEvent = null,
  onBack,
  onOpenFullTeamProfile = null,
  sharedCompareTeams = null,
  onSharedToggleCompare = null,
  onOpenSeasonCompare = null,
  lang = 'en'
}) {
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

  const [activeTab, setActiveTab] = useState('overview');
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
  const [localCompareTeams, setLocalCompareTeams] = useState([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [queuePanelRequested, setQueuePanelRequested] = useState(false);

  const isSharedCompare = Array.isArray(sharedCompareTeams) && typeof onSharedToggleCompare === 'function';
  const compareTeams = isSharedCompare ? sharedCompareTeams : localCompareTeams;

  const mountedRef = useRef(true);
  const reqSeqRef = useRef(0);
  const divReqSeqRef = useRef(0);
  const lastActivityRef = useRef(Date.now());
  const lastAlertedMatchIdRef = useRef(null);
  const tabRefs = useRef(new Map());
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

  // Auto-scroll active tab pill into view on narrow screens
  useEffect(() => {
    const el = tabRefs.current.get(activeTab);
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      } catch {
        // Ignore in happy-dom / older browsers
      }
    }
  }, [activeTab]);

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

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setError(null);
      setPartialWarning('');
      setSelectedTeam(null);
      setLocalCompareTeams([]);
      setIsCompareOpen(false);
      setActiveTab('overview');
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

  // Derived analytics
  const oprMap = useMemo(() => calculateOPR(teams, matches), [teams, matches]);
  const teamQualStats = useMemo(() => computeTeamQualStats(matches), [matches]);
  const finalists = useMemo(() => computeFinalistRankings(matches, teams), [matches, teams]);
  const normalizedSkills = useMemo(() => normalizeEventSkills(skills, teams), [skills, teams]);

  const kpis = useMemo(() => {
    let scoredNonPractice = 0;
    let totalNonPractice = 0;
    let highScore = 0;
    for (const match of matches) {
      const parsed = extractCooperativeMatch(match);
      if (parsed.roundType !== 'practice') {
        totalNonPractice += 1;
        if (parsed.isScored) {
          scoredNonPractice += 1;
          if (parsed.score > highScore) {
            highScore = parsed.score;
          }
        }
      }
    }
    const avgScore = scoredNonPractice > 0 ? calculateMeanScore(matches) : null;
    return {
      teamsCount: teams.length,
      qualsPlayed: scoredNonPractice,
      totalNonPractice,
      avgScore: avgScore != null ? avgScore.toFixed(1) : '—',
      highScore: scoredNonPractice > 0 ? highScore : '—'
    };
  }, [teams, matches]);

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

  const isDivisionScopedTab = activeTab === 'matches' || activeTab === 'rankings';
  const showDivisionNav = divisions.length > 1 && isDivisionScopedTab;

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

  const handleDivisionSelect = useCallback(
    (divId) => {
      if (divId === selectedDivisionId) return;
      setSelectedDivisionId(divId);
      lastActivityRef.current = Date.now();
      if (event?.id) {
        fetchDivisionOnly(event.id, divId);
      }
    },
    [selectedDivisionId, event?.id, fetchDivisionOnly]
  );

  const handleSelectDivisionAndTab = useCallback(
    (divId, nextTab) => {
      setActiveTab(nextTab);
      if (divId !== selectedDivisionId) {
        setSelectedDivisionId(divId);
        lastActivityRef.current = Date.now();
        if (event?.id) {
          fetchDivisionOnly(event.id, divId);
        }
      }
    },
    [selectedDivisionId, event?.id, fetchDivisionOnly]
  );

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
    setQueuePanelRequested(true);
    setActiveTab('matches');
  }, []);

  const handleSelectTeam = useCallback((teamNumber) => {
    const clean = String(teamNumber || '').trim().toUpperCase();
    if (!clean) return;
    setSelectedTeam(clean);
  }, []);

  const handleToggleCompareTeam = useCallback(
    (teamNumber) => {
      if (isSharedCompare) {
        onSharedToggleCompare(teamNumber);
        return;
      }
      const clean = String(teamNumber || '').trim().toUpperCase();
      if (!clean) return;
      setLocalCompareTeams((prev) => {
        if (prev.includes(clean)) {
          return prev.filter((item) => item !== clean);
        }
        if (prev.length >= MAX_COMPARE_TEAMS) {
          return [...prev.slice(1), clean];
        }
        return [...prev, clean];
      });
    },
    [isSharedCompare, onSharedToggleCompare]
  );

  const handleOpenCompare = useCallback(
    (initial = []) => {
      const list = Array.isArray(initial)
        ? initial.filter(Boolean)
        : initial
        ? [initial]
        : [];
      if (isSharedCompare) {
        for (const item of list) {
          const clean = String(item).trim().toUpperCase();
          if (clean && !sharedCompareTeams.includes(clean)) {
            onSharedToggleCompare(clean);
          }
        }
        if (onOpenSeasonCompare) {
          setSelectedTeam(null);
          onOpenSeasonCompare();
          return;
        }
      }
      if (list.length > 0) {
        setLocalCompareTeams((prev) => {
          const merged = [...prev];
          for (const item of list) {
            const clean = String(item).trim().toUpperCase();
            if (clean && !merged.includes(clean) && merged.length < MAX_COMPARE_TEAMS) {
              merged.push(clean);
            }
          }
          return merged;
        });
      }
      setIsCompareOpen(true);
    },
    [isSharedCompare, sharedCompareTeams, onSharedToggleCompare, onOpenSeasonCompare]
  );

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
        .join(' · ')
    : '';
  const dateText = event ? formatDateRange(event.start, event.end, lang) : '';
  const tierLabel = getEventTierLabel(event);
  const robotEventsUrl = event?.sku
    ? `https://www.robotevents.com/robot-competitions/vex-iq-competition/${encodeURIComponent(event.sku)}.html`
    : '';

  const tabs = [
    { id: 'overview', label: t.tabOverview, count: null },
    { id: 'matches', label: t.tabMatches, count: kpis.totalNonPractice || matches.length },
    { id: 'rankings', label: t.tabRankings, count: rankings.length },
    { id: 'skills', label: t.tabSkills, count: normalizedSkills.length },
    { id: 'teams', label: t.tabTeams, count: teams.length },
    { id: 'awards', label: t.tabAwards, count: awards.length }
  ];

  if (loadingEvent) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="rounded-2xl border border-warm-border bg-warm-surface p-5 space-y-3">
          <div className="h-4 w-40 rounded bg-warm-subtle" />
          <div className="h-7 w-2/3 rounded bg-warm-subtle" />
          <div className="h-4 w-1/2 rounded bg-warm-subtle" />
        </div>
        <div className="h-20 rounded-2xl border border-warm-border bg-warm-surface" />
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
          className="rounded-2xl border border-status-danger/40 bg-warm-surface p-6 flex items-start gap-3 text-status-danger"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="font-medium text-sm">{error || t.notFound}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-16 sm:pb-8">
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

      {/* Compact Unified Event Header Card */}
      <header className="rounded-2xl border border-warm-border bg-warm-surface p-4 sm:p-5 space-y-3">
        {/* Top Breadcrumb + Live Refresh Meta */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 font-medium text-warm-muted hover:text-terra-text transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.back}</span>
            </button>
            {event.sku && (
              <>
                <span className="text-warm-muted/50" aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={handleCopySku}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-warm-muted hover:text-terra-text transition-colors"
                >
                  <span>{event.sku}</span>
                  {copiedSku ? (
                    <Check className="w-3 h-3 text-status-live" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-60" aria-hidden="true" />
                  )}
                </button>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isEventLive && !isInactivePaused && (
              <span className="hidden sm:inline text-[11px] font-mono text-warm-muted">
                {t.liveAutoRefresh}
              </span>
            )}
            {lastUpdated && (
              <span className="text-[11px] font-mono text-warm-muted">
                {t.updatedAt(formatTime(lastUpdated))}
              </span>
            )}
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={loadingData}
              aria-label={t.refresh}
              title={t.refresh}
              className="h-7 px-2.5 rounded-lg border border-warm-border bg-warm-bg hover:bg-warm-subtle text-warm-ink inline-flex items-center gap-1 text-xs font-medium disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">{t.refresh}</span>
            </button>
          </div>
        </div>

        {/* Metadata Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              status === 'live'
                ? 'bg-status-live/12 text-status-live border-status-live/30'
                : status === 'completed'
                ? 'bg-warm-subtle text-warm-muted border-warm-border'
                : 'bg-terra-soft text-terra-text border-terra-border'
            }`}
          >
            {status === 'live' && (
              <span className="w-1.5 h-1.5 rounded-full bg-status-live animate-pulse" aria-hidden="true" />
            )}
            <span>
              {status === 'live' ? t.live : status === 'completed' ? t.completed : t.upcoming}
            </span>
          </span>

          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle text-warm-ink border border-warm-border">
            VIQRC · Level Up
          </span>

          {dateText && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-warm-bg text-warm-muted border border-warm-border">
              <Calendar className="w-3 h-3" aria-hidden="true" />
              <span>{dateText}</span>
            </span>
          )}

          {tierLabel && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-terra-soft text-terra-text border border-terra-border">
              {tierLabel}
            </span>
          )}

          {showDivisionNav && selectedDivision && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-terra text-white">
              {selectedDivision.name}
            </span>
          )}
        </div>

        {/* Event Title & Location */}
        <div className="space-y-1">
          <h1 className="font-serif text-xl sm:text-3xl font-semibold tracking-tight text-warm-ink leading-tight">
            {event.name}
          </h1>
          {locText && (
            <p className="inline-flex items-start gap-1.5 text-xs sm:text-sm text-warm-muted">
              <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-75" aria-hidden="true" />
              <span>{locText}</span>
            </p>
          )}
        </div>

        {/* Inline Utility Action Row */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label={isEventFavorited ? t.favoriteRemove : t.favoriteAdd}
            aria-pressed={isEventFavorited}
            className={`h-8 px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
              isEventFavorited
                ? 'bg-terra-soft text-terra-text border-terra-border'
                : 'bg-warm-bg hover:bg-warm-subtle text-warm-ink border-warm-border'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isEventFavorited ? 'fill-current' : ''}`} aria-hidden="true" />
            <span>{isEventFavorited ? t.favorited : t.favorite}</span>
          </button>

          <button
            type="button"
            onClick={handleExportIcs}
            aria-label={t.downloadIcs}
            className="h-8 px-3 rounded-lg border border-warm-border bg-warm-bg hover:bg-warm-subtle text-warm-ink inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-warm-muted" aria-hidden="true" />
            <span>{t.downloadIcs}</span>
          </button>

          {robotEventsUrl && (
            <a
              href={robotEventsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 rounded-lg border border-warm-border bg-warm-bg hover:bg-warm-subtle text-warm-ink inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-warm-muted" aria-hidden="true" />
              <span>{t.openRobotEvents}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => {
              setQueuePanelRequested((prev) => (activeTab === 'matches' ? !prev : true));
              setActiveTab('matches');
            }}
            className={`h-8 px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
              queueConfig?.enabled && queueConfig?.teamNumber
                ? 'bg-terra-soft text-terra-text border-terra-border'
                : 'bg-warm-bg hover:bg-warm-subtle text-warm-ink border-warm-border'
            }`}
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {queueConfig?.enabled && queueConfig?.teamNumber
                ? `${t.queueAlert}: ${queueConfig.teamNumber}`
                : t.queueAlert}
            </span>
          </button>
        </div>
      </header>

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

      {/* Primary 6-Tab Navigation Strip */}
      <div className="space-y-2.5">
        <div className="overflow-x-auto pb-0.5 -mx-1 px-1">
          <div
            role="tablist"
            aria-label="Event sections"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-warm-subtle border border-warm-border min-w-max"
          >
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    if (el) tabRefs.current.set(tab.id, el);
                    else tabRefs.current.delete(tab.id);
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors ${
                    isSelected
                      ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                      : 'text-warm-muted hover:text-warm-ink border border-transparent'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count != null && tab.count > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] tabular-nums leading-none ${
                        isSelected
                          ? 'bg-terra-soft text-terra-text'
                          : 'bg-warm-surface/70 text-warm-muted'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-terra"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scoped Division Selector — strictly on Matches & Rankings */}
        {showDivisionNav && (
          <nav
            aria-label="Divisions"
            className="flex flex-wrap items-center gap-1.5"
          >
            {divisions.map((div) => {
              const active = div.id === selectedDivisionId;
              return (
                <button
                  key={div.id}
                  type="button"
                  onClick={() => handleDivisionSelect(div.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-pressed={active}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-terra text-white border-terra shadow-xs'
                      : 'bg-warm-surface text-warm-muted hover:text-warm-ink hover:bg-warm-subtle border-warm-border'
                  }`}
                >
                  {div.name}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Active Tab Panel */}
      <div role="tabpanel">
        {activeTab === 'overview' && (
          <OverviewTab
            event={event}
            status={status}
            divisions={divisions}
            matches={matches}
            rankings={rankings}
            skills={skills}
            teams={teams}
            awards={awards}
            finalists={finalists}
            kpis={kpis}
            onSelectTeam={handleSelectTeam}
            onNavigateTab={setActiveTab}
            onSelectDivisionAndTab={handleSelectDivisionAndTab}
            lang={lang}
          />
        )}

        {activeTab === 'matches' && (
          <MatchesTab
            matches={matches}
            teams={teams}
            queueConfig={queueConfig}
            onChangeQueueConfig={handleChangeQueueConfig}
            onSelectTeam={handleSelectTeam}
            queuePanelOpen={queuePanelRequested}
            onToggleQueuePanel={() => setQueuePanelRequested((prev) => !prev)}
            lang={lang}
          />
        )}

        {activeTab === 'rankings' && (
          <RankingsTab
            rankings={rankings}
            teams={teams}
            matches={matches}
            skills={skills}
            oprMap={oprMap}
            teamQualStats={teamQualStats}
            finalists={finalists}
            compareTeams={compareTeams}
            onToggleCompareTeam={handleToggleCompareTeam}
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
            compareTeams={compareTeams}
            onToggleCompareTeam={handleToggleCompareTeam}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}

        {activeTab === 'awards' && (
          <AwardsTab
            awards={awards}
            teams={teams}
            onSelectTeam={handleSelectTeam}
            lang={lang}
          />
        )}
      </div>

      {/* Floating Bottom Compare Dock (standalone mode; LiveEvents renders shared dock) */}
      {!isSharedCompare && compareTeams.length > 0 && !isCompareOpen && (
        <div
          role="region"
          aria-label={t.compareTeams}
          className="fixed bottom-20 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-warm-border bg-warm-surface/95 backdrop-blur-md shadow-lg px-2.5 py-2 flex items-center gap-1.5 flex-wrap justify-center"
        >
          {compareTeams.map((num) => (
            <span
              key={num}
              className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-warm-subtle border border-warm-border font-mono tabular-nums text-xs font-semibold text-warm-ink"
            >
              <span>{num}</span>
              <button
                type="button"
                onClick={() => handleToggleCompareTeam(num)}
                aria-label={`Remove ${num}`}
                className="p-0.5 rounded hover:bg-warm-bg text-warm-muted hover:text-warm-ink transition-colors"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          ))}

          <button
            type="button"
            onClick={() => setIsCompareOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-terra hover:bg-terra-hover text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Scale className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.compare} ({compareTeams.length})</span>
          </button>
        </div>
      )}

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
        teamQualStats={teamQualStats}
        onSelectTeam={handleSelectTeam}
        onOpenFullProfile={
          onOpenFullTeamProfile
            ? (teamNum) => {
                setSelectedTeam(null);
                onOpenFullTeamProfile(teamNum);
              }
            : null
        }
        onOpenCompare={handleOpenCompare}
        onSetQueueAlertTeam={handleSetQueueAlertTeam}
        lang={lang}
      />

      {/* Team Compare Modal */}
      <TeamCompareModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        initialTeams={compareTeams}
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
