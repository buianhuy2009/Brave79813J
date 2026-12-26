import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ROBOTEVENTS_BASE_URL,
  DEFAULT_PROGRAM_ID,
  DEFAULT_SEASON_ID,
  LIST_CACHE_TTL,
  LIVE_CACHE_TTL,
  ApiError,
  apiCache,
  clearCache,
  invalidateCache,
  getCacheStats,
  serializeParams,
  fetchWithCache,
  fetchAllPages,
  formatIsoDate,
  getEvents,
  getEventsByWindow,
  getEventsBySku,
  getSeasonEventIndex,
  resolveEventByIdOrSku,
  getEvent,
  getEventDivisions,
  getEventMatches,
  getEventRankings,
  getEventSkills,
  getEventAwards,
  getEventTeams,
  getTeam,
  getTeamEvents
} from './eventsApi.js';

function makeJsonResponse(data, { ok = true, status = 200, statusText = 'OK', headers = {} } = {}) {
  return {
    ok,
    status,
    statusText,
    headers: {
      get: (name) => {
        const lower = String(name).toLowerCase();
        for (const [k, v] of Object.entries(headers)) {
          if (k.toLowerCase() === lower) return v;
        }
        return null;
      }
    },
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

describe('eventsApi.js - Proxy-Only RobotEvents v2 Client', () => {
  let originalFetch;

  beforeEach(() => {
    clearCache();
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearCache();
  });

  it('targets strictly /api/robotevents and uses VIQRC Level Up defaults', () => {
    expect(ROBOTEVENTS_BASE_URL).toBe('/api/robotevents');
    expect(DEFAULT_PROGRAM_ID).toBe(41);
    expect(DEFAULT_SEASON_ID).toBe(203);
    expect(LIST_CACHE_TTL).toBe(5 * 60 * 1000);
    expect(LIVE_CACHE_TTL).toBe(30 * 1000);
  });

  it('never sends an Authorization header from the browser client', async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeJsonResponse({ data: [] }));
    global.fetch = fetchMock;

    await getEvents({ per_page: 10 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url.startsWith('/api/robotevents/events?')).toBe(true);
    expect(url).not.toContain('events.vex.com');
    expect(init.headers?.Authorization).toBeUndefined();
    expect(init.headers?.authorization).toBeUndefined();
  });

  it('serializes array parameters with bracket notation in sorted order', () => {
    const qs = serializeParams({
      season: [203],
      program: 41,
      sku: ['RE-VIQRC-26-5141'],
      empty: '',
      missing: null
    });
    expect(qs).toBe('program%5B%5D=41&season%5B%5D=203&sku%5B%5D=RE-VIQRC-26-5141');
  });

  it('caches responses, coalesces inflight requests, and supports invalidation', async () => {
    let calls = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return makeJsonResponse({ data: [{ id: 1 }] });
    });

    const [a, b] = await Promise.all([
      fetchWithCache('/events', { program: [41] }),
      fetchWithCache('/events', { program: [41] })
    ]);
    expect(calls).toBe(1);
    expect(a).toEqual(b);

    // Served from cache
    await fetchWithCache('/events', { program: [41] });
    expect(calls).toBe(1);
    expect(getCacheStats().cacheSize).toBe(1);

    invalidateCache('/events');
    expect(getCacheStats().cacheSize).toBe(0);
  });

  it('retries on 429 honoring Retry-After and eventually succeeds', async () => {
    let attempts = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) {
        return makeJsonResponse(
          { error: 'Rate limit exceeded' },
          { ok: false, status: 429, headers: { 'retry-after': '0.01' } }
        );
      }
      return makeJsonResponse({ data: [{ id: 42 }] });
    });

    const res = await fetchWithCache('/events/42', {}, { retries: 2, retryDelay: 5 });
    expect(attempts).toBe(2);
    expect(res.data[0].id).toBe(42);
  });

  it('throws ApiError with status helpers on non-retryable 404', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      makeJsonResponse({ message: 'Not Found' }, { ok: false, status: 404 })
    );

    await expect(getEvent(999999)).rejects.toMatchObject({
      name: 'ApiError',
      status: 404
    });
    try {
      await getEvent(999999);
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.isNotFound()).toBe(true);
    }
  });

  describe('Date-windowed global discovery (getEventsByWindow)', () => {
    it('filters live window to ongoing events or events within +/- 12h buffer', async () => {
      const now = new Date('2026-10-26T12:00:00Z');
      global.fetch = vi.fn().mockResolvedValue(
        makeJsonResponse({
          data: [
            { id: 1, name: 'Ongoing', ongoing: true, start: '2026-10-20T00:00:00Z', end: '2026-10-21T00:00:00Z' },
            { id: 2, name: 'Within 12h', ongoing: false, start: '2026-10-26T20:00:00Z', end: '2026-10-27T18:00:00Z' },
            { id: 3, name: 'Too old', ongoing: false, start: '2026-10-24T00:00:00Z', end: '2026-10-24T18:00:00Z' }
          ],
          meta: { total: 3 }
        })
      );

      const res = await getEventsByWindow('live', { now });
      expect(res.data.map((e) => e.id)).toEqual([1, 2]);
      const url = global.fetch.mock.calls[0][0];
      expect(url).toContain('per_page=100');
      expect(url).not.toContain('Vietnam');
    });

    it('requests Monday..Sunday for this_week and sorts recent newest first', async () => {
      const wed = new Date('2026-10-28T12:00:00Z'); // Wednesday
      global.fetch = vi.fn().mockResolvedValue(
        makeJsonResponse({
          data: [
            { id: 10, start: '2026-10-05T08:00:00Z' },
            { id: 20, start: '2026-10-25T08:00:00Z' }
          ],
          meta: { total: 2 }
        })
      );

      await getEventsByWindow('this_week', { now: wed });
      const weekUrl = global.fetch.mock.calls[0][0];
      expect(weekUrl).toContain('start=2026-10-26');
      expect(weekUrl).toContain('end=2026-11-01');

      const recentRes = await getEventsByWindow('recent', { now: wed });
      expect(recentRes.data.map((e) => e.id)).toEqual([20, 10]);

      await getEventsByWindow('upcoming', { now: wed });
      const upUrl = global.fetch.mock.calls[2][0];
      expect(upUrl).toContain(`start=${formatIsoDate(wed)}`);
    });
  });

  describe('SKU resolution & pagination', () => {
    it('resolveEventByIdOrSku resolves numeric IDs via /events/:id and SKUs via /events?sku[]=', async () => {
      global.fetch = vi.fn().mockImplementation(async (url) => {
        if (url.includes('/events/65141')) {
          return makeJsonResponse({ id: 65141, sku: 'RE-VIQRC-26-5141', divisions: [{ id: 2, order: 2 }, { id: 1, order: 1 }] });
        }
        if (url.includes('sku%5B%5D=RE-VIQRC-26-5141')) {
          return makeJsonResponse({ data: [{ id: 65141, sku: 'RE-VIQRC-26-5141' }] });
        }
        return makeJsonResponse({ data: [] });
      });

      const byId = await resolveEventByIdOrSku('65141');
      expect(byId.id).toBe(65141);

      const divs = await getEventDivisions(65141);
      expect(divs.map((d) => d.id)).toEqual([1, 2]);

      const bySku = await resolveEventByIdOrSku('re-viqrc-26-5141');
      expect(bySku.id).toBe(65141);

      const skuRes = await getEventsBySku('re-viqrc-26-5141');
      expect(skuRes.data[0].id).toBe(65141);
    });

    it('fetchAllPages merges paginated responses up to maxPages', async () => {
      global.fetch = vi.fn().mockImplementation(async (url) => {
        const match = url.match(/page=(\d+)/);
        const page = match ? Number(match[1]) : 1;
        return makeJsonResponse({
          data: [{ id: page }],
          meta: { current_page: page, last_page: 6 }
        });
      });

      const res = await fetchAllPages('/events/1/teams', {}, {}, 3);
      expect(res.data.map((x) => x.id)).toEqual([1, 2, 3]);
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('caches Event Hub live endpoints with 30s TTL and metadata/index appropriately', async () => {
      global.fetch = vi.fn().mockResolvedValue(
        makeJsonResponse({ data: [{ id: 1 }], meta: { last_page: 1 } })
      );

      await getEventMatches(10, 1);
      await getEventRankings(10, 1);
      await getEventSkills(10);
      await getEventAwards(10);
      await getEventTeams(10);
      await getSeasonEventIndex();

      const matchEntry = Array.from(apiCache.entries()).find(([k]) => k.includes('/matches'));
      const rankEntry = Array.from(apiCache.entries()).find(([k]) => k.includes('/rankings'));
      const skillsEntry = Array.from(apiCache.entries()).find(([k]) => k.includes('/skills'));
      const awardsEntry = Array.from(apiCache.entries()).find(([k]) => k.includes('/awards'));
      const teamsEntry = Array.from(apiCache.entries()).find(([k]) => k.includes('/teams'));
      const indexEntry = Array.from(apiCache.entries()).find(([k]) => k.startsWith('/events?'));

      expect(matchEntry[1].ttl).toBe(LIVE_CACHE_TTL);
      expect(rankEntry[1].ttl).toBe(LIVE_CACHE_TTL);
      expect(skillsEntry[1].ttl).toBe(LIVE_CACHE_TTL);
      expect(awardsEntry[1].ttl).toBe(LIVE_CACHE_TTL);
      expect(teamsEntry[1].ttl).toBe(LIST_CACHE_TTL);
      expect(indexEntry[1].ttl).toBe(10 * 60 * 1000);
    });
  });

  describe('Team endpoints', () => {
    it('looks up team by alphanumeric number and fetches team events for season 203', async () => {
      global.fetch = vi.fn().mockImplementation(async (url) => {
        if (url.includes('/teams?')) {
          return makeJsonResponse({ data: [{ id: 155597, number: '79813J' }] });
        }
        if (url.includes('/teams/155597/events')) {
          return makeJsonResponse({ data: [{ id: 65141, sku: 'RE-VIQRC-26-5141' }] });
        }
        return makeJsonResponse({ data: [] });
      });

      const team = await getTeam('79813j');
      expect(team.id).toBe(155597);
      expect(global.fetch.mock.calls[0][0]).toContain('number%5B%5D=79813J');

      const events = await getTeamEvents(team.id);
      expect(events.data[0].sku).toBe('RE-VIQRC-26-5141');
      expect(global.fetch.mock.calls[1][0]).toContain('season%5B%5D=203');
    });
  });
});
