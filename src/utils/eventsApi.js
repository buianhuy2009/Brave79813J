/**
 * src/utils/eventsApi.js - RobotEvents API v2 Client Service
 *
 * Strictly routes 100% of browser requests through the server-side
 * `/api/robotevents` proxy. Never reads, stores, or transmits any API key.
 *
 * Features:
 * - Date-windowed global event discovery (no region bias)
 * - In-memory TTL caching (5m lists/metadata, 30s live division data, 10m season index)
 * - Inflight request coalescing
 * - Retry with exponential backoff & Retry-After support on 429/5xx
 * - 12s per-request AbortController timeout
 * - Controlled sequential pagination (batches of 2 pages)
 */

import { normalizeWorldSkillsList } from './worldSkills.js';

export const ROBOTEVENTS_BASE_URL = '/api/robotevents';
export const WORLD_SKILLS_BASE_URL = '/api/world-skills';
export const DEFAULT_PROGRAM_ID = 41; // VIQRC
export const DEFAULT_SEASON_ID = 203;  // Level Up (2026-2027)

export const LIST_CACHE_TTL = 5 * 60 * 1000;
export const LIVE_CACHE_TTL = 30 * 1000;
const INDEX_CACHE_TTL = 10 * 60 * 1000;
export const WORLD_SKILLS_CACHE_TTL = 10 * 60 * 1000;

/**
 * Custom error class wrapping API and network failures
 */
export class ApiError extends Error {
  constructor(message, status = 0, data = null, endpoint = '') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.endpoint = endpoint;
  }

  isRateLimited() {
    return this.status === 429;
  }

  isNotFound() {
    return this.status === 404;
  }

  isTimeout() {
    return this.status === 408;
  }

  isNetworkError() {
    return this.status === 0;
  }
}

// In-memory cache: Map<cacheKey, { data, timestamp, ttl }>
export const apiCache = new Map();

// Inflight request coalescing: Map<cacheKey, Promise<any>>
export const inflightRequests = new Map();

/**
 * Clear the entire in-memory cache and inflight request map.
 */
export function clearCache() {
  apiCache.clear();
  inflightRequests.clear();
}

/**
 * Invalidate cached entries matching a substring pattern (or clear all if omitted).
 * @param {string} [pattern]
 */
export function invalidateCache(pattern) {
  if (!pattern) {
    clearCache();
    return;
  }
  for (const key of apiCache.keys()) {
    if (key.includes(pattern)) {
      apiCache.delete(key);
    }
  }
}

/**
 * Inspect cache & inflight request counts (useful for diagnostics/tests).
 */
export function getCacheStats() {
  return {
    cacheSize: apiCache.size,
    inflightCount: inflightRequests.size,
    keys: Array.from(apiCache.keys())
  };
}

/**
 * Parameters that RobotEvents API v2 expects in bracket array notation.
 */
const ARRAY_PARAMS = new Set(['program', 'season', 'level', 'sku', 'number', 'id']);

/**
 * Serialize query parameters with deterministic key sorting and bracket notation.
 * @param {Object} params
 * @returns {string}
 */
export function serializeParams(params) {
  if (!params || typeof params !== 'object') return '';
  const searchParams = new URLSearchParams();
  const sortedKeys = Object.keys(params).sort();

  for (const key of sortedKeys) {
    const value = params[key];
    if (value === undefined || value === null || value === '') continue;

    if (Array.isArray(value)) {
      const paramKey = key.endsWith('[]') ? key : `${key}[]`;
      for (const item of value) {
        if (item !== undefined && item !== null && item !== '') {
          searchParams.append(paramKey, String(item));
        }
      }
    } else if (ARRAY_PARAMS.has(key) && !key.endsWith('[]')) {
      searchParams.append(`${key}[]`, String(value));
    } else {
      searchParams.append(key, String(value));
    }
  }

  return searchParams.toString();
}

/**
 * Format a Date as YYYY-MM-DD in local calendar time.
 * @param {Date|string|number} date
 * @returns {string}
 */
export function formatIsoDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(baseDate, days) {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new ApiError('Request aborted by caller', 0, null, ''));
    }
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new ApiError('Request aborted by caller', 0, null, ''));
        },
        { once: true }
      );
    }
  });
}

function parseRetryAfterMs(headerVal) {
  if (!headerVal) return null;
  const asSeconds = Number(headerVal);
  if (Number.isFinite(asSeconds) && asSeconds > 0) {
    return Math.min(asSeconds * 1000, 15000);
  }
  const parsedDate = Date.parse(headerVal);
  if (Number.isFinite(parsedDate)) {
    const diff = parsedDate - Date.now();
    if (diff > 0) return Math.min(diff, 15000);
  }
  return null;
}

async function executeWithRetry(url, endpoint, {
  timeoutMs = 12000,
  retries = 2,
  retryDelay = 800,
  signal = null
} = {}) {
  let attempt = 0;

  while (attempt <= retries) {
    if (signal?.aborted) {
      throw new ApiError('Request aborted by caller', 0, null, endpoint);
    }

    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    if (signal) {
      signal.addEventListener('abort', onParentAbort, { once: true });
    }

    let timeoutTriggered = false;
    const timeoutId = setTimeout(() => {
      timeoutTriggered = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json'
        },
        signal: controller.signal
      });

      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onParentAbort);

      if (response.ok) {
        return await response.json();
      }

      const status = response.status;
      let errorData = null;
      try {
        errorData = await response.json();
      } catch {
        try {
          errorData = await response.text();
        } catch {
          errorData = null;
        }
      }

      const errorMessage = (errorData && typeof errorData === 'object' && (errorData.message || errorData.error))
        ? (errorData.message || errorData.error)
        : `HTTP ${status}: ${response.statusText || 'Error fetching RobotEvents data'}`;

      const isRetryable = status === 429 || (status >= 500 && status <= 504);
      if (!isRetryable || attempt === retries) {
        throw new ApiError(errorMessage, status, errorData, endpoint);
      }

      let delay = retryDelay * Math.pow(2, attempt) + Math.random() * 250;
      if (status === 429) {
        const retryHeader = response.headers?.get?.('retry-after');
        const headerDelay = parseRetryAfterMs(retryHeader);
        if (headerDelay !== null) {
          delay = headerDelay;
        }
      }

      attempt += 1;
      await sleep(delay, signal);
    } catch (err) {
      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onParentAbort);

      if (err instanceof ApiError) {
        throw err;
      }

      if (signal?.aborted) {
        throw new ApiError('Request aborted by caller', 0, null, endpoint);
      }

      if (attempt === retries) {
        if (timeoutTriggered) {
          throw new ApiError(`Request timeout of ${timeoutMs}ms exceeded for ${endpoint}`, 408, null, endpoint);
        }
        throw new ApiError(err.message || 'Network error fetching RobotEvents data', 0, null, endpoint);
      }

      const delay = retryDelay * Math.pow(2, attempt) + Math.random() * 250;
      attempt += 1;
      await sleep(delay, signal);
    }
  }
}

/**
 * Core fetch wrapper with in-memory TTL cache and inflight request coalescing.
 *
 * @param {string} endpoint - API path relative to `/api/robotevents`, e.g. '/events'
 * @param {Object} [params={}]
 * @param {Object|number} [options={}] - Options object or ttlMs number
 * @returns {Promise<any>}
 */
export async function fetchWithCache(endpoint, params = {}, options = {}) {
  let ttlMs = LIST_CACHE_TTL;
  let timeoutMs = 12000;
  let forceRefresh = false;
  let retries = 2;
  let retryDelay = 800;
  let signal = null;

  if (typeof options === 'number') {
    ttlMs = options;
  } else if (typeof options === 'object' && options !== null) {
    if (options.ttlMs !== undefined) ttlMs = options.ttlMs;
    if (options.timeoutMs !== undefined) timeoutMs = options.timeoutMs;
    if (options.forceRefresh !== undefined) forceRefresh = options.forceRefresh;
    if (options.retries !== undefined) retries = options.retries;
    if (options.retryDelay !== undefined) retryDelay = options.retryDelay;
    if (options.signal !== undefined) signal = options.signal;
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const queryString = serializeParams(params);
  const cacheKey = queryString ? `${cleanEndpoint}?${queryString}` : cleanEndpoint;

  if (!forceRefresh && ttlMs > 0) {
    const cached = apiCache.get(cacheKey);
    if (cached) {
      if (Date.now() - cached.timestamp < cached.ttl) {
        return cached.data;
      }
      apiCache.delete(cacheKey);
    }
  }

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const fullUrl = `${ROBOTEVENTS_BASE_URL}${cleanEndpoint}${queryString ? `?${queryString}` : ''}`;

  const requestPromise = (async () => {
    try {
      const data = await executeWithRetry(fullUrl, cleanEndpoint, {
        timeoutMs,
        retries,
        retryDelay,
        signal
      });

      if (ttlMs > 0) {
        apiCache.set(cacheKey, {
          data,
          timestamp: Date.now(),
          ttl: ttlMs
        });
      }

      return data;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Fetches paginated RobotEvents endpoints with `per_page: 250`,
 * requesting subsequent pages in sequential batches of 2 up to `maxPages`.
 *
 * @param {string} endpoint
 * @param {Object} [params={}]
 * @param {Object} [options={}]
 * @param {number} [maxPages=5]
 * @returns {Promise<{ data: Array<any>, meta: Object|null }>}
 */
export async function fetchAllPages(endpoint, params = {}, options = {}, maxPages = 5) {
  const perPage = params.per_page ?? 250;
  const firstPage = await fetchWithCache(endpoint, { ...params, per_page: perPage, page: 1 }, options);
  const merged = Array.isArray(firstPage?.data) ? [...firstPage.data] : [];
  const lastPage = Number(firstPage?.meta?.last_page || 1);
  const targetLast = Math.min(lastPage, maxPages);

  for (let page = 2; page <= targetLast; page += 2) {
    const batch = [];
    for (let p = page; p <= Math.min(page + 1, targetLast); p += 1) {
      batch.push(fetchWithCache(endpoint, { ...params, per_page: perPage, page: p }, options));
    }
    const results = await Promise.all(batch);
    for (const res of results) {
      if (Array.isArray(res?.data)) {
        merged.push(...res.data);
      }
    }
  }

  return {
    data: merged,
    meta: firstPage?.meta ?? null
  };
}

// =========================================================================
// Global Event Discovery Endpoints
// =========================================================================

/**
 * Fetch list of events (defaults to VIQRC Level Up Season 203).
 */
export async function getEvents({
  program = [DEFAULT_PROGRAM_ID],
  season = [DEFAULT_SEASON_ID],
  per_page = 100,
  page = 1,
  ...rest
} = {}, options = {}) {
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };

  return fetchWithCache(
    '/events',
    { program, season, per_page, page, ...rest },
    opts
  );
}

/**
 * Fetch events for a specific global date window.
 * @param {'live'|'this_week'|'upcoming'|'recent'} windowKey
 * @param {Object} [options={}]
 */
export async function getEventsByWindow(windowKey, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const fetchOpts = { ttlMs: LIST_CACHE_TTL, ...options };
  delete fetchOpts.now;

  if (windowKey === 'live') {
    const start = formatIsoDate(addDays(now, -3));
    const end = formatIsoDate(addDays(now, 1));
    const res = await getEvents({ start, end, per_page: 100 }, fetchOpts);
    const bufferMs = 12 * 60 * 60 * 1000;
    const nowMs = now.getTime();

    const filtered = (res?.data || []).filter((event) => {
      if (event?.ongoing) return true;
      if (!event?.start || !event?.end) return false;
      const startMs = Date.parse(event.start);
      const endMs = Date.parse(event.end);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;
      return nowMs >= startMs - bufferMs && nowMs <= endMs + bufferMs;
    });

    return {
      data: filtered,
      meta: res?.meta ?? null
    };
  }

  if (windowKey === 'this_week') {
    const day = now.getDay(); // 0=Sun, 1=Mon, ...
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = addDays(now, diffToMonday);
    const sunday = addDays(monday, 6);
    const res = await getEvents(
      { start: formatIsoDate(monday), end: formatIsoDate(sunday), per_page: 100 },
      fetchOpts
    );
    return { data: res?.data || [], meta: res?.meta ?? null };
  }

  if (windowKey === 'upcoming') {
    const start = formatIsoDate(now);
    const end = formatIsoDate(addDays(now, 60));
    const res = await getEvents({ start, end, per_page: 100 }, fetchOpts);
    return { data: res?.data || [], meta: res?.meta ?? null };
  }

  if (windowKey === 'recent') {
    const start = formatIsoDate(addDays(now, -30));
    const end = formatIsoDate(now);
    const res = await getEvents({ start, end, per_page: 100 }, fetchOpts);
    const sorted = [...(res?.data || [])].sort((a, b) => {
      const ta = Date.parse(a?.start || '') || 0;
      const tb = Date.parse(b?.start || '') || 0;
      return tb - ta;
    });
    return { data: sorted, meta: res?.meta ?? null };
  }

  throw new ApiError(`Unknown event window: ${windowKey}`, 400, null, '/events');
}

/**
 * Look up events by exact SKU.
 */
export async function getEventsBySku(sku, options = {}) {
  const cleanSku = String(sku || '').trim().toUpperCase();
  if (!cleanSku) throw new ApiError('SKU is required', 400, null, '/events');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  return getEvents({ sku: [cleanSku], per_page: 25 }, opts);
}

/**
 * Lazily fetches the full Season 203 event index for free-text global search.
 * Cached 10 minutes in client memory; capped at 8 pages (2 at a time).
 */
export async function getSeasonEventIndex(options = {}) {
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: INDEX_CACHE_TTL, ...options };

  return fetchAllPages(
    '/events',
    { program: [DEFAULT_PROGRAM_ID], season: [DEFAULT_SEASON_ID], per_page: 250 },
    opts,
    8
  );
}

/**
 * Resolves either a numeric event ID or a SKU string (e.g. "RE-VIQRC-26-5141")
 * without causing a 404 on `/events/<SKU>`.
 */
export async function resolveEventByIdOrSku(idOrSku, options = {}) {
  const raw = String(idOrSku ?? '').trim();
  if (!raw) throw new ApiError('Event ID or SKU is required', 400, null, '/events');

  if (/^\d+$/.test(raw)) {
    const res = await getEvent(raw, options);
    return res?.data || res || null;
  }

  const res = await getEventsBySku(raw, options);
  return res?.data?.[0] || null;
}

// =========================================================================
// Event Hub Endpoints
// =========================================================================

/**
 * Fetch metadata for a single numeric event ID.
 */
export async function getEvent(eventId, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  return fetchWithCache(`/events/${eventId}`, {}, opts);
}

/**
 * Fetch divisions for an event, sorted by `order`.
 */
export async function getEventDivisions(eventId, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  const event = await getEvent(eventId, options);
  const divisions = event?.divisions || event?.data?.divisions || [];
  return Array.isArray(divisions)
    ? [...divisions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : [];
}

/**
 * Fetch all matches for an event division (live 30s TTL, paginated).
 */
export async function getEventMatches(eventId, divisionId, params = {}, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  if (!divisionId) throw new ApiError('Division ID is required', 400, null, `/events/${eventId}/divisions`);
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIVE_CACHE_TTL, ...options };
  return fetchAllPages(`/events/${eventId}/divisions/${divisionId}/matches`, params, opts);
}

/**
 * Fetch all rankings for an event division (live 30s TTL, paginated).
 */
export async function getEventRankings(eventId, divisionId, params = {}, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  if (!divisionId) throw new ApiError('Division ID is required', 400, null, `/events/${eventId}/divisions`);
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIVE_CACHE_TTL, ...options };
  return fetchAllPages(`/events/${eventId}/divisions/${divisionId}/rankings`, params, opts);
}

/**
 * Fetch all skills records for an event (live 30s TTL, paginated).
 */
export async function getEventSkills(eventId, params = {}, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIVE_CACHE_TTL, ...options };
  return fetchAllPages(`/events/${eventId}/skills`, params, opts);
}

/**
 * Fetch awards for an event (live 30s TTL).
 */
export async function getEventAwards(eventId, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIVE_CACHE_TTL, ...options };
  return fetchWithCache(`/events/${eventId}/awards`, { per_page: 250 }, opts);
}

/**
 * Fetch all registered teams for an event (list 5m TTL, paginated).
 */
export async function getEventTeams(eventId, params = {}, options = {}) {
  if (!eventId) throw new ApiError('Event ID is required', 400, null, '/events');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  return fetchAllPages(`/events/${eventId}/teams`, params, opts);
}

// =========================================================================
// Team Endpoints
// =========================================================================

/**
 * Fetch team profile by team number (e.g. "79813J") or numeric internal ID.
 */
export async function getTeam(teamNumberOrId, options = {}) {
  if (!teamNumberOrId) throw new ApiError('Team identifier is required', 400, null, '/teams');

  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  const program = opts.program || DEFAULT_PROGRAM_ID;
  const identifier = String(teamNumberOrId).trim();

  if (/[a-zA-Z]/.test(identifier)) {
    const res = await fetchWithCache(
      '/teams',
      { number: [identifier.toUpperCase()], program: [program] },
      opts
    );
    return res?.data?.[0] || null;
  }

  try {
    const res = await fetchWithCache(`/teams/${identifier}`, {}, opts);
    return res?.data || res || null;
  } catch (err) {
    if (err.status === 404) {
      const searchRes = await fetchWithCache(
        '/teams',
        { number: [identifier], program: [program] },
        opts
      );
      return searchRes?.data?.[0] || null;
    }
    throw err;
  }
}

/**
 * Fetch events registered for a team in a season (defaults to Level Up Season 203).
 */
export async function getTeamEvents(teamId, seasonId = DEFAULT_SEASON_ID, options = {}) {
  if (!teamId) throw new ApiError('Team ID is required', 400, null, '/teams');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  const params = { per_page: 100 };
  if (seasonId) params.season = [seasonId];
  return fetchWithCache(`/teams/${teamId}/events`, params, opts);
}

/**
 * Fetch match history for a team.
 */
export async function getTeamMatches(teamId, params = {}, options = {}) {
  if (!teamId) throw new ApiError('Team ID is required', 400, null, '/teams');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIVE_CACHE_TTL, ...options };
  return fetchWithCache(`/teams/${teamId}/matches`, { per_page: 250, ...params }, opts);
}

/**
 * Fetch event rankings for a team in a season (defaults to Level Up Season 203).
 */
export async function getTeamRankings(teamId, seasonId = DEFAULT_SEASON_ID, options = {}) {
  if (!teamId) throw new ApiError('Team ID is required', 400, null, '/teams');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  const params = { per_page: 100 };
  if (seasonId) params.season = [seasonId];
  return fetchWithCache(`/teams/${teamId}/rankings`, params, opts);
}

/**
 * Fetch awards won by a team in a season (defaults to Level Up Season 203).
 */
export async function getTeamAwards(teamId, seasonId = DEFAULT_SEASON_ID, options = {}) {
  if (!teamId) throw new ApiError('Team ID is required', 400, null, '/teams');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIST_CACHE_TTL, ...options };
  const params = { per_page: 100 };
  if (seasonId) params.season = [seasonId];
  return fetchWithCache(`/teams/${teamId}/awards`, params, opts);
}

/**
 * Fetch skills records for a team in a season.
 */
export async function getTeamSkills(teamId, seasonId = DEFAULT_SEASON_ID, options = {}) {
  if (!teamId) throw new ApiError('Team ID is required', 400, null, '/teams');
  const opts = typeof options === 'number'
    ? { ttlMs: options }
    : { ttlMs: LIVE_CACHE_TTL, ...options };
  const params = { per_page: 100 };
  if (seasonId) params.season = [seasonId];
  return fetchWithCache(`/teams/${teamId}/skills`, params, opts);
}

// =========================================================================
// Official Public World Skills Standings (events.vex.com via /api/world-skills)
// =========================================================================

/**
 * Fetch real live official VIQRC World Skills standings for Middle School ('ms')
 * or Elementary ('es'), cached 10 min in memory + 5 min on Vercel Edge CDN.
 *
 * @param {'ms'|'es'} [grade='ms']
 * @param {number} [seasonId=DEFAULT_SEASON_ID]
 * @param {Object} [options={}]
 * @returns {Promise<{ data: Array<Object>, grade: 'ms'|'es', seasonId: number, updatedAt: string }>}
 */
export async function getWorldSkills(grade = 'ms', seasonId = DEFAULT_SEASON_ID, options = {}) {
  const normGrade = String(grade || 'ms').toLowerCase().startsWith('e') ? 'es' : 'ms';
  const normSeason = Number(seasonId) || DEFAULT_SEASON_ID;
  const forceRefresh = Boolean(options?.forceRefresh);
  const ttlMs = options?.ttlMs ?? WORLD_SKILLS_CACHE_TTL;
  const cacheKey = `${WORLD_SKILLS_BASE_URL}?season=${normSeason}&grade=${normGrade}`;

  if (!forceRefresh && ttlMs > 0) {
    const cached = apiCache.get(cacheKey);
    if (cached) {
      if (Date.now() - cached.timestamp < cached.ttl) {
        return cached.data;
      }
      apiCache.delete(cacheKey);
    }
  }

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const requestPromise = (async () => {
    try {
      const raw = await executeWithRetry(cacheKey, WORLD_SKILLS_BASE_URL, {
        timeoutMs: options?.timeoutMs ?? 12000,
        retries: options?.retries ?? 2,
        retryDelay: options?.retryDelay ?? 800,
        signal: options?.signal ?? null
      });

      const normalized = normalizeWorldSkillsList(raw);
      const envelope = {
        data: normalized,
        grade: normGrade,
        seasonId: normSeason,
        updatedAt: raw?.updatedAt || new Date().toISOString()
      };

      if (ttlMs > 0) {
        apiCache.set(cacheKey, {
          data: envelope,
          timestamp: Date.now(),
          ttl: ttlMs
        });
      }

      return envelope;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}
