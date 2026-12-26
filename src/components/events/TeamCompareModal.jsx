import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Plus, Scale, X } from 'lucide-react';
import { normalizeEventSkills, resolveTeamNumber } from '../../utils/viqrc';
import { translations } from '../../constants/translations';

const MAX_COMPARE_TEAMS = 3;

function normalizeInitialTeams(initialTeams) {
  const unique = [];
  for (const raw of Array.isArray(initialTeams) ? initialTeams : []) {
    const clean = String(raw || '').trim().toUpperCase();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
    if (unique.length >= MAX_COMPARE_TEAMS) break;
  }
  return unique;
}

export default function TeamCompareModal({
  isOpen = false,
  onClose,
  initialTeams = [],
  teams = [],
  rankings = [],
  skills = [],
  matches = [],
  oprMap = {},
  onSelectTeam,
  lang = 'en',
}) {
  const t = translations[lang] || translations.en;
  const dialogRef = useRef(null);
  const titleId = useId();
  const prevOpenRef = useRef(false);

  const [selected, setSelected] = useState(() => normalizeInitialTeams(initialTeams));
  const [pickerValue, setPickerValue] = useState('');

  // Sync native <dialog> open/close state and seed initialTeams on open transition only
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const justOpened = isOpen && !prevOpenRef.current;
    prevOpenRef.current = isOpen;

    if (isOpen) {
      if (justOpened) {
        setSelected(normalizeInitialTeams(initialTeams));
        setPickerValue('');
      }
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isOpen, initialTeams]);

  const allTeamOptions = useMemo(() => {
    const map = new Map();

    for (const tm of Array.isArray(teams) ? teams : []) {
      const num = resolveTeamNumber(tm);
      if (num) map.set(num, tm.team_name || tm.name || '');
    }
    for (const r of Array.isArray(rankings) ? rankings : []) {
      const num = resolveTeamNumber(r?.team, r);
      if (num && !map.has(num)) map.set(num, r?.team?.team_name || '');
    }
    for (const s of Array.isArray(skills) ? skills : []) {
      const num = resolveTeamNumber(s?.team, s);
      if (num && !map.has(num)) map.set(num, '');
    }
    for (const m of Array.isArray(matches) ? matches : []) {
      const alliances = Array.isArray(m?.alliances) ? m.alliances : [];
      for (const a of alliances) {
        for (const entry of Array.isArray(a?.teams) ? a.teams : []) {
          const num = resolveTeamNumber(entry?.team || entry, entry);
          if (num && !map.has(num)) map.set(num, '');
        }
      }
    }

    return Array.from(map.entries())
      .map(([number, name]) => ({ number, name }))
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
  }, [teams, rankings, skills, matches]);

  const rankingsByTeam = useMemo(() => {
    const map = new Map();
    for (const r of Array.isArray(rankings) ? rankings : []) {
      const num = resolveTeamNumber(r?.team, r);
      if (num) map.set(num, r);
    }
    return map;
  }, [rankings]);

  const skillsByTeam = useMemo(() => {
    const map = new Map();
    for (const row of normalizeEventSkills(skills, teams)) {
      map.set(row.teamNumber, row);
    }
    return map;
  }, [skills, teams]);

  const teamNamesByNumber = useMemo(() => {
    const map = new Map();
    for (const opt of allTeamOptions) {
      map.set(opt.number, opt.name);
    }
    return map;
  }, [allTeamOptions]);

  const availableToAdd = useMemo(() => {
    const picked = new Set(selected);
    return allTeamOptions.filter((opt) => !picked.has(opt.number));
  }, [allTeamOptions, selected]);

  const handleAddTeam = (teamNum) => {
    const clean = String(teamNum || pickerValue || '').trim().toUpperCase();
    if (!clean || selected.includes(clean) || selected.length >= MAX_COMPARE_TEAMS) return;
    setSelected((prev) => [...prev, clean]);
    setPickerValue('');
  };

  const handleRemoveTeam = (teamNum) => {
    setSelected((prev) => prev.filter((item) => item !== teamNum));
  };

  const metricsData = useMemo(() => {
    const perTeam = selected.map((teamNumber) => {
      const r = rankingsByTeam.get(teamNumber) || null;
      const s = skillsByTeam.get(teamNumber) || null;
      const oprVal = oprMap?.[teamNumber];

      return {
        teamNumber,
        name: teamNamesByNumber.get(teamNumber) || '',
        rank: typeof r?.rank === 'number' ? r.rank : null,
        avg: typeof r?.average_points === 'number' && Number.isFinite(r.average_points) ? r.average_points : null,
        high: typeof r?.high_score === 'number' && Number.isFinite(r.high_score) ? r.high_score : null,
        opr: typeof oprVal === 'number' && Number.isFinite(oprVal) ? oprVal : null,
        driver: s ? s.driverScore : null,
        auto: s ? s.progScore : null,
        totalSkills: s ? s.totalScore : null,
      };
    });

    const rows = [
      { key: 'rank', label: lang === 'vi' ? 'Hạng bảng' : 'Division Rank', better: 'min', format: (v) => `#${v}` },
      { key: 'avg', label: lang === 'vi' ? 'Điểm TB trận' : 'Avg Match Score', better: 'max', format: (v) => v.toFixed(1) },
      { key: 'high', label: t.highScore, better: 'max', format: (v) => String(v) },
      { key: 'opr', label: lang === 'vi' ? 'OPR hợp tác' : 'Cooperative OPR', better: 'max', format: (v) => v.toFixed(1) },
      { key: 'driver', label: `${t.driverScore} Skills`, better: 'max', format: (v) => String(v) },
      { key: 'auto', label: `${t.autoScore} Skills`, better: 'max', format: (v) => String(v) },
      { key: 'totalSkills', label: `${t.totalScore} Skills`, better: 'max', format: (v) => String(v) },
    ];

    return { perTeam, rows };
  }, [selected, rankingsByTeam, skillsByTeam, oprMap, teamNamesByNumber, lang, t]);

  const handleBackdropPointerDown = (e) => {
    if (e.target === dialogRef.current) {
      const rect = dialogRef.current.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) {
        onClose?.();
      }
    }
  };

  const handleDialogClick = (e) => {
    if (e.target === dialogRef.current) {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={() => onClose?.()}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onPointerDown={handleBackdropPointerDown}
      onClick={handleDialogClick}
      className="max-w-3xl w-[calc(100%-2rem)] max-h-[90vh] p-0 bg-warm-surface text-warm-ink border border-warm-border rounded-2xl shadow-xl overflow-hidden"
    >
      <div className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <header className="px-5 py-4 border-b border-warm-border flex items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-terra-text" aria-hidden="true" />
            <h2 id={titleId} className="font-serif text-lg font-medium text-warm-ink">
              {t.compareTeams}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label={t.close}
            className="p-2 rounded-lg text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-5">
          {/* Team picker */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {selected.map((num) => (
                <span
                  key={num}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-terra-soft text-terra-text border border-terra-border font-mono tabular-nums text-xs font-medium"
                >
                  <span>{num}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTeam(num)}
                    aria-label={`${t.removeTeam} ${num}`}
                    className="p-0.5 rounded-full hover:bg-terra/15 transition-colors"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              {selected.length === 0 && (
                <span className="text-xs text-warm-muted">
                  {lang === 'vi'
                    ? 'Chọn 2–3 đội để so sánh chỉ số giải đấu'
                    : 'Select 2–3 teams to compare real event stats'}
                </span>
              )}
            </div>

            {selected.length < MAX_COMPARE_TEAMS && availableToAdd.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={pickerValue}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPickerValue(val);
                    if (val) handleAddTeam(val);
                  }}
                  aria-label={t.addTeam}
                  className="px-3 py-1.5 rounded-lg bg-warm-bg border border-warm-border text-xs font-mono text-warm-ink focus:border-terra focus:outline-none max-w-[200px]"
                >
                  <option value="">+ {t.addTeam}...</option>
                  {availableToAdd.map((opt) => (
                    <option key={opt.number} value={opt.number}>
                      {opt.number}
                      {opt.name && opt.name !== opt.number ? ` — ${opt.name}` : ''}
                    </option>
                  ))}
                </select>
                {pickerValue && (
                  <button
                    type="button"
                    onClick={() => handleAddTeam(pickerValue)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-terra text-white text-xs font-medium hover:bg-terra-hover transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.addTeam}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Comparison Table */}
          {selected.length < 2 ? (
            <div className="py-10 px-4 text-center rounded-xl border border-warm-border bg-warm-bg">
              <p className="text-sm text-warm-muted">
                {lang === 'vi'
                  ? 'Hãy chọn ít nhất 2 đội từ danh sách trên để bắt đầu so sánh.'
                  : 'Choose at least 2 teams above to compare side-by-side.'}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-warm-border bg-warm-bg overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-warm-subtle border-b border-warm-border">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-xs font-medium text-warm-muted">
                      {lang === 'vi' ? 'Chỉ số' : 'Metric'}
                    </th>
                    {metricsData.perTeam.map((tm) => (
                      <th
                        key={tm.teamNumber}
                        scope="col"
                        className="px-4 py-3 text-right whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTeam?.(tm.teamNumber)}
                          className="text-right group"
                        >
                          <div className="font-mono tabular-nums text-sm font-semibold text-warm-ink group-hover:text-terra-text transition-colors">
                            {tm.teamNumber}
                          </div>
                          {tm.name && tm.name !== tm.teamNumber && (
                            <div className="text-[11px] font-normal text-warm-muted truncate max-w-[140px]">
                              {tm.name}
                            </div>
                          )}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-warm-border/70">
                  {metricsData.rows.map((row) => {
                    const numericValues = metricsData.perTeam
                      .map((tm) => tm[row.key])
                      .filter((v) => typeof v === 'number' && Number.isFinite(v));

                    const bestValue =
                      numericValues.length >= 2
                        ? row.better === 'min'
                          ? Math.min(...numericValues)
                          : Math.max(...numericValues)
                        : null;

                    return (
                      <tr key={row.key} className="hover:bg-warm-subtle/40 transition-colors">
                        <td className="px-4 py-2.5 text-xs font-medium text-warm-muted whitespace-nowrap">
                          {row.label}
                        </td>
                        {metricsData.perTeam.map((tm) => {
                          const val = tm[row.key];
                          const hasVal = typeof val === 'number' && Number.isFinite(val);
                          const isBest = hasVal && bestValue !== null && val === bestValue;
                          return (
                            <td
                              key={`${row.key}_${tm.teamNumber}`}
                              className={`px-4 py-2.5 text-right font-mono tabular-nums text-sm ${
                                isBest
                                  ? 'text-terra-text font-semibold'
                                  : hasVal
                                    ? 'text-warm-ink'
                                    : 'text-warm-muted/60'
                              }`}
                            >
                              {hasVal ? row.format(val) : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
