import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search,
  RefreshCw,
  Star,
  MapPin,
  Copy,
  Check,
  AlertCircle,
  X,
  Users,
  ChevronLeft,
  ChevronRight,
  ArrowRight
} from 'lucide-react';
import {
  DEFAULT_SEASON_ID,
  getEventsByWindow,
  getEventsBySku,
  getSeasonEventIndex,
  getTeam,
  getTeamEvents,
  getWorldSkills,
  resolveEventByIdOrSku
} from '../../utils/eventsApi';
import {
  getFavorites,
  toggleFavorite,
  subscribeToStorage
} from '../../utils/eventsStorage';
import { isEventCancelled } from '../../utils/viqrc';
import CountryPicker from './CountryPicker';

const SKU_PATTERN = /^(RE|VE|IQ)-/i;
const TEAM_NUMBER_PATTERN = /^\d{1,6}[A-Za-z]?$/;
const MAX_FAVORITE_LOOKUPS = 15;
const PAGE_SIZE = 30;

const COPY = {
  en: {
    title: 'Live Events',
    subtitle: 'Global VEX IQ Level Up (2026–27) tournaments',
    refresh: 'Refresh',
    liveNow: 'Live Now',
    thisWeek: 'This Week',
    upcoming: 'Upcoming',
    recent: 'Recent',
    favorites: 'Favorites',
    hideCanceled: 'Hide canceled',
    searchPlaceholder: 'Event, city, SKU, or Team #...',
    searchBtn: 'Search',
    searchHint: 'Press Enter to search all Season 203 events, SKUs, or any Team #.',
    allCountries: 'All Countries',
    eventList: 'Event List',
    live: 'Live',
    completed: 'Completed',
    upcomingBadge: 'Upcoming',
    divisions: 'divisions',
    retry: 'Retry',
    clearSearch: 'Clear',
    fallbackWeek: "No live events right now — showing this week's tournaments.",
    fallbackUpcoming: 'No live events right now — showing upcoming tournaments.',
    rateLimitError: 'RobotEvents rate limit reached (100 req/min). Please wait a moment and retry.',
    genericError: 'Unable to load events right now. Please try again.',
    noFavorites: 'No favorite events saved yet. Star any tournament to pin it here.',
    noMatchesFilter: 'No tournaments match your current filter.',
    noEventsWindow: 'No tournaments found in this window.',
    noTeamEvents: (num) => `No Level Up events found for Team ${num}.`,
    noSkuEvents: (sku) => `No event found with SKU "${sku}".`,
    teamChip: (num) => `Events for Team ${num}`,
    skuChip: (sku) => `SKU: ${sku}`,
    globalChip: (q) => `All Season 203: "${q}"`,
    copied: 'Copied SKU',
    copySku: 'Copy SKU',
    favoriteAdd: 'Add to favorites',
    favoriteRemove: 'Remove from favorites',
    statShowing: 'Showing',
    statLive: 'Live Now',
    statCountries: 'Countries',
    pinnedTitle: 'Favorites',
    pinnedEmpty: 'Star any tournament or team to keep quick access here.',
    viewFavorites: 'View all',
    skillsLeadersTitle: 'World Skills Leaders',
    allSkills: 'All',
    pinnedTeamsLabel: 'Teams',
    pinnedEventsLabel: 'Events',
    prev: 'Prev',
    next: 'Next'
  },
  vi: {
    title: 'Giải Đấu Trực Tiếp',
    subtitle: 'Các giải VEX IQ Level Up (2026–27) toàn cầu',
    refresh: 'Làm mới',
    liveNow: 'Đang diễn ra',
    thisWeek: 'Tuần này',
    upcoming: 'Sắp tới',
    recent: 'Gần đây',
    favorites: 'Yêu thích',
    hideCanceled: 'Ẩn giải đã hủy',
    searchPlaceholder: 'Tên giải, thành phố, SKU, hoặc số đội...',
    searchBtn: 'Tìm',
    searchHint: 'Nhấn Enter để tìm toàn mùa 203, theo SKU hoặc mã đội.',
    allCountries: 'Tất cả quốc gia',
    eventList: 'Danh sách giải đấu',
    live: 'Trực tiếp',
    completed: 'Đã kết thúc',
    upcomingBadge: 'Sắp tới',
    divisions: 'bảng đấu',
    retry: 'Thử lại',
    clearSearch: 'Xóa',
    fallbackWeek: 'Hiện không có giải đang diễn ra — hiển thị các giải trong tuần này.',
    fallbackUpcoming: 'Hiện không có giải đang diễn ra — hiển thị các giải sắp tới.',
    rateLimitError: 'Đã chạm giới hạn RobotEvents (100 req/phút). Vui lòng chờ một lát và thử lại.',
    genericError: 'Không thể tải danh sách giải đấu. Vui lòng thử lại.',
    noFavorites: 'Chưa có giải đấu yêu thích. Nhấn dấu sao để lưu giải tại đây.',
    noMatchesFilter: 'Không có giải đấu phù hợp với bộ lọc hiện tại.',
    noEventsWindow: 'Không tìm thấy giải đấu trong khoảng thời gian này.',
    noTeamEvents: (num) => `Không tìm thấy giải Level Up cho đội ${num}.`,
    noSkuEvents: (sku) => `Không tìm thấy giải với SKU "${sku}".`,
    teamChip: (num) => `Giải của đội ${num}`,
    skuChip: (sku) => `SKU: ${sku}`,
    globalChip: (q) => `Toàn mùa 203: "${q}"`,
    copied: 'Đã chép SKU',
    copySku: 'Sao chép SKU',
    favoriteAdd: 'Thêm yêu thích',
    favoriteRemove: 'Bỏ yêu thích',
    statShowing: 'Hiển thị',
    statLive: 'Đang đấu',
    statCountries: 'Quốc gia',
    pinnedTitle: 'Yêu thích',
    pinnedEmpty: 'Nhấn dấu sao ở giải đấu hoặc đội thi để mở nhanh tại đây.',
    viewFavorites: 'Xem tất cả',
    skillsLeadersTitle: 'Dẫn đầu World Skills',
    allSkills: 'Tất cả',
    pinnedTeamsLabel: 'Đội thi',
    pinnedEventsLabel: 'Giải đấu',
    prev: 'Trước',
    next: 'Sau'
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

function getDateChipParts(start, lang) {
  if (!start) return { day: '—', month: '' };
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) return { day: '—', month: '' };
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const day = String(date.getDate());
  const month = new Intl.DateTimeFormat(locale, { month: 'short' })
    .format(date)
    .replace('.', '')
    .toUpperCase();
  return { day, month };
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

function formatLocationShort(event) {
  const loc = event?.location || {};
  return [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
}

function matchesTextQuery(event, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const loc = event?.location || {};
  const haystack = [
    event?.name,
    event?.sku,
    loc.city,
    loc.region,
    loc.country,
    loc.venue
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

function getFriendlyErrorMessage(err, t) {
  if (err?.isRateLimited?.() || err?.status === 429) {
    return t.rateLimitError;
  }
  return err?.message || t.genericError;
}

function EventRowSkeleton() {
  return (
    <div className="px-4 py-3.5 flex items-center gap-3.5 animate-pulse" aria-hidden="true">
      <div className="w-12 h-12 rounded-xl bg-warm-subtle shrink-0" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="h-4 w-3/4 rounded bg-warm-subtle" />
        <div className="h-3.5 w-1/2 rounded bg-warm-subtle" />
      </div>
      <div className="h-6 w-16 rounded-full bg-warm-subtle shrink-0" />
    </div>
  );
}

export default function EventList({
  onSelectEvent,
  onSelectTeamProfile,
  onOpenWorldSkills,
  lang = 'en'
}) {
  const t = COPY[lang] || COPY.en;

  const [activeWindow, setActiveWindow] = useState('live');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fallbackNote, setFallbackNote] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [searchMode, setSearchMode] = useState(null);
  const [searchResults, setSearchResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);

  const [selectedCountries, setSelectedCountries] = useState([]);
  const [hideCanceled, setHideCanceled] = useState(true);
  const [page, setPage] = useState(1);

  const [favoriteIds, setFavoriteIds] = useState(() => getFavorites().events || []);
  const [favoriteTeams, setFavoriteTeams] = useState(() => getFavorites().teams || []);
  const [copiedSku, setCopiedSku] = useState('');

  // Real live World Skills Leaders sidebar widget
  const [sidebarGrade, setSidebarGrade] = useState('ms');
  const [skillsLeaders, setSkillsLeaders] = useState([]);
  const [loadingSkillsLeaders, setLoadingSkillsLeaders] = useState(true);

  const knownEventsRef = useRef(new Map());
  const requestIdRef = useRef(0);
  const initialFallbackDoneRef = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;

  const cacheKnownEvents = useCallback((list) => {
    if (!Array.isArray(list)) return;
    for (const ev of list) {
      if (!ev) continue;
      if (ev.id != null) knownEventsRef.current.set(String(ev.id), ev);
      if (ev.sku) knownEventsRef.current.set(String(ev.sku).toUpperCase(), ev);
    }
  }, []);

  useEffect(() => {
    return subscribeToStorage((detail) => {
      if (!detail?.key || detail.key === 'vexiq_live_favorites') {
        const favs = getFavorites();
        setFavoriteIds(favs.events || []);
        setFavoriteTeams(favs.teams || []);
      }
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingSkillsLeaders(true);
    getWorldSkills(sidebarGrade, DEFAULT_SEASON_ID)
      .then((res) => {
        if (cancelled) return;
        setSkillsLeaders(Array.isArray(res?.data) ? res.data.slice(0, 5) : []);
        setLoadingSkillsLeaders(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSkillsLeaders([]);
        setLoadingSkillsLeaders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sidebarGrade]);

  const loadFavoritesEvents = useCallback(async ({ forceRefresh = false } = {}) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setFallbackNote('');

    try {
      const favIds = (getFavorites().events || []).slice(0, MAX_FAVORITE_LOOKUPS);
      setFavoriteIds(getFavorites().events || []);

      if (favIds.length === 0) {
        if (reqId === requestIdRef.current) {
          setEvents([]);
          setLoading(false);
        }
        return;
      }

      const resolved = [];
      const toFetch = [];

      for (const idOrSku of favIds) {
        const key = String(idOrSku).trim();
        const cached =
          knownEventsRef.current.get(key) ||
          knownEventsRef.current.get(key.toUpperCase());
        if (cached && !forceRefresh) {
          resolved.push(cached);
        } else {
          toFetch.push(key);
        }
      }

      if (toFetch.length > 0) {
        const settled = await Promise.allSettled(
          toFetch.map((id) => resolveEventByIdOrSku(id, { forceRefresh }))
        );
        for (const item of settled) {
          if (item.status === 'fulfilled' && item.value) {
            resolved.push(item.value);
          }
        }
      }

      const seen = new Set();
      const deduped = [];
      for (const ev of resolved) {
        const uid = String(ev.id ?? ev.sku);
        if (!seen.has(uid)) {
          seen.add(uid);
          deduped.push(ev);
        }
      }

      cacheKnownEvents(deduped);
      if (reqId === requestIdRef.current) {
        setEvents(deduped);
        setLoading(false);
      }
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setError(getFriendlyErrorMessage(err, tRef.current));
        setEvents([]);
        setLoading(false);
      }
    }
  }, [cacheKnownEvents]);

  const loadWindow = useCallback(async (windowKey, { forceRefresh = false, allowFallback = false } = {}) => {
    if (windowKey === 'favorites') {
      await loadFavoritesEvents({ forceRefresh });
      return;
    }

    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setFallbackNote('');

    try {
      const res = await getEventsByWindow(windowKey, { forceRefresh });
      const list = Array.isArray(res?.data) ? res.data : [];
      cacheKnownEvents(list);

      if (allowFallback && windowKey === 'live' && list.length === 0) {
        const weekRes = await getEventsByWindow('this_week', { forceRefresh });
        const weekList = Array.isArray(weekRes?.data) ? weekRes.data : [];
        cacheKnownEvents(weekList);

        if (weekList.length > 0) {
          if (reqId === requestIdRef.current) {
            setActiveWindow('this_week');
            setEvents(weekList);
            setFallbackNote(tRef.current.fallbackWeek);
            setLoading(false);
          }
          return;
        }

        const upcomingRes = await getEventsByWindow('upcoming', { forceRefresh });
        const upcomingList = Array.isArray(upcomingRes?.data) ? upcomingRes.data : [];
        cacheKnownEvents(upcomingList);

        if (reqId === requestIdRef.current) {
          setActiveWindow('upcoming');
          setEvents(upcomingList);
          setFallbackNote(tRef.current.fallbackUpcoming);
          setLoading(false);
        }
        return;
      }

      if (reqId === requestIdRef.current) {
        setEvents(list);
        setLoading(false);
      }
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setError(getFriendlyErrorMessage(err, tRef.current));
        setEvents([]);
        setLoading(false);
      }
    }
  }, [cacheKnownEvents, loadFavoritesEvents]);

  useEffect(() => {
    if (initialFallbackDoneRef.current) return;
    initialFallbackDoneRef.current = true;
    loadWindow('live', { allowFallback: true });
  }, [loadWindow]);

  const handleWindowChange = (windowKey) => {
    setActiveWindow(windowKey);
    setSearchMode(null);
    setSearchResults(null);
    setSelectedCountries([]);
    setFallbackNote('');
    setPage(1);
    loadWindow(windowKey, { allowFallback: false });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSearchMode(null);
    setSearchResults(null);
    setError(null);
    setPage(1);
  };

  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    const query = searchInput.trim();
    if (!query) {
      handleClearSearch();
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsSearching(true);
    setError(null);
    setFallbackNote('');
    setSelectedCountries([]);
    setPage(1);

    try {
      if (SKU_PATTERN.test(query)) {
        const cleanSku = query.toUpperCase();
        const res = await getEventsBySku(cleanSku);
        const list = Array.isArray(res?.data) ? res.data : [];
        cacheKnownEvents(list);
        if (reqId === requestIdRef.current) {
          setSearchMode({ type: 'sku', query: cleanSku });
          setSearchResults(list);
          setIsSearching(false);
        }
        return;
      }

      if (TEAM_NUMBER_PATTERN.test(query)) {
        const cleanTeam = query.toUpperCase();
        const team = await getTeam(cleanTeam);
        if (!team?.id) {
          if (reqId === requestIdRef.current) {
            setSearchMode({ type: 'team', query: cleanTeam, teamName: '' });
            setSearchResults([]);
            setIsSearching(false);
          }
          return;
        }
        const res = await getTeamEvents(team.id);
        const list = Array.isArray(res?.data) ? res.data : [];
        cacheKnownEvents(list);
        if (reqId === requestIdRef.current) {
          setSearchMode({
            type: 'team',
            query: cleanTeam,
            teamName: team.team_name || team.number || cleanTeam
          });
          setSearchResults(list);
          setIsSearching(false);
        }
        return;
      }

      const res = await getSeasonEventIndex();
      const allSeasonEvents = Array.isArray(res?.data) ? res.data : [];
      cacheKnownEvents(allSeasonEvents);
      const matched = allSeasonEvents.filter((ev) => matchesTextQuery(ev, query));
      if (reqId === requestIdRef.current) {
        setSearchMode({ type: 'global', query });
        setSearchResults(matched);
        setIsSearching(false);
      }
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setError(getFriendlyErrorMessage(err, t));
        setSearchResults([]);
        setIsSearching(false);
      }
    }
  };

  const handleRefresh = () => {
    if (searchMode) {
      handleSearchSubmit({ preventDefault: () => {} });
      return;
    }
    loadWindow(activeWindow, { forceRefresh: true, allowFallback: false });
  };

  const handleToggleFavorite = (e, event) => {
    e.stopPropagation();
    const id = event?.id ?? event?.sku;
    if (!id) return;
    toggleFavorite('events', id);
    const updated = getFavorites().events || [];
    setFavoriteIds(updated);
    if (activeWindow === 'favorites' && !searchMode) {
      setEvents((prev) =>
        prev.filter((ev) => {
          const idStr = String(ev.id ?? '');
          const skuStr = String(ev.sku ?? '');
          return updated.includes(idStr) || (skuStr && updated.includes(skuStr));
        })
      );
    }
  };

  const handleCopySku = async (e, sku) => {
    e.stopPropagation();
    if (!sku) return;
    try {
      await navigator.clipboard?.writeText(sku);
      setCopiedSku(sku);
      setTimeout(() => {
        setCopiedSku((prev) => (prev === sku ? '' : prev));
      }, 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const isEventFavorited = useCallback(
    (event) => {
      if (!event) return false;
      const idStr = event.id != null ? String(event.id) : '';
      const skuStr = event.sku ? String(event.sku) : '';
      return Boolean(
        (idStr && favoriteIds.includes(idStr)) ||
          (skuStr && favoriteIds.includes(skuStr))
      );
    },
    [favoriteIds]
  );

  const sourceEvents = useMemo(
    () => (searchMode ? (searchResults || []) : events),
    [searchMode, searchResults, events]
  );

  // Respect Hide canceled before computing country counts
  const uncanceledPool = useMemo(() => {
    if (!hideCanceled) return sourceEvents;
    return sourceEvents.filter((ev) => !isEventCancelled(ev));
  }, [sourceEvents, hideCanceled]);

  // Strictly alphabetical countries with real counts (zero region bias)
  const countryEntries = useMemo(() => {
    const counts = new Map();
    for (const ev of uncanceledPool) {
      const c = ev?.location?.country;
      if (c && String(c).trim()) {
        const clean = String(c).trim();
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [uncanceledPool]);

  const displayedEvents = useMemo(() => {
    const activeQuery = searchMode ? '' : searchInput.trim();
    const countrySet = selectedCountries.length > 0 ? new Set(selectedCountries) : null;
    return uncanceledPool.filter((ev) => {
      if (countrySet && !countrySet.has(String(ev?.location?.country || '').trim())) {
        return false;
      }
      if (activeQuery && !matchesTextQuery(ev, activeQuery)) {
        return false;
      }
      return true;
    });
  }, [uncanceledPool, selectedCountries, searchInput, searchMode]);

  // Reset page when filtered list shrinks
  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(displayedEvents.length / PAGE_SIZE));
    if (page > maxPage) setPage(1);
  }, [displayedEvents.length, page]);

  const totalPages = Math.max(1, Math.ceil(displayedEvents.length / PAGE_SIZE));
  const pageStart = (page - 1) * PAGE_SIZE;
  const paginatedEvents = useMemo(
    () => displayedEvents.slice(pageStart, pageStart + PAGE_SIZE),
    [displayedEvents, pageStart]
  );

  const liveCountInView = useMemo(
    () => displayedEvents.filter((ev) => getEventStatus(ev) === 'live').length,
    [displayedEvents]
  );

  const countriesCountInView = useMemo(() => {
    const set = new Set();
    for (const ev of displayedEvents) {
      const c = ev?.location?.country;
      if (c && String(c).trim()) set.add(String(c).trim());
    }
    return set.size;
  }, [displayedEvents]);

  const pinnedEvents = useMemo(() => {
    const resolved = [];
    for (const id of favoriteIds) {
      const ev =
        knownEventsRef.current.get(String(id)) ||
        knownEventsRef.current.get(String(id).toUpperCase());
      if (ev) resolved.push(ev);
      if (resolved.length >= 5) break;
    }
    return resolved;
  }, [favoriteIds, events, searchResults]);

  const windowOptions = [
    { id: 'live', label: t.liveNow },
    { id: 'this_week', label: t.thisWeek },
    { id: 'upcoming', label: t.upcoming },
    { id: 'recent', label: t.recent },
    { id: 'favorites', label: t.favorites, count: favoriteIds.length }
  ];

  const isBusy = loading || isSearching;

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-warm-ink">
            {t.title}
          </h1>
          <p className="mt-1 text-sm text-warm-muted">{t.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isBusy}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.refresh}</span>
        </button>
      </div>

      {/* Unified Filter & Search Card */}
      <div className="rounded-2xl border border-warm-border bg-warm-surface p-3.5 sm:p-4 space-y-3">
        {/* Row 1: Temporal Pills + Hide Canceled */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="group"
            aria-label="Event timeframe"
            className="flex items-center gap-1 bg-warm-subtle/80 p-1 rounded-xl border border-warm-border overflow-x-auto max-w-full"
          >
            {windowOptions.map((opt) => {
              const isActive = !searchMode && activeWindow === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleWindowChange(opt.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                      : 'text-warm-muted hover:text-warm-ink border border-transparent'
                  }`}
                >
                  {opt.id === 'live' && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-status-live' : 'bg-warm-muted/50'}`}
                      aria-hidden="true"
                    />
                  )}
                  {opt.id === 'favorites' && (
                    <Star
                      className={`w-3.5 h-3.5 ${isActive ? 'fill-terra text-terra-text' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{opt.label}</span>
                  {opt.id === 'favorites' && opt.count > 0 && (
                    <span className="font-mono text-[11px] tabular-nums opacity-75">
                      {opt.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-warm-muted hover:text-warm-ink cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideCanceled}
              onChange={(e) => {
                setHideCanceled(e.target.checked);
                setPage(1);
              }}
              className="w-3.5 h-3.5 rounded border-warm-border accent-terra cursor-pointer"
            />
            <span>{t.hideCanceled}</span>
          </label>
        </div>

        {/* Row 2: Search + Alphabetical Country Select */}
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
                if (searchMode && e.target.value.trim() === '') {
                  setSearchMode(null);
                  setSearchResults(null);
                }
              }}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full h-10 pl-9 pr-9 rounded-xl border border-warm-border bg-warm-bg text-sm text-warm-ink placeholder:text-warm-muted focus:outline-none focus:border-terra transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={t.clearSearch}
                className="w-7 h-7 rounded-md text-warm-muted hover:text-warm-ink hover:bg-warm-subtle flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <CountryPicker
              countries={countryEntries}
              selected={selectedCountries}
              onChange={(next) => {
                setSelectedCountries(next);
                setPage(1);
              }}
              totalCount={uncanceledPool.length}
              lang={lang}
              className="flex-1 sm:flex-none sm:w-52"
            />

            <button
              type="submit"
              disabled={isBusy}
              className="h-10 px-4 rounded-xl bg-terra hover:bg-terra-hover text-white text-sm font-medium transition-colors disabled:opacity-50 shrink-0"
            >
              {t.searchBtn}
            </button>
          </div>
        </form>
      </div>

      {/* Fallback Notice or Active Search Chip */}
      {(fallbackNote || searchMode) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {fallbackNote && !searchMode && (
            <p className="text-warm-muted bg-warm-subtle/80 border border-warm-border rounded-lg px-3 py-1.5">
              {fallbackNote}
            </p>
          )}

          {searchMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-terra-soft border border-terra-border text-terra-text px-3 py-1 font-medium">
              {searchMode.type === 'team' && (
                <>
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.teamChip(searchMode.query)}</span>
                </>
              )}
              {searchMode.type === 'sku' && <span>{t.skuChip(searchMode.query)}</span>}
              {searchMode.type === 'global' && <span>{t.globalChip(searchMode.query)}</span>}
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={t.clearSearch}
                className="ml-0.5 hover:opacity-75"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
      )}

      {/* Main 2-Column Directory Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_272px] gap-5 items-start">
        {/* Left: Single-Column Scannable Event List Card */}
        <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
          <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {t.eventList}
              </h2>
              {!isBusy && !error && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-warm-surface border border-warm-border text-warm-ink">
                  {displayedEvents.length}
                </span>
              )}
            </div>

            {!isBusy && !error && displayedEvents.length > PAGE_SIZE && (
              <div className="flex items-center gap-1.5 text-xs text-warm-muted font-mono tabular-nums">
                <span>
                  {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, displayedEvents.length)} / {displayedEvents.length}
                </span>
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label={t.prev}
                  className="w-7 h-7 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle flex items-center justify-center disabled:opacity-40 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label={t.next}
                  className="w-7 h-7 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle flex items-center justify-center disabled:opacity-40 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </header>

          {/* Error State */}
          {error && (
            <div
              role="alert"
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-sm text-status-danger">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-warm-border bg-warm-subtle hover:bg-warm-bg text-xs font-medium text-warm-ink transition-colors"
              >
                {t.retry}
              </button>
            </div>
          )}

          {/* Loading Skeletons */}
          {isBusy && (
            <div className="divide-y divide-warm-border" aria-busy="true">
              {Array.from({ length: 6 }).map((_, idx) => (
                <EventRowSkeleton key={idx} />
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isBusy && !error && displayedEvents.length === 0 && (
            <div className="px-6 py-12 text-center space-y-2.5">
              <p className="text-sm font-medium text-warm-ink">
                {searchMode?.type === 'team'
                  ? t.noTeamEvents(searchMode.query)
                  : searchMode?.type === 'sku'
                  ? t.noSkuEvents(searchMode.query)
                  : activeWindow === 'favorites' && !searchMode
                  ? t.noFavorites
                  : searchInput.trim() || selectedCountries.length > 0
                  ? t.noMatchesFilter
                  : t.noEventsWindow}
              </p>
              {(searchMode || searchInput.trim() || selectedCountries.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCountries([]);
                    handleClearSearch();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-warm-border bg-warm-subtle hover:bg-warm-bg text-xs font-medium text-warm-ink transition-colors"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.clearSearch}</span>
                </button>
              )}
            </div>
          )}

          {/* Single-Column Event Rows */}
          {!isBusy && !error && paginatedEvents.length > 0 && (
            <div className="divide-y divide-warm-border/80">
              {paginatedEvents.map((event) => {
                const status = getEventStatus(event);
                const fav = isEventFavorited(event);
                const locText = formatLocationShort(event);
                const chip = getDateChipParts(event.start, lang);
                const tierLabel = getEventTierLabel(event);
                const divCount = Array.isArray(event.divisions) ? event.divisions.length : 0;

                return (
                  <div
                    key={event.id ?? event.sku}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectEvent?.(event)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectEvent?.(event);
                      }
                    }}
                    className="group px-3.5 sm:px-4 py-3 flex items-center gap-3 sm:gap-3.5 hover:bg-warm-subtle/50 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-warm-subtle/70"
                  >
                    {/* Date Chip */}
                    <div
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border flex flex-col items-center justify-center shrink-0 leading-none ${
                        status === 'live'
                          ? 'bg-status-live/10 border-status-live/30 text-status-live'
                          : 'bg-warm-subtle/70 border-warm-border text-warm-ink'
                      }`}
                    >
                      <span className="font-mono tabular-nums text-base font-bold">
                        {chip.day}
                      </span>
                      <span className="mt-0.5 text-[10px] font-semibold tracking-wide opacity-80">
                        {chip.month}
                      </span>
                    </div>

                    {/* Event Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="text-sm sm:text-[15px] font-semibold text-warm-ink group-hover:text-terra-text transition-colors truncate">
                          {event.name}
                        </h3>
                        {divCount > 1 && (
                          <span className="hidden md:inline-flex shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                            {divCount} {t.divisions}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 text-xs text-warm-muted min-w-0">
                        {locText && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                            <span className="truncate">{locText}</span>
                          </span>
                        )}
                        {event.sku && (
                          <>
                            {locText && (
                              <span className="hidden sm:inline opacity-50" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleCopySku(e, event.sku)}
                              title={copiedSku === event.sku ? t.copied : t.copySku}
                              className="hidden sm:inline-flex items-center gap-1 shrink-0 font-mono text-[11px] text-warm-muted hover:text-terra-text transition-colors"
                            >
                              <span>{event.sku}</span>
                              {copiedSku === event.sku ? (
                                <Check className="w-3 h-3 text-status-live" aria-hidden="true" />
                              ) : (
                                <Copy className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 transition-opacity" aria-hidden="true" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Right: Status / Tier Pill + Star */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {status === 'live' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-status-live/12 text-status-live border border-status-live/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-status-live animate-pulse" aria-hidden="true" />
                          <span>{t.live}</span>
                        </span>
                      ) : tierLabel ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-terra-soft text-terra-text border border-terra-border">
                          {tierLabel}
                        </span>
                      ) : (
                        <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                          {status === 'completed' ? t.completed : t.upcomingBadge}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => handleToggleFavorite(e, event)}
                        aria-label={fav ? t.favoriteRemove : t.favoriteAdd}
                        aria-pressed={fav}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                          fav
                            ? 'text-terra-text bg-terra-soft'
                            : 'text-warm-muted/70 hover:text-warm-ink hover:bg-warm-subtle'
                        }`}
                      >
                        <Star
                          className={`w-4 h-4 ${fav ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Utility Sidebar (100% real data, zero spoofed stats) */}
        <aside className="space-y-4">
          {/* Unified 3-Stat Summary Strip */}
          <div className="rounded-2xl border border-warm-border bg-warm-surface grid grid-cols-3 divide-x divide-warm-border overflow-hidden">
            <div className="px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                {t.statShowing}
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-warm-ink">
                {displayedEvents.length}
              </div>
            </div>
            <div className="px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                {t.statLive}
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-status-live">
                {liveCountInView}
              </div>
            </div>
            <div className="px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                {t.statCountries}
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-warm-ink">
                {countriesCountInView}
              </div>
            </div>
          </div>

          {/* Real World Skills Leaders Widget (live from events.vex.com) */}
          <div className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
                  {t.skillsLeadersTitle}
                </h2>
                <div className="inline-flex rounded-md bg-warm-surface border border-warm-border p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setSidebarGrade('ms')}
                    className={`px-1.5 py-0.5 rounded ${
                      sidebarGrade === 'ms' ? 'bg-terra text-white' : 'text-warm-muted hover:text-warm-ink'
                    }`}
                  >
                    MS
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarGrade('es')}
                    className={`px-1.5 py-0.5 rounded ${
                      sidebarGrade === 'es' ? 'bg-terra text-white' : 'text-warm-muted hover:text-warm-ink'
                    }`}
                  >
                    ES
                  </button>
                </div>
              </div>

              {onOpenWorldSkills && (
                <button
                  type="button"
                  onClick={() => onOpenWorldSkills(sidebarGrade)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-terra-text hover:underline shrink-0"
                >
                  <span>{t.allSkills}</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {loadingSkillsLeaders ? (
              <div className="p-3.5 space-y-2.5 animate-pulse">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-8 rounded-lg bg-warm-subtle" />
                ))}
              </div>
            ) : skillsLeaders.length === 0 ? (
              <p className="px-4 py-4 text-xs text-warm-muted">—</p>
            ) : (
              <div className="divide-y divide-warm-border/70">
                {skillsLeaders.map((row) => {
                  const maxVal = skillsLeaders[0]?.total || 1;
                  const drvPct = (row.driver / maxVal) * 100;
                  const prgPct = (row.programming / maxVal) * 100;
                  const isTop3 = row.rank >= 1 && row.rank <= 3;

                  return (
                    <button
                      key={`${sidebarGrade}_${row.teamNumber}`}
                      type="button"
                      onClick={() => onSelectTeamProfile?.(row.teamNumber)}
                      className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:bg-warm-subtle/50 transition-colors"
                    >
                      <span
                        className={`w-6 h-6 rounded-md font-mono tabular-nums text-[11px] font-semibold inline-flex items-center justify-center shrink-0 ${
                          isTop3
                            ? 'bg-terra text-white'
                            : 'bg-warm-subtle text-warm-muted border border-warm-border'
                        }`}
                      >
                        {row.rank}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono tabular-nums text-xs font-semibold text-warm-ink truncate">
                            {row.teamNumber}
                          </span>
                          <span className="font-mono tabular-nums text-xs font-bold text-warm-ink shrink-0">
                            {row.total}
                          </span>
                        </div>
                        <div className="text-[11px] text-warm-muted truncate">
                          {[row.teamName !== row.teamNumber ? row.teamName : '', row.country]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <div className="mt-1 h-1.5 w-full rounded-full bg-warm-subtle overflow-hidden flex gap-px">
                          {drvPct > 0 && (
                            <span style={{ width: `${drvPct}%` }} className="h-full bg-status-partner rounded-l-full" />
                          )}
                          {prgPct > 0 && (
                            <span style={{ width: `${prgPct}%` }} className="h-full bg-terra rounded-r-full" />
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unified Favorites Card (Teams + Events) */}
          <div className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
            <div className="px-4 py-2.5 border-b border-warm-border bg-warm-subtle/40 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
                {t.pinnedTitle}
              </h2>
              {favoriteIds.length > 0 && activeWindow !== 'favorites' && (
                <button
                  type="button"
                  onClick={() => handleWindowChange('favorites')}
                  className="text-[11px] font-medium text-terra-text hover:underline"
                >
                  {t.viewFavorites} ({favoriteIds.length})
                </button>
              )}
            </div>

            {favoriteTeams.length === 0 && pinnedEvents.length === 0 && favoriteIds.length === 0 ? (
              <p className="px-4 py-4 text-xs text-warm-muted leading-relaxed">
                {t.pinnedEmpty}
              </p>
            ) : (
              <div className="divide-y divide-warm-border/70">
                {favoriteTeams.slice(0, 6).map((teamNum) => (
                  <div
                    key={`fav_team_${teamNum}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-warm-subtle/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTeamProfile?.(teamNum)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2"
                    >
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-terra-soft text-terra-text border border-terra-border shrink-0">
                        IQ
                      </span>
                      <span className="font-mono tabular-nums text-xs font-semibold text-warm-ink truncate">
                        {teamNum}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        toggleFavorite('teams', teamNum);
                        setFavoriteTeams(getFavorites().teams || []);
                      }}
                      aria-label={`Remove ${teamNum}`}
                      className="p-1 rounded text-warm-muted hover:text-warm-ink"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}

                {pinnedEvents.map((ev) => (
                  <button
                    key={ev.id ?? ev.sku}
                    type="button"
                    onClick={() => onSelectEvent?.(ev)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-warm-subtle/50 transition-colors"
                  >
                    <div className="text-xs font-semibold text-warm-ink truncate">
                      {ev.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-warm-muted truncate">
                      {formatLocationShort(ev) || ev.sku}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
