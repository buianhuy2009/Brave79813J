import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Download,
  Plus,
  Search,
  X
} from 'lucide-react';
import {
  classifyMatchRound,
  computeFinalistRankings,
  computeTeamQualStats,
  deriveMatchesPlayed,
  extractCooperativeMatch,
  normalizeEventSkills,
  resolveTeamNumber
} from '../../utils/viqrc';
import { translations } from '../../constants/translations';

function escapeCsvCell(value) {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RankBadge({ rank }) {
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

export default function RankingsTab({
  rankings = [],
  teams = [],
  matches = [],
  skills = [],
  oprMap = {},
  teamQualStats = null,
  finalists = null,
  compareTeams = [],
  onToggleCompareTeam,
  event = null,
  division = null,
  onSelectTeam,
  lang = 'en'
}) {
  const t = translations[lang] || translations.en;

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('rank');
  const [sortDir, setSortDir] = useState('asc');

  const compareSet = useMemo(() => new Set(compareTeams), [compareTeams]);

  const teamMeta = useMemo(() => {
    const byId = new Map();
    const byNumber = new Map();
    for (const team of Array.isArray(teams) ? teams : []) {
      if (!team || typeof team !== 'object') continue;
      const num = resolveTeamNumber(team);
      const info = {
        teamName: team.team_name || team.name || '',
        organization: team.organization || ''
      };
      if (team.id != null) byId.set(team.id, info);
      if (num) byNumber.set(num, info);
    }
    return { byId, byNumber };
  }, [teams]);

  const resolvedQualStats = useMemo(
    () => teamQualStats || computeTeamQualStats(matches),
    [teamQualStats, matches]
  );

  const resolvedFinalists = useMemo(
    () => finalists || computeFinalistRankings(matches, teams),
    [finalists, matches, teams]
  );

  const skillsByTeam = useMemo(() => {
    const map = new Map();
    for (const row of normalizeEventSkills(skills, teams)) {
      map.set(row.teamNumber, row.totalScore);
    }
    return map;
  }, [skills, teams]);

  const scoredNonPracticeMatches = useMemo(() => {
    return (Array.isArray(matches) ? matches : [])
      .map((m) => extractCooperativeMatch(m))
      .filter((m) => m.isScored && (m.roundType !== 'practice' && classifyMatchRound(m) !== 'practice'));
  }, [matches]);

  const rows = useMemo(() => {
    return (Array.isArray(rankings) ? rankings : [])
      .map((row, idx) => {
        const teamNumber = resolveTeamNumber(row?.team, row);
        if (!teamNumber) return null;

        const meta =
          (row?.team?.id != null && teamMeta.byId.get(row.team.id)) ||
          teamMeta.byNumber.get(teamNumber) ||
          {};

        const avg = Number(row?.average_points);
        const high = Number(row?.high_score);
        const total = Number(row?.total_points);
        const oprRaw = oprMap?.[teamNumber] ?? oprMap?.[teamNumber.toUpperCase()];
        const opr = typeof oprRaw === 'number' && Number.isFinite(oprRaw) ? oprRaw : null;
        const qualStats = resolvedQualStats.get(teamNumber) || null;
        const skillsScore = skillsByTeam.has(teamNumber) ? skillsByTeam.get(teamNumber) : null;

        return {
          key: row?.id ?? `${teamNumber}_${idx}`,
          rank: Number(row?.rank) || idx + 1,
          teamNumber,
          teamName: meta.teamName || '',
          organization: meta.organization || '',
          average_points: Number.isFinite(avg) ? avg : 0,
          high_score: Number.isFinite(high) ? high : 0,
          low_score: qualStats?.lowScore ?? null,
          total_points: Number.isFinite(total) ? total : 0,
          played: deriveMatchesPlayed(row, scoredNonPracticeMatches, teamNumber),
          opr,
          skillsScore,
          dropped: qualStats?.dropped || []
        };
      })
      .filter(Boolean);
  }, [rankings, teamMeta, scoredNonPracticeMatches, oprMap, resolvedQualStats, skillsByTeam]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (row) =>
            row.teamNumber.toLowerCase().includes(q) ||
            row.teamName.toLowerCase().includes(q) ||
            row.organization.toLowerCase().includes(q)
        )
      : rows;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'teamNumber') {
        return a.teamNumber.localeCompare(b.teamNumber, undefined, { numeric: true }) * dir;
      }

      const av = a[sortKey];
      const bv = b[sortKey];

      if (av === null && bv === null) return a.rank - b.rank;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (av !== bv) return (av - bv) * dir;
      return a.rank - b.rank;
    });
  }, [rows, search, sortKey, sortDir]);

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'rank' || key === 'teamNumber' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-terra-text" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-terra-text" aria-hidden="true" />
    );
  };

  const handleExportCsv = () => {
    const header = [
      'Rank',
      'Team',
      'Team Name',
      'Organization',
      'Avg Score',
      'High Score',
      'Low Score',
      'OPR',
      'Played',
      'Skills',
      'Dropped'
    ];
    const body = filteredAndSorted.map((row) => [
      row.rank,
      row.teamNumber,
      row.teamName,
      row.organization,
      row.average_points.toFixed(1),
      row.high_score,
      row.low_score != null ? row.low_score : '',
      row.opr != null ? row.opr.toFixed(1) : '',
      row.played,
      row.skillsScore != null ? row.skillsScore : '',
      row.dropped.map((d) => `${d.label} (${d.score})`).join(', ')
    ]);
    const skuPart = (event?.sku || 'vexiq_event').replace(/[^a-zA-Z0-9_-]/g, '_');
    const divPart = division?.name ? `_${division.name.replace(/[^a-zA-Z0-9_-]/g, '_')}` : '';
    downloadCsv(`${skuPart}${divPart}_rankings.csv`, [header, ...body]);
  };

  if (rows.length === 0 && resolvedFinalists.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-2xl border border-warm-border bg-warm-surface">
        <p className="text-sm text-warm-muted">{t.noRankings}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Finalist Ranking Card (when finals matches have been scored) */}
      {resolvedFinalists.length > 0 && (
        <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
          <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
              {t.finalistRanking}
            </h2>
          </header>
          <div className="divide-y divide-warm-border/70">
            {resolvedFinalists.map((item) => (
              <div
                key={`${item.rank}_${item.teams.map((tm) => tm.number).join('_')}`}
                className="px-4 py-2.5 flex items-center gap-3 sm:gap-4"
              >
                <RankBadge rank={item.rank} />
                <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-3">
                  {item.teams.map((tm) => (
                    <button
                      key={tm.number}
                      type="button"
                      onClick={() => onSelectTeam?.(tm.number)}
                      className="text-left group min-w-0"
                    >
                      <div className="font-mono tabular-nums text-sm font-semibold text-warm-ink group-hover:text-terra-text transition-colors truncate">
                        {tm.number}
                      </div>
                      {tm.name && tm.name !== tm.number && (
                        <div className="text-xs text-warm-muted truncate">{tm.name}</div>
                      )}
                    </button>
                  ))}
                </div>
                <span className="font-mono tabular-nums text-base font-bold text-warm-ink shrink-0">
                  {item.score}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Qualification Rankings Card */}
      {rows.length > 0 && (
        <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
          <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
              {t.tabRankings}
            </h2>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-52 sm:flex-none">
                <Search
                  className="w-3.5 h-3.5 text-warm-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`${t.search} team...`}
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

              <button
                type="button"
                onClick={handleExportCsv}
                className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-warm-surface border border-warm-border text-xs font-medium text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </header>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-warm-subtle/60 border-b border-warm-border text-[11px] uppercase tracking-wider text-warm-muted">
                <tr>
                  {[
                    { key: 'rank', label: t.rank, align: 'left' },
                    { key: 'teamNumber', label: t.team, align: 'left' },
                    { key: 'average_points', label: lang === 'vi' ? 'TB' : 'Avg', align: 'right' },
                    { key: 'high_score', label: lang === 'vi' ? 'Cao' : 'High', align: 'right' },
                    { key: 'low_score', label: t.lowScore, align: 'right' },
                    { key: 'opr', label: t.opr, align: 'right' },
                    { key: 'played', label: t.played, align: 'right' },
                    { key: 'skillsScore', label: t.tabSkills, align: 'right' }
                  ].map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={
                        sortKey === col.key
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-warm-ink transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {renderSortIcon(col.key)}
                      </button>
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="px-3.5 py-2.5 font-semibold whitespace-nowrap hidden xl:table-cell"
                  >
                    {t.dropped}
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    {t.compare}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-border/70">
                {filteredAndSorted.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-warm-muted">
                      {t.noTeams}
                    </td>
                  </tr>
                ) : (
                  filteredAndSorted.map((row) => {
                    const isCompared = compareSet.has(row.teamNumber);
                    const droppedText =
                      row.dropped.length > 0
                        ? row.dropped.map((d) => `${d.label} (${d.score})`).join(', ')
                        : '—';

                    return (
                      <tr key={row.key} className="hover:bg-warm-subtle/40 transition-colors">
                        <td className="px-3.5 py-2.5">
                          <RankBadge rank={row.rank} />
                        </td>
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => onSelectTeam?.(row.teamNumber)}
                            className="text-left group"
                          >
                            <div className="font-mono tabular-nums font-semibold text-warm-ink group-hover:text-terra-text transition-colors">
                              {row.teamNumber}
                            </div>
                            {row.teamName && row.teamName !== row.teamNumber && (
                              <div className="text-xs text-warm-muted truncate max-w-[190px]">
                                {row.teamName}
                              </div>
                            )}
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-warm-ink">
                          {row.average_points.toFixed(1)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-ink">
                          {row.high_score}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-muted">
                          {row.low_score != null ? row.low_score : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-terra-text font-semibold">
                          {row.opr != null ? row.opr.toFixed(1) : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-muted">
                          {row.played}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-ink">
                          {row.skillsScore != null ? row.skillsScore : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs font-mono text-warm-muted hidden xl:table-cell max-w-[220px] truncate" title={droppedText !== '—' ? droppedText : undefined}>
                          {droppedText}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleCompareTeam?.(row.teamNumber)}
                            aria-label={`Compare ${row.teamNumber}`}
                            aria-pressed={isCompared}
                            title={`Compare ${row.teamNumber}`}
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
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (zero horizontal scroll) */}
          <div className="sm:hidden divide-y divide-warm-border/80">
            {filteredAndSorted.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-warm-muted">{t.noTeams}</p>
            ) : (
              filteredAndSorted.map((row) => {
                const isCompared = compareSet.has(row.teamNumber);
                return (
                  <div key={row.key} className="p-3.5 space-y-3">
                    <div className="flex items-center gap-3">
                      <RankBadge rank={row.rank} />
                      <button
                        type="button"
                        onClick={() => onSelectTeam?.(row.teamNumber)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="font-mono tabular-nums text-sm font-semibold text-warm-ink">
                          {row.teamNumber}
                        </div>
                        {row.teamName && row.teamName !== row.teamNumber && (
                          <div className="text-xs text-warm-muted truncate">{row.teamName}</div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleCompareTeam?.(row.teamNumber)}
                        aria-label={`Compare ${row.teamNumber}`}
                        aria-pressed={isCompared}
                        className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors ${
                          isCompared
                            ? 'bg-terra text-white border-terra'
                            : 'bg-warm-bg border-warm-border text-warm-muted hover:text-warm-ink'
                        }`}
                      >
                        {isCompared ? (
                          <Check className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Plus className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {lang === 'vi' ? 'TB' : 'Avg'}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-bold text-warm-ink">
                          {row.average_points.toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {lang === 'vi' ? 'Cao' : 'High'}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-medium text-warm-ink">
                          {row.high_score}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.lowScore}
                        </div>
                        <div className="font-mono tabular-nums text-sm text-warm-muted">
                          {row.low_score != null ? row.low_score : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.opr}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-terra-text">
                          {row.opr != null ? row.opr.toFixed(1) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.played}
                        </div>
                        <div className="font-mono tabular-nums text-sm text-warm-muted">
                          {row.played}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.tabSkills}
                        </div>
                        <div className="font-mono tabular-nums text-sm text-warm-ink">
                          {row.skillsScore != null ? row.skillsScore : '—'}
                        </div>
                      </div>
                    </div>

                    {row.dropped.length > 0 && (
                      <div className="text-[11px] font-mono text-warm-muted truncate">
                        {t.dropped}: {row.dropped.map((d) => `${d.label} (${d.score})`).join(', ')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Analytics Footnote */}
      <p className="text-xs text-warm-muted px-1">{t.rankingsFootnote}</p>
    </div>
  );
}
