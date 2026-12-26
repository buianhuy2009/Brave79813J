import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Search,
  X,
} from 'lucide-react';
import { normalizeEventSkills } from '../../utils/viqrc';
import { translations } from '../../constants/translations';

const SKILL_FILTERS = ['all', 'both', 'driver', 'auto'];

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

export default function SkillsTab({
  skills = [],
  teams = [],
  event = null,
  onSelectTeam,
  lang = 'en',
}) {
  const t = translations[lang] || translations.en;

  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('rank');
  const [sortDir, setSortDir] = useState('asc');

  const normalizedRows = useMemo(() => {
    return normalizeEventSkills(skills, teams);
  }, [skills, teams]);

  const filterLabel = (key) => {
    if (key === 'all') return t.all;
    if (key === 'both') return t.bothRuns;
    if (key === 'driver') return t.driverOnly;
    if (key === 'auto') return t.autoOnly;
    return key;
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = normalizedRows.filter((row) => {
      const hasDriver = row.driverAttempts > 0 || row.driverScore > 0;
      const hasAuto = row.progAttempts > 0 || row.progScore > 0;

      if (filter === 'both' && !(hasDriver && hasAuto)) return false;
      if (filter === 'driver' && !(hasDriver && !hasAuto)) return false;
      if (filter === 'auto' && !(hasAuto && !hasDriver)) return false;

      if (q) {
        const hit =
          row.teamNumber.toLowerCase().includes(q) ||
          row.teamName.toLowerCase().includes(q) ||
          row.organization.toLowerCase().includes(q);
        if (!hit) return false;
      }

      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'teamNumber') {
        return a.teamNumber.localeCompare(b.teamNumber, undefined, { numeric: true }) * dir;
      }
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av !== bv) return (av - bv) * dir;
      return a.rank - b.rank;
    });
  }, [normalizedRows, filter, search, sortKey, sortDir]);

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
      'Total',
      'Driver Score',
      'Driver Attempts',
      'Auto Score',
      'Auto Attempts',
    ];
    const body = filteredAndSorted.map((row) => [
      row.rank,
      row.teamNumber,
      row.teamName,
      row.organization,
      row.totalScore,
      row.driverScore,
      row.driverAttempts,
      row.progScore,
      row.progAttempts,
    ]);
    const skuPart = (event?.sku || 'vexiq_event').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadCsv(`${skuPart}_skills.csv`, [header, ...body]);
  };

  if (normalizedRows.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-xl border border-warm-border bg-warm-surface">
        <p className="text-sm text-warm-muted">{t.noSkills}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Skills filters">
          {SKILL_FILTERS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-terra-soft text-terra-text border-terra-border'
                    : 'bg-warm-surface text-warm-muted border-warm-border hover:text-warm-ink hover:bg-warm-subtle'
                }`}
              >
                {filterLabel(key)}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-52 sm:flex-none">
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-warm-surface border border-warm-border text-xs font-medium text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t.exportCsv}</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-warm-border bg-warm-surface overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="sticky top-0 bg-warm-subtle border-b border-warm-border text-xs text-warm-muted">
            <tr>
              {[
                { key: 'rank', label: t.rank, align: 'left' },
                { key: 'teamNumber', label: t.team, align: 'left' },
                { key: 'totalScore', label: t.totalScore, align: 'right' },
                { key: 'driverScore', label: t.driverScore, align: 'right' },
                { key: 'progScore', label: t.autoScore, align: 'right' },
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
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-warm-muted">
                  {t.noTeams}
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((row) => (
                <tr key={row.id ?? row.teamNumber} className="hover:bg-warm-subtle/50 transition-colors">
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
                      {row.teamName && row.teamName !== row.teamNumber && (
                        <div className="text-xs text-warm-muted truncate max-w-[180px] sm:max-w-[260px]">
                          {row.teamName}
                        </div>
                      )}
                    </button>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-warm-ink">
                    {row.totalScore}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    <span className="font-mono tabular-nums text-warm-ink">
                      {row.driverScore}
                    </span>
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] text-warm-muted">
                      {row.driverAttempts}/3
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    <span className="font-mono tabular-nums text-warm-ink">
                      {row.progScore}
                    </span>
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] text-warm-muted">
                      {row.progAttempts}/3
                    </span>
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
