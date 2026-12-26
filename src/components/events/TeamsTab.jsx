import React, { useEffect, useMemo, useState } from 'react';
import { Search, Star, X } from 'lucide-react';
import { normalizeEventSkills, resolveTeamNumber } from '../../utils/viqrc';
import {
  getFavorites,
  subscribeToStorage,
  toggleFavorite,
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

export default function TeamsTab({
  teams = [],
  rankings = [],
  skills = [],
  oprMap = {},
  onSelectTeam,
  lang = 'en',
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

  const rankByTeam = useMemo(() => {
    const map = new Map();
    for (const r of Array.isArray(rankings) ? rankings : []) {
      const num = resolveTeamNumber(r?.team, r);
      if (num && r?.rank != null) {
        map.set(num, r.rank);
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
          skillsTotal: skillsByTeam.get(number) ?? null,
          opr:
            typeof oprMap?.[number] === 'number' && Number.isFinite(oprMap[number])
              ? oprMap[number]
              : null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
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
      <div className="py-12 px-4 text-center rounded-xl border border-warm-border bg-warm-surface">
        <p className="text-sm text-warm-muted">{t.noTeams}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Search + Grade Pills */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Grade filters">
          {GRADE_FILTERS.map((key) => {
            const active = gradeFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setGradeFilter(key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-terra-soft text-terra-text border-terra-border'
                    : 'bg-warm-surface text-warm-muted border-warm-border hover:text-warm-ink hover:bg-warm-subtle'
                }`}
              >
                {gradeLabel(key)}
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="w-3.5 h-3.5 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.search} team, org, city...`}
            aria-label={t.search}
            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-warm-surface border border-warm-border text-sm text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none"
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
      </div>

      {/* Table */}
      <div className="rounded-xl border border-warm-border bg-warm-surface overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="sticky top-0 bg-warm-subtle border-b border-warm-border text-xs text-warm-muted">
            <tr>
              <th scope="col" className="px-3.5 py-2.5 font-medium">{t.team}</th>
              <th scope="col" className="px-3.5 py-2.5 font-medium hidden md:table-cell">
                {lang === 'vi' ? 'Tổ chức' : 'Organization'}
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-medium hidden lg:table-cell">
                {lang === 'vi' ? 'Địa điểm' : 'Location'}
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-medium hidden sm:table-cell">
                {lang === 'vi' ? 'Khối' : 'Grade'}
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-medium text-right">
                {t.rank} / {t.opr}
              </th>
              <th scope="col" className="w-10 px-2 py-2.5 text-center">
                <span className="sr-only">{t.filterFavorites}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-warm-border/70">
            {filteredTeams.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-warm-muted">
                  {t.noTeams}
                </td>
              </tr>
            ) : (
              filteredTeams.map((team) => {
                const isFav = favSet.has(team.number);
                return (
                  <tr key={team.key} className="hover:bg-warm-subtle/50 transition-colors">
                    <td className="px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectTeam?.(team.number)}
                        className="text-left group"
                      >
                        <div className="font-mono tabular-nums font-medium text-warm-ink group-hover:text-terra-text transition-colors">
                          {team.number}
                        </div>
                        {team.name && team.name !== team.number && (
                          <div className="text-xs text-warm-muted truncate max-w-[200px] sm:max-w-[240px]">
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
                    <td className="px-3.5 py-2.5 hidden sm:table-cell">
                      {team.grade ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle text-warm-muted border border-warm-border whitespace-nowrap">
                          {team.grade}
                        </span>
                      ) : (
                        <span className="text-xs text-warm-muted">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-xs">
                        {team.rank != null ? (
                          <span className="px-1.5 py-0.5 rounded bg-warm-subtle text-warm-ink border border-warm-border">
                            #{team.rank}
                          </span>
                        ) : null}
                        {team.opr != null ? (
                          <span className="px-1.5 py-0.5 rounded bg-terra-soft text-terra-text border border-terra-border">
                            {team.opr.toFixed(1)}
                          </span>
                        ) : null}
                        {team.rank == null && team.opr == null && (
                          <span className="text-warm-muted">—</span>
                        )}
                      </div>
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
                        className={`p-1.5 rounded-lg transition-colors ${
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
    </div>
  );
}
