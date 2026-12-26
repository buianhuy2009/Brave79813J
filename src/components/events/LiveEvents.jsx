import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { CalendarDays, Scale, Search, Trophy, X } from 'lucide-react';
import { DEFAULT_SEASON_ID, getWorldSkills } from '../../utils/eventsApi';
import EventList from './EventList';
import EventHub from './EventHub';
import WorldSkillsView from './WorldSkillsView';
import TeamProfilePage from './TeamProfilePage';
import CompareView from './CompareView';

const MAX_COMPARE_TEAMS = 4;
const SKU_PATTERN = /^(RE|VE|IQ)-/i;

const COPY = {
  en: {
    events: 'Events',
    worldSkills: 'World Skills',
    compare: 'Compare',
    quickJumpPlaceholder: 'Jump to Team # or SKU...',
    openTeam: (num) => `Open Team ${num} profile`,
    openSku: (sku) => `Open event ${sku}`
  },
  vi: {
    events: 'Giải đấu',
    worldSkills: 'World Skills',
    compare: 'So sánh',
    quickJumpPlaceholder: 'Mở nhanh mã đội hoặc SKU...',
    openTeam: (num) => `Mở hồ sơ đội ${num}`,
    openSku: (sku) => `Mở giải ${sku}`
  }
};

function parseRouteFromHash() {
  if (typeof window === 'undefined') return { view: 'list' };
  const rawHash = window.location.hash || '';
  const stripped = rawHash.replace(/^#(?:events|live-events)\/?/, '');
  if (!rawHash.startsWith('#events') && !rawHash.startsWith('#live-events')) {
    return { view: 'list' };
  }
  if (!stripped) return { view: 'list' };

  const [pathPart, queryPart = ''] = stripped.split('?');
  const params = new URLSearchParams(queryPart);
  const segments = pathPart.split('/').filter(Boolean);

  if (segments[0] === 'skills') {
    const grade = segments[1] === 'es' ? 'es' : 'ms';
    const countries = params.getAll('country').filter(Boolean);
    return { view: 'skills', grade, countries };
  }

  if (segments[0] === 'compare') {
    const teamsParam = params.get('teams') || '';
    const teams = teamsParam
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, MAX_COMPARE_TEAMS);
    return { view: 'compare', teams };
  }

  if (segments[0] === 'team' && segments[1]) {
    let teamNumber = segments[1];
    try {
      teamNumber = decodeURIComponent(teamNumber);
    } catch {}
    return { view: 'team', teamNumber: teamNumber.trim().toUpperCase() };
  }

  let eventId = segments[0];
  try {
    eventId = decodeURIComponent(eventId);
  } catch {}
  return { view: 'event', eventId };
}

function writeHash(nextHash) {
  if (typeof window === 'undefined') return;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', nextHash);
  }
}

export default function LiveEvents({ lang = 'en' }) {
  const t = COPY[lang] || COPY.en;

  const [route, setRoute] = useState(parseRouteFromHash);
  const [selectedEventObj, setSelectedEventObj] = useState(null);
  const [compareTeams, setCompareTeams] = useState(() => {
    const initial = parseRouteFromHash();
    return initial.view === 'compare' && Array.isArray(initial.teams) ? initial.teams : [];
  });

  // Global quick-jump autocomplete backed by real cached World Skills directory
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [skillsDirectory, setSkillsDirectory] = useState([]);
  const directoryLoadedRef = useRef(false);
  const jumpRef = useRef(null);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseRouteFromHash();
      setRoute(next);
      if (next.view !== 'event') {
        setSelectedEventObj(null);
      }
      if (next.view === 'compare' && Array.isArray(next.teams) && next.teams.length > 0) {
        setCompareTeams(next.teams);
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onPointerDown = (e) => {
      if (jumpRef.current && !jumpRef.current.contains(e.target)) {
        setJumpOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const ensureDirectoryLoaded = useCallback(() => {
    if (directoryLoadedRef.current) return;
    directoryLoadedRef.current = true;
    Promise.allSettled([
      getWorldSkills('ms', DEFAULT_SEASON_ID),
      getWorldSkills('es', DEFAULT_SEASON_ID)
    ]).then(([msRes, esRes]) => {
      const merged = [
        ...(msRes.status === 'fulfilled' && Array.isArray(msRes.value?.data) ? msRes.value.data : []),
        ...(esRes.status === 'fulfilled' && Array.isArray(esRes.value?.data) ? esRes.value.data : [])
      ];
      setSkillsDirectory(merged);
    });
  }, []);

  const navigateToList = useCallback(() => {
    setSelectedEventObj(null);
    setRoute({ view: 'list' });
    writeHash('#events');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigateToEvent = useCallback((eventOrId) => {
    if (!eventOrId) return;
    const isObj = typeof eventOrId === 'object';
    const idForRoute = isObj
      ? eventOrId.id != null
        ? String(eventOrId.id)
        : String(eventOrId.sku || '')
      : String(eventOrId).trim();
    if (!idForRoute) return;

    setSelectedEventObj(isObj ? eventOrId : null);
    setRoute({ view: 'event', eventId: idForRoute });
    writeHash(`#events/${encodeURIComponent(idForRoute)}`);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigateToWorldSkills = useCallback((grade = 'ms', countries = []) => {
    const cleanGrade = grade === 'es' ? 'es' : 'ms';
    const cleanCountries = Array.isArray(countries) ? countries.filter(Boolean) : [];
    setSelectedEventObj(null);
    setRoute({ view: 'skills', grade: cleanGrade, countries: cleanCountries });
    const qs = cleanCountries.length > 0
      ? `?${cleanCountries.map((c) => `country=${encodeURIComponent(c)}`).join('&')}`
      : '';
    writeHash(`#events/skills/${cleanGrade}${qs}`);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigateToTeamProfile = useCallback((teamNumber) => {
    const clean = String(teamNumber || '').trim().toUpperCase();
    if (!clean) return;
    setSelectedEventObj(null);
    setRoute({ view: 'team', teamNumber: clean });
    writeHash(`#events/team/${encodeURIComponent(clean)}`);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigateToCompare = useCallback(
    (explicitTeams = null) => {
      const nextTeams = Array.isArray(explicitTeams) ? explicitTeams : compareTeams;
      if (Array.isArray(explicitTeams)) {
        setCompareTeams(explicitTeams.slice(0, MAX_COMPARE_TEAMS));
      }
      setSelectedEventObj(null);
      setRoute({ view: 'compare', teams: nextTeams });
      const qs = nextTeams.length > 0 ? `?teams=${encodeURIComponent(nextTeams.join(','))}` : '';
      writeHash(`#events/compare${qs}`);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [compareTeams]
  );

  const handleToggleCompareTeam = useCallback((teamNumber) => {
    const clean = String(teamNumber || '').trim().toUpperCase();
    if (!clean) return;
    setCompareTeams((prev) => {
      if (prev.includes(clean)) {
        return prev.filter((item) => item !== clean);
      }
      if (prev.length >= MAX_COMPARE_TEAMS) {
        return [...prev.slice(1), clean];
      }
      return [...prev, clean];
    });
  }, []);

  const handleChangeCompareTeams = useCallback((nextTeams) => {
    const clean = (Array.isArray(nextTeams) ? nextTeams : [])
      .map((s) => String(s || '').trim().toUpperCase())
      .filter(Boolean)
      .slice(0, MAX_COMPARE_TEAMS);
    setCompareTeams(clean);
    const qs = clean.length > 0 ? `?teams=${encodeURIComponent(clean.join(','))}` : '';
    writeHash(`#events/compare${qs}`);
  }, []);

  // Quick-jump autocomplete suggestions
  const jumpSuggestions = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    if (!q || SKU_PATTERN.test(q)) return [];
    const results = [];
    for (const row of skillsDirectory) {
      if (
        row.teamNumber.toLowerCase().includes(q) ||
        row.teamName.toLowerCase().includes(q)
      ) {
        results.push(row);
        if (results.length >= 6) break;
      }
    }
    return results;
  }, [jumpQuery, skillsDirectory]);

  const handleJumpSubmit = (e) => {
    e.preventDefault();
    const raw = jumpQuery.trim();
    if (!raw) return;
    setJumpOpen(false);
    setJumpQuery('');
    if (SKU_PATTERN.test(raw)) {
      navigateToEvent(raw.toUpperCase());
      return;
    }
    if (jumpSuggestions.length > 0 && !/^\d{1,6}[A-Za-z]?$/.test(raw)) {
      navigateToTeamProfile(jumpSuggestions[0].teamNumber);
      return;
    }
    navigateToTeamProfile(raw.toUpperCase());
  };

  const navItems = [
    {
      id: 'events',
      label: t.events,
      icon: CalendarDays,
      active: route.view === 'list' || route.view === 'event',
      onClick: navigateToList
    },
    {
      id: 'skills',
      label: t.worldSkills,
      icon: Trophy,
      active: route.view === 'skills',
      onClick: () => navigateToWorldSkills(route.grade || 'ms')
    },
    {
      id: 'compare',
      label: t.compare,
      icon: Scale,
      active: route.view === 'compare',
      count: compareTeams.length,
      onClick: () => navigateToCompare()
    }
  ];

  const showGlobalDock = compareTeams.length > 0 && route.view !== 'compare';

  return (
    <div className="space-y-5">
      {/* Live Events Sub-Navigation & Global Quick Jump */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-warm-border">
        <nav
          aria-label="Live Events sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-warm-subtle border border-warm-border self-start max-w-full overflow-x-auto"
        >
          {navItems.map(({ id, label, icon: Icon, active, count, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                  : 'text-warm-muted hover:text-warm-ink border border-transparent'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${active ? 'text-terra-text' : 'text-warm-muted'}`}
                aria-hidden="true"
              />
              <span>{label}</span>
              {count > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-terra-soft text-terra-text font-mono tabular-nums text-[11px] leading-none">
                  {count}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Global Team # / SKU Quick-Jump Autocomplete */}
        <form
          ref={jumpRef}
          onSubmit={handleJumpSubmit}
          className="relative w-full sm:w-64"
        >
          <Search
            className="w-3.5 h-3.5 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={jumpQuery}
            onFocus={() => {
              ensureDirectoryLoaded();
              setJumpOpen(true);
            }}
            onChange={(e) => {
              ensureDirectoryLoaded();
              setJumpQuery(e.target.value);
              setJumpOpen(true);
            }}
            placeholder={t.quickJumpPlaceholder}
            aria-label={t.quickJumpPlaceholder}
            className="w-full h-9 pl-8 pr-7 rounded-xl border border-warm-border bg-warm-surface text-xs sm:text-sm text-warm-ink placeholder:text-warm-muted focus:border-terra focus:outline-none transition-colors"
          />
          {jumpQuery && (
            <button
              type="button"
              onClick={() => {
                setJumpQuery('');
                setJumpOpen(false);
              }}
              aria-label="Clear"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-warm-muted hover:text-warm-ink"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {jumpOpen && jumpQuery.trim() && (
            <div className="absolute left-0 right-0 top-10 z-40 rounded-xl border border-warm-border bg-warm-surface shadow-xl overflow-hidden divide-y divide-warm-border/50">
              {SKU_PATTERN.test(jumpQuery.trim()) ? (
                <button
                  type="submit"
                  className="w-full px-3 py-2.5 text-left text-xs font-medium text-terra-text hover:bg-warm-subtle/60"
                >
                  {t.openSku(jumpQuery.trim().toUpperCase())}
                </button>
              ) : (
                <>
                  {jumpSuggestions.map((item) => (
                    <button
                      key={`${item.gradeLevel}_${item.teamNumber}`}
                      type="button"
                      onClick={() => {
                        setJumpOpen(false);
                        setJumpQuery('');
                        navigateToTeamProfile(item.teamNumber);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-warm-subtle/60 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <span className="font-mono tabular-nums text-xs font-semibold text-warm-ink">
                          {item.teamNumber}
                        </span>
                        {item.teamName && item.teamName !== item.teamNumber && (
                          <span className="ml-1.5 text-xs text-warm-muted truncate">
                            {item.teamName}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-warm-muted shrink-0">
                        #{item.rank} · {item.total}
                      </span>
                    </button>
                  ))}
                  {/^\d{1,6}[A-Za-z]?$/.test(jumpQuery.trim()) &&
                    !jumpSuggestions.some(
                      (s) => s.teamNumber === jumpQuery.trim().toUpperCase()
                    ) && (
                      <button
                        type="submit"
                        className="w-full px-3 py-2 text-left text-xs font-medium text-terra-text hover:bg-warm-subtle/60"
                      >
                        {t.openTeam(jumpQuery.trim().toUpperCase())}
                      </button>
                    )}
                </>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Active View */}
      {route.view === 'list' && (
        <EventList
          onSelectEvent={navigateToEvent}
          onSelectTeamProfile={navigateToTeamProfile}
          onOpenWorldSkills={navigateToWorldSkills}
          lang={lang}
        />
      )}

      {route.view === 'event' && (
        <EventHub
          eventId={route.eventId}
          initialEvent={selectedEventObj}
          onBack={navigateToList}
          onOpenFullTeamProfile={navigateToTeamProfile}
          sharedCompareTeams={compareTeams}
          onSharedToggleCompare={handleToggleCompareTeam}
          onOpenSeasonCompare={() => navigateToCompare()}
          lang={lang}
        />
      )}

      {route.view === 'skills' && (
        <WorldSkillsView
          initialGrade={route.grade}
          initialCountries={route.countries}
          compareTeams={compareTeams}
          onToggleCompareTeam={handleToggleCompareTeam}
          onSelectTeamProfile={navigateToTeamProfile}
          onGradeChange={(nextGrade) => navigateToWorldSkills(nextGrade, route.countries)}
          lang={lang}
        />
      )}

      {route.view === 'team' && (
        <TeamProfilePage
          teamNumber={route.teamNumber}
          compareTeams={compareTeams}
          onToggleCompareTeam={handleToggleCompareTeam}
          onSelectEvent={navigateToEvent}
          onSelectTeamProfile={navigateToTeamProfile}
          onOpenWorldSkills={navigateToWorldSkills}
          onBack={navigateToList}
          lang={lang}
        />
      )}

      {route.view === 'compare' && (
        <CompareView
          compareTeams={compareTeams}
          onChangeCompareTeams={handleChangeCompareTeams}
          onSelectTeamProfile={navigateToTeamProfile}
          lang={lang}
        />
      )}

      {/* Persistent Global Floating Compare Dock */}
      {showGlobalDock && (
        <div
          role="region"
          aria-label="Compare Teams"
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
            onClick={() => navigateToCompare()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-terra hover:bg-terra-hover text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Scale className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {t.compare} ({compareTeams.length})
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
