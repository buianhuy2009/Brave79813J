import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Globe, Search, X } from 'lucide-react';

const COPY = {
  en: {
    allCountries: 'All Countries',
    searchCountry: 'Search country...',
    noMatch: 'No matching countries',
    clear: 'Clear',
    done: 'Done',
    selectedCount: (n) => `${n} countries`
  },
  vi: {
    allCountries: 'Tất cả quốc gia',
    searchCountry: 'Tìm quốc gia...',
    noMatch: 'Không tìm thấy quốc gia',
    clear: 'Xóa',
    done: 'Xong',
    selectedCount: (n) => `${n} quốc gia`
  }
};

export default function CountryPicker({
  countries = [],
  selected = [],
  onChange,
  totalCount = null,
  lang = 'en',
  className = ''
}) {
  const t = COPY[lang] || COPY.en;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  // Ensure strictly alphabetical order with zero regional pinning
  const sortedCountries = useMemo(() => {
    return [...(Array.isArray(countries) ? countries : [])].sort((a, b) =>
      String(a[0]).localeCompare(String(b[0]))
    );
  }, [countries]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedCountries;
    return sortedCountries.filter(([name]) => name.toLowerCase().includes(q));
  }, [sortedCountries, query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleToggle = (country) => {
    if (selectedSet.has(country)) {
      onChange?.(selected.filter((c) => c !== country));
    } else {
      onChange?.([...selected, country]);
    }
  };

  const buttonLabel = useMemo(() => {
    if (selected.length === 0) return t.allCountries;
    if (selected.length === 1) return selected[0];
    if (selected.length === 2) return `${selected[0]}, ${selected[1]}`;
    return t.selectedCount(selected.length);
  }, [selected, t]);

  const isActive = selected.length > 0;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t.allCountries}
        className={`w-full h-10 px-3 rounded-xl border text-sm flex items-center justify-between gap-2 transition-colors ${
          isActive
            ? 'bg-terra-soft border-terra-border text-terra-text font-medium'
            : 'bg-warm-bg border-warm-border text-warm-ink hover:bg-warm-subtle/60'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Globe className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
          <span className="truncate">{buttonLabel}</span>
          {!isActive && totalCount != null && totalCount > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-warm-muted shrink-0">
              {totalCount.toLocaleString()}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t.allCountries}
          className="absolute right-0 sm:left-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] z-40 rounded-2xl border border-warm-border bg-warm-surface shadow-xl overflow-hidden"
        >
          {/* Search box */}
          <div className="p-2.5 border-b border-warm-border bg-warm-subtle/30">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-warm-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchCountry}
                aria-label={t.searchCountry}
                className="w-full h-8 pl-8 pr-7 rounded-lg border border-warm-border bg-warm-surface text-xs text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t.clear}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-warm-muted hover:text-warm-ink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Alphabetical Country Checkbox List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-warm-border/40 py-1">
            {filteredCountries.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-warm-muted">{t.noMatch}</p>
            ) : (
              filteredCountries.map(([country, count]) => {
                const checked = selectedSet.has(country);
                return (
                  <label
                    key={country}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                      checked ? 'bg-terra-soft/55 text-warm-ink font-medium' : 'hover:bg-warm-subtle/50 text-warm-ink'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggle(country)}
                        className="w-3.5 h-3.5 rounded border-warm-border accent-terra cursor-pointer shrink-0"
                      />
                      <span className="truncate">{country}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-warm-muted shrink-0">
                      {count.toLocaleString()}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-3 py-2 border-t border-warm-border bg-warm-subtle/30 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onChange?.([]);
                setQuery('');
              }}
              disabled={selected.length === 0}
              className="text-xs font-medium text-warm-muted hover:text-warm-ink disabled:opacity-40 transition-colors"
            >
              {t.clear}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1 rounded-lg bg-terra hover:bg-terra-hover text-white text-xs font-semibold transition-colors"
            >
              {t.done}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
