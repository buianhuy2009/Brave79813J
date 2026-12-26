import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  RefreshCw,
  Search,
  X
} from 'lucide-react';
import { getWorldSkills, DEFAULT_SEASON_ID } from '../../utils/eventsApi';
import { calculateSkillsPlacement } from '../../utils/worldSkills';
import CountryPicker from './CountryPicker';

const PAGE_SIZE = 100;

const COPY = {
  en: {
    title: 'World Skills',
    subtitle: (count, gradeLabel) =>
      `${count.toLocaleString()} teams · ${gradeLabel} · Level Up (2026–27) · events.vex.com`,
    ms: 'IQ Middle School',
    es: 'IQ Elementary',
    msLabel: 'Middle School',
    esLabel: 'Elementary',
    refresh: 'Refresh',
    searchPlaceholder: 'Team #, name, school, city...',
    clear: 'Clear',
    csv: 'CSV',
    wherePlaceTitle: 'Where Would I Place?',
    driver: 'Driver',
    auto: 'Auto / Prog',
    total: 'Total',
    calculate: 'Calculate',
    worldCol: 'World',
    teamCol: 'Team',
    countryCol: 'Country',
    compareCol: 'Compare',
    worldRankResult: (r, total) => `World #${r.toLocaleString()} / ${total.toLocaleString()}`,
    noResults: 'No teams match your current filters.',
    errorLoad: 'Unable to load World Skills standings right now.',
    retry: 'Retry',
    prev: 'Previous',
    next: 'Next',
    topPct: (pct) => `Top ${Math.max(1, 100 - pct)}%`
  },
  vi: {
    title: 'Bảng Xếp Hạng World Skills',
    subtitle: (count, gradeLabel) =>
      `${count.toLocaleString()} đội · ${gradeLabel} · Level Up (2026–27) · events.vex.com`,
    ms: 'IQ Trung học cơ sở',
    es: 'IQ Tiểu học',
    msLabel: 'Trung học cơ sở',
    esLabel: 'Tiểu học',
    refresh: 'Làm mới',
    searchPlaceholder: 'Số đội, tên đội, trường, thành phố...',
    clear: 'Xóa',
    csv: 'CSV',
    wherePlaceTitle: 'Điểm của bạn đứng hạng mấy?',
    driver: 'Lái (Driver)',
    auto: 'Tự hành (Auto)',
    total: 'Tổng',
    calculate: 'Tính hạng',
    worldCol: 'Thế giới',
    teamCol: 'Đội',
    countryCol: 'Quốc gia',
    compareCol: 'So sánh',
    worldRankResult: (r, total) => `Thế giới #${r.toLocaleString()} / ${total.toLocaleString()}`,
    noResults: 'Không có đội nào phù hợp với bộ lọc.',
    errorLoad: 'Không thể tải bảng xếp hạng World Skills lúc này.',
    retry: 'Thử lại',
    prev: 'Trước',
    next: 'Sau',
    topPct: (pct) => `Top ${Math.max(1, 100 - pct)}%`
  }
};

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
      className={`min-w-[28px] h-7 px-1.5 rounded-lg font-mono tabular-nums text-xs font-semibold inline-flex items-center justify-center shrink-0 ${
        isTop3
          ? 'bg-terra text-white shadow-xs'
          : 'bg-warm-subtle text-warm-muted border border-warm-border'
      }`}
    >
      {rank}
    </span>
  );
}

function SplitBar({ driver, programming, maxTotal }) {
  const safeMax = Math.max(maxTotal || 1, 1);
  const driverPct = Math.min(100, (Math.max(0, driver) / safeMax) * 100);
  const autoPct = Math.min(100 - driverPct, (Math.max(0, programming) / safeMax) * 100);

  return (
    <div
      data-testid="world-skills-split-bar"
      className="h-2.5 w-full rounded-full bg-warm-subtle overflow-hidden flex gap-0.5"
    >
      {driverPct > 0 && (
        <span
          style={{ width: `${driverPct}%` }}
          className="h-full bg-status-partner rounded-l-full"
        />
      )}
      {autoPct > 0 && (
        <span
          style={{ width: `${autoPct}%` }}
          className={`h-full bg-terra ${driverPct === 0 ? 'rounded-l-full' : ''} rounded-r-full`}
        />
      )}
    </div>
  );
}

export default function WorldSkillsView({
  initialGrade = 'ms',
  initialCountries = [],
  compareTeams = [],
  onToggleCompareTeam,
  onSelectTeamProfile,
  onGradeChange,
  lang = 'en'
}) {
  const t = COPY[lang] || COPY.en;

  const [grade, setGrade] = useState(initialGrade === 'es' ? 'es' : 'ms');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedCountries, setSelectedCountries] = useState(
    Array.isArray(initialCountries) ? initialCountries : []
  );
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // "Where would I place?" calculator state
  const [driverInput, setDriverInput] = useState('');
  const [progInput, setProgInput] = useState('');
  const [submittedCalc, setSubmittedCalc] = useState(null);

  const compareSet = useMemo(() => new Set(compareTeams), [compareTeams]);

  useEffect(() => {
    if (initialGrade === 'es' || initialGrade === 'ms') {
      setGrade(initialGrade);
    }
  }, [initialGrade]);

  useEffect(() => {
    if (Array.isArray(initialCountries) && initialCountries.length > 0) {
      setSelectedCountries(initialCountries);
    }
  }, [initialCountries]);

  const loadStandings = useCallback(async (targetGrade, { forceRefresh = false } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getWorldSkills(targetGrade, DEFAULT_SEASON_ID, { forceRefresh });
      setEntries(Array.isArray(res?.data) ? res.data : []);
      setLoading(false);
    } catch (err) {
      setError(err?.message || t.errorLoad);
      setEntries([]);
      setLoading(false);
    }
  }, [t.errorLoad]);

  useEffect(() => {
    loadStandings(grade);
  }, [grade, loadStandings]);

  const handleSwitchGrade = (nextGrade) => {
    if (nextGrade === grade) return;
    setGrade(nextGrade);
    setPage(1);
    onGradeChange?.(nextGrade);
  };

  // Strictly alphabetical countries with real counts
  const countryEntries = useMemo(() => {
    const map = new Map();
    for (const row of entries) {
      if (row.country) {
        map.set(row.country, (map.get(row.country) || 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const countrySet = selectedCountries.length > 0 ? new Set(selectedCountries) : null;
    const q = search.trim().toLowerCase();

    return entries.filter((row) => {
      if (countrySet && !countrySet.has(row.country)) return false;
      if (q) {
        const hit =
          row.teamNumber.toLowerCase().includes(q) ||
          row.teamName.toLowerCase().includes(q) ||
          row.organization.toLowerCase().includes(q) ||
          row.city.toLowerCase().includes(q) ||
          row.region.toLowerCase().includes(q) ||
          row.country.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [entries, selectedCountries, search]);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
    if (page > maxPage) setPage(1);
  }, [filteredEntries.length, page]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageRows = useMemo(
    () => filteredEntries.slice(pageStart, pageStart + PAGE_SIZE),
    [filteredEntries, pageStart]
  );

  const maxWorldTotal = entries[0]?.total || 1;

  // Live or submitted placement result
  const driverNum = driverInput === '' ? 0 : Math.max(0, Math.min(999, Number(driverInput) || 0));
  const progNum = progInput === '' ? 0 : Math.max(0, Math.min(999, Number(progInput) || 0));
  const draftTotal = driverInput === '' && progInput === '' ? '' : driverNum + progNum;

  const placement = useMemo(() => {
    if (!submittedCalc || entries.length === 0) return null;
    return calculateSkillsPlacement(
      entries,
      submittedCalc.driver,
      submittedCalc.prog,
      selectedCountries
    );
  }, [submittedCalc, entries, selectedCountries]);

  const handleCalculateSubmit = (e) => {
    e.preventDefault();
    if (driverInput === '' && progInput === '') return;
    setSubmittedCalc({ driver: driverNum, prog: progNum });
  };

  const handleExportCsv = () => {
    const header = ['World Rank', 'Team', 'Name', 'Organization', 'Total', 'Driver', 'Programming', 'Country'];
    const body = filteredEntries.map((row) => [
      row.rank,
      row.teamNumber,
      row.teamName,
      row.organization,
      row.total,
      row.driver,
      row.programming,
      row.country
    ]);
    downloadCsv(`world-skills-viqrc-${grade}.csv`, [header, ...body]);
  };

  const gradeLabel = grade === 'es' ? t.esLabel : t.msLabel;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-warm-ink">
            {t.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-warm-muted">
            {entries.length > 0
              ? t.subtitle(entries.length, gradeLabel)
              : `VIQRC · ${gradeLabel} · Level Up (2026–27)`}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink disabled:opacity-40 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.csv}</span>
          </button>

          <button
            type="button"
            onClick={() => loadStandings(grade, { forceRefresh: true })}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.refresh}</span>
          </button>
        </div>
      </div>

      {/* Controls Card: Grade Switcher + Country Multi-Select + Search */}
      <div className="rounded-2xl border border-warm-border bg-warm-surface p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div
          role="group"
          aria-label="Grade level"
          className="inline-flex items-center p-1 rounded-xl bg-warm-subtle border border-warm-border self-start shrink-0"
        >
          {[
            { id: 'ms', label: t.ms },
            { id: 'es', label: t.es }
          ].map((opt) => {
            const active = grade === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSwitchGrade(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                    : 'text-warm-muted hover:text-warm-ink border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <CountryPicker
          countries={countryEntries}
          selected={selectedCountries}
          onChange={(next) => {
            setSelectedCountries(next);
            setPage(1);
          }}
          totalCount={entries.length}
          lang={lang}
          className="w-full lg:w-56 shrink-0"
        />

        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="w-full h-10 pl-9 pr-8 rounded-xl border border-warm-border bg-warm-bg text-sm text-warm-ink placeholder:text-warm-muted focus:border-terra focus:outline-none transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
              aria-label={t.clear}
              className="w-7 h-7 rounded-md text-warm-muted hover:text-warm-ink flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* "Where Would I Place?" Placement Calculator */}
      <section className="rounded-2xl border border-warm-border bg-warm-surface p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-terra-text" aria-hidden="true" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
            {t.wherePlaceTitle}
          </h2>
        </div>

        <form onSubmit={handleCalculateSubmit} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2.5 items-end">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-warm-muted">{t.driver}</span>
            <input
              type="number"
              min="0"
              max="999"
              value={driverInput}
              onChange={(e) => setDriverInput(e.target.value)}
              placeholder="150"
              aria-label={t.driver}
              className="w-full h-10 px-3 rounded-xl border border-warm-border bg-warm-bg font-mono tabular-nums text-sm text-warm-ink focus:border-terra focus:outline-none"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-warm-muted">{t.auto}</span>
            <input
              type="number"
              min="0"
              max="999"
              value={progInput}
              onChange={(e) => setProgInput(e.target.value)}
              placeholder="120"
              aria-label={t.auto}
              className="w-full h-10 px-3 rounded-xl border border-warm-border bg-warm-bg font-mono tabular-nums text-sm text-warm-ink focus:border-terra focus:outline-none"
            />
          </label>

          <label className="space-y-1 col-span-2 sm:col-span-1">
            <span className="block text-[11px] font-medium text-warm-muted">{t.total}</span>
            <input
              type="text"
              readOnly
              value={draftTotal}
              placeholder="270"
              aria-label={t.total}
              className="w-full h-10 px-3 rounded-xl border border-warm-border bg-warm-subtle/60 font-mono tabular-nums text-sm font-semibold text-warm-ink"
            />
          </label>

          <button
            type="submit"
            disabled={entries.length === 0 || (driverInput === '' && progInput === '')}
            className="col-span-2 sm:col-span-1 h-10 px-4 rounded-xl bg-terra hover:bg-terra-hover text-white text-sm font-semibold transition-colors disabled:opacity-45"
          >
            {t.calculate}
          </button>
        </form>

        {placement && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="px-3 py-1 rounded-lg bg-terra text-white font-mono tabular-nums text-xs font-semibold">
              {t.total} {placement.total}
            </span>
            <span className="px-3 py-1 rounded-lg bg-warm-subtle border border-warm-border font-mono tabular-nums text-xs font-semibold text-warm-ink">
              {t.worldRankResult(placement.worldRank, placement.worldTotal)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-terra-soft border border-terra-border font-mono tabular-nums text-xs font-medium text-terra-text">
              {t.topPct(placement.worldPercentile)}
            </span>
            {placement.countryRank != null && (
              <span className="px-3 py-1 rounded-lg bg-warm-bg border border-warm-border font-mono tabular-nums text-xs font-semibold text-warm-ink">
                {selectedCountries.join(' + ')} #{placement.countryRank.toLocaleString()} /{' '}
                {placement.countryTotal.toLocaleString()}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-status-danger/40 bg-warm-surface p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-sm text-status-danger">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadStandings(grade, { forceRefresh: true })}
            className="px-3 py-1.5 rounded-lg border border-warm-border bg-warm-subtle text-xs font-medium text-warm-ink"
          >
            {t.retry}
          </button>
        </div>
      )}

      {/* Standings Card */}
      <section className="rounded-2xl border border-warm-border bg-warm-surface overflow-hidden">
        <header className="px-4 py-3 border-b border-warm-border bg-warm-subtle/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-xs text-warm-muted">
            <span className="font-mono tabular-nums font-semibold text-warm-ink">
              {filteredEntries.length > 0
                ? `${(pageStart + 1).toLocaleString()}–${Math.min(pageStart + PAGE_SIZE, filteredEntries.length).toLocaleString()} / ${filteredEntries.length.toLocaleString()}`
                : '0'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-status-partner inline-block" aria-hidden="true" />
              <span>{t.driver}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-terra inline-block" aria-hidden="true" />
              <span>{t.auto}</span>
            </span>
          </div>

          {totalPages > 1 && (
            <nav aria-label="Pages" className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label={t.prev}
                className="h-7 px-2.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.prev}</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label={t.next}
                className="h-7 px-2.5 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle text-xs font-medium text-warm-ink disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
              >
                <span className="hidden sm:inline">{t.next}</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </nav>
          )}
        </header>

        {loading ? (
          <div className="divide-y divide-warm-border animate-pulse" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="px-4 py-3 flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-warm-subtle" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-4 w-28 rounded bg-warm-subtle" />
                  <div className="h-3 w-48 rounded bg-warm-subtle" />
                </div>
                <div className="h-4 w-12 rounded bg-warm-subtle" />
              </div>
            ))}
          </div>
        ) : pageRows.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-warm-muted">{t.noResults}</p>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 bg-warm-subtle/60 border-b border-warm-border text-[11px] uppercase tracking-wider text-warm-muted">
                  <tr>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold w-16">{t.worldCol}</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold">{t.teamCol}</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">{t.total}</th>
                    <th scope="col" className="px-3.5 py-2.5 w-36 md:w-48">
                      <span className="sr-only">Split</span>
                    </th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">{t.driver}</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">{t.auto}</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold">{t.countryCol}</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold text-right">{t.compareCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-warm-border/70">
                  {pageRows.map((row) => {
                    const isCompared = compareSet.has(row.teamNumber);
                    const subText = [row.teamName !== row.teamNumber ? row.teamName : '', row.organization]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <tr key={`${row.rank}_${row.teamNumber}`} className="hover:bg-warm-subtle/40 transition-colors">
                        <td className="px-3.5 py-2.5">
                          <RankBadge rank={row.rank} />
                        </td>
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => onSelectTeamProfile?.(row.teamNumber)}
                            className="text-left group"
                          >
                            <div className="font-mono tabular-nums font-semibold text-warm-ink group-hover:text-terra-text transition-colors">
                              {row.teamNumber}
                            </div>
                            {subText && (
                              <div className="text-xs text-warm-muted truncate max-w-[230px]">
                                {subText}
                              </div>
                            )}
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-warm-ink">
                          {row.total}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <SplitBar
                            driver={row.driver}
                            programming={row.programming}
                            maxTotal={maxWorldTotal}
                          />
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-ink">
                          {row.driver}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-warm-ink">
                          {row.programming}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs text-warm-muted whitespace-nowrap">
                          {row.country || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleCompareTeam?.(row.teamNumber)}
                            aria-label={`Compare ${row.teamNumber}`}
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
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (zero horizontal scroll) */}
            <div className="sm:hidden divide-y divide-warm-border/80">
              {pageRows.map((row) => {
                const isCompared = compareSet.has(row.teamNumber);
                const subText = [row.teamName !== row.teamNumber ? row.teamName : '', row.organization]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div key={`${row.rank}_${row.teamNumber}`} className="p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <RankBadge rank={row.rank} />
                      <button
                        type="button"
                        onClick={() => onSelectTeamProfile?.(row.teamNumber)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="font-mono tabular-nums text-sm font-semibold text-warm-ink">
                          {row.teamNumber}
                        </div>
                        {subText && (
                          <div className="text-xs text-warm-muted truncate">{subText}</div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleCompareTeam?.(row.teamNumber)}
                        aria-label={`Compare ${row.teamNumber}`}
                        aria-pressed={isCompared}
                        className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors ${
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
                    </div>

                    <div className="flex items-baseline justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                        {t.total}
                      </span>
                      <span className="font-mono tabular-nums text-base font-bold text-warm-ink">
                        {row.total}
                      </span>
                    </div>

                    <SplitBar
                      driver={row.driver}
                      programming={row.programming}
                      maxTotal={maxWorldTotal}
                    />

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.driver}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-warm-ink">
                          {row.driver}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.auto}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-warm-ink">
                          {row.programming}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-warm-muted">
                          {t.countryCol}
                        </span>
                        <span className="text-warm-ink truncate block">{row.country || '—'}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Bottom Pagination */}
        {totalPages > 1 && (
          <footer className="px-4 py-3 border-t border-warm-border bg-warm-subtle/30 flex items-center justify-between text-xs">
            <span className="font-mono tabular-nums text-warm-muted">
              Page {page} / {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="h-8 px-3 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle font-medium text-warm-ink disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.prev}</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="h-8 px-3 rounded-lg border border-warm-border bg-warm-surface hover:bg-warm-subtle font-medium text-warm-ink disabled:opacity-40 inline-flex items-center gap-1"
              >
                <span>{t.next}</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </footer>
        )}
      </section>
    </div>
  );
}
