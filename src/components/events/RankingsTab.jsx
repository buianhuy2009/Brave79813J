import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Search,
  X,
} from 'lucide-react';
import {
  classifyMatchRound,
  deriveMatchesPlayed,
  extractCooperativeMatch,
  resolveTeamNumber,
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

export default function RankingsTab({
  rankings = [],
  teams = [],
  matches = [],
  oprMap = {},
  event = null,
  division = null,
  onSelectTeam,
  lang = 'en',
}) {
  const t = translations[lang] || translations.en;

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('rank');
  const [sortDir, setSortDir] = useState('asc');

  const teamMeta = useMemo(() => {
    const byId = new Map();
    const byNumber = new Map();
    for (const team of Array.isArray(teams) ? teams : []) {
      if (!team || typeof team !== 'object') continue;
      const num = resolveTeamNumber(team);
      const info = {
        teamName: team.team_name || team.name || '',
        organization: team.organization || '',
      };
      if (team.id != null) byId.set(team.id, info);
      if (num) byNumber.set(num, info);
    }
    return { byId, byNumber };
  }, [teams]);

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

        return {
          key: row?.id ?? `${teamNumber}_${idx}`,
          rank: Number(row?.rank) || idx + 1,
          teamNumber,
          teamName: meta.teamName || '',
          organization: meta.organization || '',
          average_points: Number.isFinite(avg) ? avg : 0,
          high_score: Number.isFinite(high) ? high : 0,
          total_points: Number.isFinite(total) ? total : 0,
          played: deriveMatchesPlayed(row, scoredNonPracticeMatches, teamNumber),
          opr,
        };
      })
      .filter(Boolean);
  }, [rankings, teamMeta, scoredNonPracticeMatches, oprMap]);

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
    const header = ['Rank', 'Team', 'Team Name', 'Organization', 'Avg Score', 'High Score', 'Total', 'Played', 'OPR'];
    const body = filteredAndSorted.map((row) => [
      row.rank,
      row.teamNumber,
      row.teamName,
      row.organization,
      row.average_points.toFixed(1),
      row.high_score,
      row.total_points,
      row.played,
      row.opr != null ? row.opr.toFixed(1) : '',
    ]);
    const skuPart = (event?.sku || 'vexiq_event').replace(/[^a-zA-Z0-9_-]/g, '_');
    const divPart = division?.name ? `_${division.name.replace(/[^a-zA-Z0-9_-]/g, '_')}` : '';
    downloadCsv(`${skuPart}${divPart}_rankings.csv`, [header, ...body]);
  };

  if (rows.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-xl border border-warm-border bg-warm-surface">
        <p className="text-sm text-warm-muted">{t.noRankings}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="w-3.5 h-3.5 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.search} team...`}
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

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-warm-surface border border-warm-border text-xs font-medium text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.exportCsv}</span>
        </button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-warm-border bg-warm-surface overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="sticky top-0 bg-warm-subtle border-b border-warm-border text-xs text-warm-muted">
            <tr>
              {[
                { key: 'rank', label: t.rank, align: 'left' },
                { key: 'teamNumber', label: t.team, align: 'left' },
                { key: 'average_points', label: lang === 'vi' ? 'TB' : 'Avg', align: 'right' },
                { key: 'high_score', label: lang === 'vi' ? 'Cao nhất' : 'High', align: 'right' },
                { key: 'total_points', label: t.totalScore, align: 'right' },
                { key: 'played', label: t.played, align: 'right' },
                { key: 'opr', label: t.opr, align: 'right' },
              ].map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${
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
            </tr>
          </thead>
          <tbody className="divide-y divide-warm-border/70">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-warm-muted">
                  {t.noTeams}
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((row) => (
                <tr key={row.key} className="hover:bg-warm-subtle/50 transition-colors">
                  <td className="px-3.5 py-2.5 font-mono tabular-nums text-warm-muted">
                    {row.rank}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectTeam?.(row.teamNumber)}
                      className="text-left group"
                    >
                      <div className="font-mono tabular-nums font-medium text-warm-ink group-hover:text-terra-text transition-colors">
                        {row.teamNumber}
                      </div>
                      {row.teamName && (
                        <div className="text-xs text-warm-muted truncate max-w-[180px] sm:max-w-[240px]">
                          {row.teamName}
                        </div>
                      )}
                    </button>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-warm-ink">
                    {row.average_points.toFixed(1)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-ink">
                    {row.high_score}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-muted">
                    {row.total_points}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-muted">
                    {row.played}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-terra-text font-medium">
                    {row.opr != null ? row.opr.toFixed(1) : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
