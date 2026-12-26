import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search,
  RefreshCw,
  Star,
  MapPin,
  Calendar,
  Copy,
  Check,
  AlertCircle,
  Globe,
  X,
  Users,
  Layers,
  ChevronDown
} from 'lucide-react';
import {
  getEventsByWindow,
  getEventsBySku,
  getSeasonEventIndex,
  getTeam,
  getTeamEvents,
  resolveEventByIdOrSku
} from '../../utils/eventsApi';
import {
  getFavorites,
  toggleFavorite,
  subscribeToStorage
} from '../../utils/eventsStorage';

const SKU_PATTERN = /^(RE|VE|IQ)-/i;
const TEAM_NUMBER_PATTERN = /^\d{1,6}[A-Za-z]?$/;
const MAX_FAVORITE_LOOKUPS = 15;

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
    searchPlaceholder: 'Filter name, city, SKU, or Team #...',
    searchBtn: 'Search',
    allCountries: 'All Countries',
    live: 'Live',
    completed: 'Completed',
    upcomingBadge: 'Upcoming',
    division: 'Division',
    divisions: 'Divisions',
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
    countLabel: (n) => `${n} event${n === 1 ? '' : 's'}`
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
    searchPlaceholder: 'Tìm tên, thành phố, SKU, hoặc mã đội...',
    searchBtn: 'Tìm',
    allCountries: 'Tất cả quốc gia',
    live: 'Trực tiếp',
    completed: 'Đã kết thúc',
    upcomingBadge: 'Sắp tới',
    division: 'Bảng đấu',
    divisions: 'Bảng đấu',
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
    countLabel: (n) => `${n} giải đấu`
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
  const sameYear = startDate.getFullYear() === endDate.getFullYear();
  if (sameYear) {
    const shortFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
    return `${shortFmt.format(startDate)} – ${fmt.format(endDate)}`;
  }
  return `${startStr} – ${fmt.format(endDate)}`;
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

function EventCardSkeleton() {
  return (
    <div
      className="rounded-xl border border-warm-border bg-warm-surface p-4 flex flex-col gap-3 animate-pulse"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between">
        <div className="h-5 w-16 rounded-full bg-warm-subtle" />
        <div className="h-7 w-7 rounded-lg bg-warm-subtle" />
      </div>
      <div className="space-y-2">
        <div className="h-5 w-11/12 rounded bg-warm-subtle" />
        <div className="h-5 w-2/3 rounded bg-warm-subtle" />
      </div>
      <div className="space-y-1.5 mt-1">
        <div className="h-3.5 w-3/4 rounded bg-warm-subtle" />
        <div className="h-3.5 w-1/2 rounded bg-warm-subtle" />
      </div>
      <div className="flex items-center justify-between pt-2 mt-auto border-t border-warm-border">
        <div className="h-5 w-28 rounded bg-warm-subtle" />
        <div className="h-4 w-16 rounded bg-warm-subtle" />
      </div>
    </div>
  );
}

export default function EventList({ onSelectEvent, lang = 'en' }) {
  const t = COPY[lang] || COPY.en;

  const [activeWindow, setActiveWindow] = useState('live');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fallbackNote, setFallbackNote] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [searchMode, setSearchMode] = useState(null); // null | { type: 'sku'|'team'|'global', query, teamName? }
  const [searchResults, setSearchResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);

  const [selectedCountry, setSelectedCountry] = useState('');
  const [favoriteIds, setFavoriteIds] = useState(() => getFavorites().events || []);
  const [copiedSku, setCopiedSku] = useState('');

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
        setFavoriteIds(getFavorites().events || []);
      }
    });
  }, []);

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

      // Deduplicate by event id or sku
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

  // Initial load with smart Live -> This Week -> Upcoming fallback
  useEffect(() => {
    if (initialFallbackDoneRef.current) return;
    initialFallbackDoneRef.current = true;
    loadWindow('live', { allowFallback: true });
  }, [loadWindow]);

  const handleWindowChange = (windowKey) => {
    setActiveWindow(windowKey);
    setSearchMode(null);
    setSearchResults(null);
    setSelectedCountry('');
    setFallbackNote('');
    loadWindow(windowKey, { allowFallback: false });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSearchMode(null);
    setSearchResults(null);
    setError(null);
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
    setSelectedCountry('');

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

      // Free-text global search across Season 203 index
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
      const fakeEvent = { preventDefault: () => {} };
      handleSearchSubmit(fakeEvent);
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
      // Ignore clipboard failures in restricted environments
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

  // Source list before country/text filtering
  const sourceEvents = useMemo(
    () => (searchMode ? (searchResults || []) : events),
    [searchMode, searchResults, events]
  );

  // Purely alphabetical country dropdown (zero hardcoded default or pin-to-top)
  const countries = useMemo(() => {
    const set = new Set();
    for (const ev of sourceEvents) {
      const c = ev?.location?.country;
      if (c && String(c).trim()) {
        set.add(String(c).trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sourceEvents]);

  // Instant client-side filtering (0 extra API calls while typing)
  const displayedEvents = useMemo(() => {
    const activeQuery = searchMode ? '' : searchInput.trim();
    return sourceEvents.filter((ev) => {
      if (selectedCountry && String(ev?.location?.country || '').trim() !== selectedCountry) {
        return false;
      }
      if (activeQuery && !matchesTextQuery(ev, activeQuery)) {
        return false;
      }
      return true;
    });
  }, [sourceEvents, selectedCountry, searchInput, searchMode]);

  const windowOptions = [
    { id: 'live', label: t.liveNow },
    { id: 'this_week', label: t.thisWeek },
    { id: 'upcoming', label: t.upcoming },
    { id: 'recent', label: t.recent },
    { id: 'favorites', label: t.favorites, count: favoriteIds.length }
  ];

  const isBusy = loading || isSearching;

  return (
    <div className="space-y-6">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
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
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-sm font-medium text-warm-ink disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.refresh}</span>
        </button>
      </div>

      {/* Controls Card: Temporal Filter Pills + Search + Country */}
      <div className="rounded-xl border border-warm-border bg-warm-surface p-3.5 sm:p-4 space-y-3.5">
        {/* Temporal Window Pills */}
        <div
          role="group"
          aria-label="Event timeframe"
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {windowOptions.map((opt) => {
            const isActive = !searchMode && activeWindow === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleWindowChange(opt.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
                  isActive
                    ? 'bg-terra-soft text-terra-text border-terra-border'
                    : 'bg-warm-subtle/60 text-warm-muted hover:text-warm-ink hover:bg-warm-subtle border-transparent'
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
                    className={`w-3.5 h-3.5 ${isActive ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                )}
                <span>{opt.label}</span>
                {opt.id === 'favorites' && opt.count > 0 && (
                  <span className="font-mono text-xs tabular-nums opacity-80">
                    {opt.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Unified Search Form + Alphabetical Country Select */}
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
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
                if (searchMode && e.target.value.trim() === '') {
                  setSearchMode(null);
                  setSearchResults(null);
                }
              }}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full h-10 pl-9 pr-9 rounded-lg border border-warm-border bg-warm-bg text-sm text-warm-ink placeholder:text-warm-muted focus:outline-none focus:border-terra transition-colors"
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
            <div className="relative flex-1 sm:flex-none sm:w-48">
              <Globe
                className="w-4 h-4 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={selectedCountry}
                onChange={(e) => setSelectedCountry(e.target.value)}
                aria-label={t.allCountries}
                className="w-full h-10 pl-9 pr-8 rounded-lg border border-warm-border bg-warm-bg text-sm leading-normal text-warm-ink appearance-none focus:outline-none focus:border-terra transition-colors cursor-pointer"
              >
                <option value="">{t.allCountries}</option>
                {countries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-4 h-4 text-warm-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="h-10 px-4 rounded-lg bg-terra hover:bg-terra-hover text-white text-sm font-medium transition-colors disabled:opacity-50 shrink-0"
            >
              {t.searchBtn}
            </button>
          </div>
        </form>
      </div>

      {/* Fallback Notice or Active Search Mode Chip */}
      {(fallbackNote || searchMode) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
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
                {searchMode.type === 'sku' && (
                  <span>{t.skuChip(searchMode.query)}</span>
                )}
                {searchMode.type === 'global' && (
                  <span>{t.globalChip(searchMode.query)}</span>
                )}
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

          {!isBusy && !error && (
            <span className="text-warm-muted font-mono tabular-nums">
              {t.countLabel(displayedEvents.length)}
            </span>
          )}
        </div>
      )}

      {!fallbackNote && !searchMode && !isBusy && !error && displayedEvents.length > 0 && (
        <div className="flex justify-end text-xs text-warm-muted font-mono tabular-nums -mt-3">
          {t.countLabel(displayedEvents.length)}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-status-danger/40 bg-warm-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <EventCardSkeleton key={idx} />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isBusy && !error && displayedEvents.length === 0 && (
        <div className="rounded-xl border border-warm-border bg-warm-surface px-6 py-12 text-center space-y-2">
          <p className="text-sm font-medium text-warm-ink">
            {searchMode?.type === 'team'
              ? t.noTeamEvents(searchMode.query)
              : searchMode?.type === 'sku'
              ? t.noSkuEvents(searchMode.query)
              : activeWindow === 'favorites' && !searchMode
              ? t.noFavorites
              : searchInput.trim() || selectedCountry
              ? t.noMatchesFilter
              : t.noEventsWindow}
          </p>
          {(searchMode || searchInput.trim() || selectedCountry) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCountry('');
                handleClearSearch();
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-warm-border bg-warm-subtle hover:bg-warm-bg text-xs font-medium text-warm-ink transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.clearSearch}</span>
            </button>
          )}
        </div>
      )}

      {/* Event Card Grid */}
      {!isBusy && !error && displayedEvents.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedEvents.map((event) => {
            const status = getEventStatus(event);
            const fav = isEventFavorited(event);
            const locText = formatLocationShort(event);
            const dateText = formatDateRange(event.start, event.end, lang);
            const divisions = Array.isArray(event.divisions) ? event.divisions : [];
            const divLabel =
              divisions.length === 1
                ? divisions[0]?.name || `1 ${t.division}`
                : divisions.length > 1
                ? `${divisions.length} ${t.divisions}`
                : '';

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
                className="group rounded-xl border border-warm-border bg-warm-surface hover:border-terra-border p-4 flex flex-col gap-3 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terra"
              >
                {/* Status + Favorite Row */}
                <div className="flex items-center justify-between gap-2">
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
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-status-live"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {status === 'live'
                        ? t.live
                        : status === 'completed'
                        ? t.completed
                        : t.upcomingBadge}
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={(e) => handleToggleFavorite(e, event)}
                    aria-label={fav ? t.favoriteRemove : t.favoriteAdd}
                    aria-pressed={fav}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      fav
                        ? 'text-terra-text bg-terra-soft'
                        : 'text-warm-muted hover:text-warm-ink hover:bg-warm-subtle'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${fav ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* Title */}
                <h2 className="font-serif text-base sm:text-lg font-semibold leading-snug text-warm-ink group-hover:text-terra-text transition-colors line-clamp-2">
                  {event.name}
                </h2>

                {/* Date & Location */}
                <div className="space-y-1.5 text-xs text-warm-muted">
                  {dateText && (
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{dateText}</span>
                    </div>
                  )}
                  {locText && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{locText}</span>
                    </div>
                  )}
                </div>

                {/* Footer: SKU Chip + Divisions */}
                <div className="pt-2.5 mt-auto border-t border-warm-border flex items-center justify-between gap-2 text-xs">
                  {event.sku ? (
                    <button
                      type="button"
                      onClick={(e) => handleCopySku(e, event.sku)}
                      title={copiedSku === event.sku ? t.copied : t.copySku}
                      className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded bg-warm-subtle hover:bg-terra-soft text-warm-muted hover:text-terra-text border border-warm-border transition-colors"
                    >
                      <span>{event.sku}</span>
                      {copiedSku === event.sku ? (
                        <Check className="w-3 h-3 text-status-live" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3 opacity-70" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <span />
                  )}

                  {divLabel && (
                    <span className="inline-flex items-center gap-1 text-warm-muted truncate">
                      <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{divLabel}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
