import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Search, Star, X } from 'lucide-react';
import { normalizeEventSkills, resolveTeamNumber } from '../../utils/viqrc';
import {
  getFavorites,
  subscribeToStorage,
  toggleFavorite
} from '../../utils/eventsStorage';
import { translations } from '../../constants/translations';

const GRADE_FILTERS = ['all', 'middle', 'elementary'];

function formatLocation(loc) {
  if (!loc || typeof loc !== 'object') return '';
  return [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
}

function classifyGrade(grade) {
  const g = String(grade || '').toLowerCase();
  if (g.includes('middle') || g === 'ms') return 'middle';
  if (g.includes('elementary') || g === 'es') return 'elementary';
  return 'other';
}

function RankBadge({ rank }) {
  if (rank == null) {
    return <span className="font-mono tabular-nums text-xs text-warm-muted">—</span>;
  }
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

export default function TeamsTab({
  teams = [],
  rankings = [],
  skills = [],
  oprMap = {},
  compareTeams = [],
  onToggleCompareTeam,
  onSelectTeam,
  lang = 'en'
}) {
  const t = translations[lang] || translations.en;

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [favTeams, setFavTeams] = useState(() => getFavorites().teams);

  useEffect(() => {
    return subscribeToStorage((detail) => {
      if (!detail?.key || detail.key === 'vexiq_live_favorites') {
        setFavTeams(getFavorites().teams);
      }
    });
  }, []);

  const favSet = useMemo(() => new Set(favTeams), [favTeams]);
  const compareSet = useMemo(() => new Set(compareTeams), [compareTeams]);

  const rankByTeam = useMemo(() => {
    const map = new Map();
    for (const r of Array.isArray(rankings) ? rankings : []) {
      const num = resolveTeamNumber(r?.team, r);
      if (num && r?.rank != null) {
        map.set(num, Number(r.rank));
      }
    }
    return map;
  }, [rankings]);

  const skillsByTeam = useMemo(() => {
    const map = new Map();
    for (const row of normalizeEventSkills(skills, teams)) {
      map.set(row.teamNumber, row.totalScore);
    }
    return map;
  }, [skills, teams]);

  const normalizedTeams = useMemo(() => {
    return (Array.isArray(teams) ? teams : [])
      .map((team, idx) => {
        const number = resolveTeamNumber(team);
        if (!number) return null;
        return {
          key: team.id ?? `${number}_${idx}`,
          number,
          name: team.team_name || team.name || '',
          organization: team.organization || '',
          location: formatLocation(team.location),
          grade: team.grade || '',
          gradeGroup: classifyGrade(team.grade),
          rank: rankByTeam.get(number) ?? null,
          skillsTotal: skillsByTeam.has(number) ? skillsByTeam.get(number) : null,
          opr:
            typeof oprMap?.[number] === 'number' && Number.isFinite(oprMap[number])
              ? oprMap[number]
              : null
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        if (a.rank != null && b.rank != null && a.rank !== b.rank) return a.rank - b.rank;
        if (a.rank != null && b.rank == null) return -1;
        if (a.rank == null && b.rank != null) return 1;
        return a.number.localeCompare(b.number, undefined, { numeric: true });
      });
  }, [teams, rankByTeam, skillsByTeam, oprMap]);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedTeams.filter((team) => {
      if (gradeFilter !== 'all' && team.gradeGroup !== gradeFilter) return false;
      if (q) {
        const hit =
          team.number.toLowerCase().includes(q) ||
          team.name.toLowerCase().includes(q) ||
          team.organization.toLowerCase().includes(q) ||
          team.location.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [normalizedTeams, gradeFilter, search]);

  const gradeLabel = (key) => {
    if (key === 'all') return t.allGrades;
    if (key === 'middle') return t.middleSchool;
    if (key === 'elementary') return t.elementary;
    return key;
  };

  if (normalizedTeams.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-2xl border border-warm-border bg-warm-surface">
        <p className="text-sm text-warm-muted">{t.noTeams}</p>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
      {/* Integrated Header */}
      <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted mr-1">
            {t.tabTeams}
          </h2>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Grade filters">
            {GRADE_FILTERS.map((key) => {
              const active = gradeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setGradeFilter(key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border ${
                    active
                      ? 'bg-terra-soft text-terra-text border-terra-border'
                      : 'bg-warm-surface text-warm-muted border-warm-border hover:text-warm-ink'
                  }`}
                >
                  {gradeLabel(key)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="w-3.5 h-3.5 text-warm-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.search} team, org, city...`}
            aria-label={t.search}
            className="w-full h-8 pl-8 pr-7 rounded-lg bg-warm-surface border border-warm-border text-xs text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-warm-muted hover:text-warm-ink"
              aria-label={t.clear}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Desktop Table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="sticky top-0 bg-warm-subtle/60 border-b border-warm-border text-[11px] uppercase tracking-wider text-warm-muted">
            <tr>
              <th scope="col" className="px-3.5 py-2.5 font-semibold w-14">{t.rank}</th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold">{t.team}</th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold hidden md:table-cell">
                {lang === 'vi' ? 'Tổ chức' : 'Organization'}
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold hidden lg:table-cell">
                {lang === 'vi' ? 'Địa điểm' : 'Location'}
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">{t.tabSkills}</th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">{t.opr}</th>
              <th scope="col" className="px-3 py-2.5 font-semibold text-right">{t.compare}</th>
              <th scope="col" className="w-10 px-2 py-2.5 text-center">
                <span className="sr-only">{t.filterFavorites}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-warm-border/70">
            {filteredTeams.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-sm text-warm-muted">
                  {t.noTeams}
                </td>
              </tr>
            ) : (
              filteredTeams.map((team) => {
                const isFav = favSet.has(team.number);
                const isCompared = compareSet.has(team.number);
                return (
                  <tr key={team.key} className="hover:bg-warm-subtle/40 transition-colors">
                    <td className="px-3.5 py-2.5">
                      <RankBadge rank={team.rank} />
                    </td>
                    <td className="px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectTeam?.(team.number)}
                        className="text-left group"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums font-semibold text-warm-ink group-hover:text-terra-text transition-colors">
                            {team.number}
                          </span>
                          {team.grade && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                              {team.gradeGroup === 'middle'
                                ? 'MS'
                                : team.gradeGroup === 'elementary'
                                ? 'ES'
                                : team.grade}
                            </span>
                          )}
                        </div>
                        {team.name && team.name !== team.number && (
                          <div className="text-xs text-warm-muted truncate max-w-[210px]">
                            {team.name}
                          </div>
                        )}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-warm-muted hidden md:table-cell">
                      <span className="line-clamp-1">{team.organization || '—'}</span>
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-warm-muted hidden lg:table-cell">
                      <span className="line-clamp-1">{team.location || '—'}</span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-ink">
                      {team.skillsTotal != null ? team.skillsTotal : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-medium text-terra-text">
                      {team.opr != null ? team.opr.toFixed(1) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleCompareTeam?.(team.number)}
                        aria-label={`Compare ${team.number}`}
                        aria-pressed={isCompared}
                        className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                          isCompared
                            ? 'bg-terra text-white border-terra'
                            : 'bg-warm-bg border-warm-border text-warm-muted hover:text-warm-ink hover:border-terra-border'
                        }`}
                      >
                        {isCompared ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleFavorite('teams', team.number)}
                        aria-label={
                          isFav
                            ? `Remove ${team.number} from favorites`
                            : `Add ${team.number} to favorites`
                        }
                        aria-pressed={isFav}
                        className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
                          isFav
                            ? 'text-terra-text bg-terra-soft'
                            : 'text-warm-muted hover:text-warm-ink hover:bg-warm-subtle'
                        }`}
                      >
                        <Star
                          className="w-3.5 h-3.5"
                          fill={isFav ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Cards (zero horizontal scroll) */}
      <div className="sm:hidden divide-y divide-warm-border/80">
        {filteredTeams.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-warm-muted">{t.noTeams}</p>
        ) : (
          filteredTeams.map((team) => {
            const isFav = favSet.has(team.number);
            const isCompared = compareSet.has(team.number);
            return (
              <div key={team.key} className="p-3.5 space-y-2">
                <div className="flex items-start gap-2.5">
                  <RankBadge rank={team.rank} />
                  <button
                    type="button"
                    onClick={() => onSelectTeam?.(team.number)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-sm font-semibold text-warm-ink">
                        {team.number}
                      </span>
                      {team.grade && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                          {team.gradeGroup === 'middle'
                            ? 'MS'
                            : team.gradeGroup === 'elementary'
                            ? 'ES'
                            : team.grade}
                        </span>
                      )}
                    </div>
                    {team.name && team.name !== team.number && (
                      <div className="text-xs text-warm-muted truncate">{team.name}</div>
                    )}
                    {(team.organization || team.location) && (
                      <div className="mt-0.5 text-[11px] text-warm-muted/85 truncate">
                        {[team.organization, team.location].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleCompareTeam?.(team.number)}
                      aria-label={`Compare ${team.number}`}
                      aria-pressed={isCompared}
                      className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors ${
                        isCompared
                          ? 'bg-terra text-white border-terra'
                          : 'bg-warm-bg border-warm-border text-warm-muted'
                      }`}
                    >
                      {isCompared ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavorite('teams', team.number)}
                      aria-label={
                        isFav
                          ? `Remove ${team.number} from favorites`
                          : `Add ${team.number} to favorites`
                      }
                      aria-pressed={isFav}
                      className={`w-9 h-9 rounded-lg inline-flex items-center justify-center transition-colors ${
                        isFav
                          ? 'text-terra-text bg-terra-soft'
                          : 'text-warm-muted hover:text-warm-ink'
                      }`}
                    >
                      <Star
                        className="w-3.5 h-3.5"
                        fill={isFav ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {(team.opr != null || team.skillsTotal != null) && (
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums pl-9">
                    {team.opr != null && (
                      <span className="text-terra-text font-medium">
                        {t.opr} {team.opr.toFixed(1)}
                      </span>
                    )}
                    {team.skillsTotal != null && (
                      <span className="text-warm-muted">
                        {t.tabSkills} <strong className="text-warm-ink">{team.skillsTotal}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
