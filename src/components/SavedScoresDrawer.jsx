import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Trash2,
  RotateCcw,
  Download,
  Upload,
  Clock,
  Bookmark,
  Check
} from 'lucide-react';
import {
  getSavedMatches,
  deleteSavedMatch,
  clearAllSavedMatches,
  calculateStats,
  saveMatch
} from '../utils/storage';

const COPY = {
  en: {
    title: 'Saved Scores',
    subtitle: 'Local runs stored on this device',
    runs: 'Runs',
    high: 'High',
    avg: 'Avg',
    all: 'All',
    teamwork: 'Teamwork',
    driving: 'Driver',
    auton: 'Auto',
    load: 'Load',
    delete: 'Delete',
    emptyTitle: 'No saved runs yet',
    emptySub: 'Score a run in the Calculator and click Save to keep it here.',
    exportJson: 'Export JSON',
    importJson: 'Import JSON',
    clearAll: 'Clear All',
    confirmClear: 'Confirm Clear?',
    cancel: 'Cancel',
    pts: 'pts',
    bags: 'bags',
    stop: 'Stop',
    importedMsg: (n) => `Imported ${n} run${n === 1 ? '' : 's'}.`,
    importError: 'Could not read JSON file.',
    close: 'Close'
  },
  vi: {
    title: 'Điểm đã lưu',
    subtitle: 'Các lượt chạy lưu cục bộ trên thiết bị này',
    runs: 'Lượt',
    high: 'Cao nhất',
    avg: 'Trung bình',
    all: 'Tất cả',
    teamwork: 'Teamwork',
    driving: 'Driver',
    auton: 'Auto',
    load: 'Nạp',
    delete: 'Xóa',
    emptyTitle: 'Chưa có lượt chạy nào',
    emptySub: 'Tính điểm ở Máy tính và bấm Lưu để lưu lại tại đây.',
    exportJson: 'Xuất JSON',
    importJson: 'Nhập JSON',
    clearAll: 'Xóa tất cả',
    confirmClear: 'Xác nhận xóa?',
    cancel: 'Hủy',
    pts: 'điểm',
    bags: 'túi',
    stop: 'Dừng',
    importedMsg: (n) => `Đã nhập ${n} lượt chạy.`,
    importError: 'Không thể đọc tệp JSON.',
    close: 'Đóng'
  }
};

function getCategoryLabel(type, c) {
  if (type === 'driving') return c.driving;
  if (type === 'auton') return c.auton;
  return c.teamwork;
}

function canLoadQuick(match) {
  if (!match || !match.details) return false;
  if (match.mode === 'quick') return true;
  return (
    typeof match.details.l4 === 'number' ||
    typeof match.details.l3 === 'number' ||
    typeof match.details.l2 === 'number' ||
    typeof match.details.l1 === 'number' ||
    typeof match.details.floor === 'number'
  );
}

export default function SavedScoresDrawer({
  isOpen,
  onClose,
  onLoadQuickState,
  lang = 'en'
}) {
  const c = COPY[lang] || COPY.en;
  const dialogRef = useRef(null);
  const fileInputRef = useRef(null);

  const [matches, setMatches] = useState([]);
  const [filter, setFilter] = useState('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const refresh = () => {
    setMatches(getSavedMatches());
  };

  useEffect(() => {
    if (!isOpen) return;
    refresh();
    setConfirmClear(false);
    setStatusMsg('');

    const dialog = dialogRef.current;
    if (dialog) {
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute('open', '');
          }
        }
      } else {
        dialog.setAttribute('open', '');
      }
    }

    const onStorageChange = () => refresh();
    window.addEventListener('vexiq_storage_change', onStorageChange);
    return () => {
      window.removeEventListener('vexiq_storage_change', onStorageChange);
      if (dialog && dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const stats = calculateStats(matches);
  const filteredMatches =
    filter === 'all'
      ? matches
      : matches.filter((m) => (m.matchType || 'teamwork') === filter);

  const handleBackdropClick = (e) => {
    if (e.target === dialogRef.current) {
      onClose?.();
    }
  };

  const handleDelete = (id) => {
    deleteSavedMatch(id);
    refresh();
  };

  const handleClearAll = () => {
    clearAllSavedMatches();
    setConfirmClear(false);
    refresh();
  };

  const handleLoad = (match) => {
    if (!onLoadQuickState || !match?.details) return;
    onLoadQuickState(
      {
        l4: Number(match.details.l4) || 0,
        l3: Number(match.details.l3) || 0,
        l2: Number(match.details.l2) || 0,
        l1: Number(match.details.l1) || 0,
        floor: Number(match.details.floor) || 0
      },
      match
    );
    onClose?.();
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(matches, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vexiq-levelup-scores-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        const list = Array.isArray(parsed) ? parsed : [];
        let imported = 0;
        for (let i = list.length - 1; i >= 0; i--) {
          const item = list[i];
          if (item && typeof item === 'object') {
            saveMatch(item);
            imported += 1;
          }
        }
        refresh();
        setStatusMsg(c.importedMsg(imported));
      } catch {
        setStatusMsg(c.importError);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const dialogProps = { closedby: 'any' };

  return (
    <dialog
      ref={dialogRef}
      {...dialogProps}
      aria-labelledby="saved-scores-drawer-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={handleBackdropClick}
      className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-md bg-warm-surface text-warm-ink border-l border-warm-border shadow-2xl p-0 backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex flex-col h-full">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-warm-border">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-terra-soft border border-terra-border flex items-center justify-center text-terra-text">
              <Bookmark className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="saved-scores-drawer-title"
                className="font-serif text-lg font-semibold text-warm-ink leading-tight"
              >
                {c.title}
              </h2>
              <p className="text-xs text-warm-muted">{c.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.close}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact 3-Stat Strip */}
        <div className="grid grid-cols-3 divide-x divide-warm-border border-b border-warm-border bg-warm-subtle/50">
          <div className="px-4 py-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-warm-muted font-medium">
              {c.runs}
            </div>
            <div className="font-mono text-lg font-bold tabular-nums text-warm-ink mt-0.5">
              {stats.totalMatches}
            </div>
          </div>
          <div className="px-4 py-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-warm-muted font-medium">
              {c.high}
            </div>
            <div className="font-mono text-lg font-bold tabular-nums text-terra-text mt-0.5">
              {stats.highScore}
            </div>
          </div>
          <div className="px-4 py-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-warm-muted font-medium">
              {c.avg}
            </div>
            <div className="font-mono text-lg font-bold tabular-nums text-warm-ink mt-0.5">
              {stats.avgScore}
            </div>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 px-5 py-3 border-b border-warm-border overflow-x-auto">
          {[
            { id: 'all', label: c.all },
            { id: 'teamwork', label: c.teamwork },
            { id: 'driving', label: c.driving },
            { id: 'auton', label: c.auton }
          ].map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-terra text-white'
                    : 'bg-warm-subtle text-warm-muted hover:text-warm-ink'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Status Message */}
        {statusMsg && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-terra-soft border border-terra-border text-xs text-terra-text flex items-center gap-2">
            <Check className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Saved Matches List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
          {filteredMatches.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-warm-ink">{c.emptyTitle}</p>
              <p className="text-xs text-warm-muted max-w-[260px] mx-auto">
                {c.emptySub}
              </p>
            </div>
          ) : (
            filteredMatches.map((match) => (
              <div
                key={match.id}
                className="p-3.5 rounded-xl bg-warm-bg border border-warm-border flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-mono text-2xl font-bold tabular-nums text-warm-ink">
                      {match.score}
                    </span>
                    <span className="text-xs text-warm-muted">{c.pts}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                      {getCategoryLabel(match.matchType, c)}
                    </span>
                    {match.skillsStopTime > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium text-status-warn bg-warm-surface border border-warm-border">
                        <Clock className="w-3 h-3" />
                        {match.skillsStopTime}s
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-warm-muted font-mono">
                    <span>{match.matchDate || match.dateStr}</span>
                    <span>•</span>
                    <span>
                      {match.totalBags} {c.bags}
                    </span>
                    {match.teamName && match.teamName !== 'My Robot' && (
                      <>
                        <span>•</span>
                        <span className="font-sans truncate text-warm-ink">
                          {match.teamName}
                        </span>
                      </>
                    )}
                  </div>
                  {match.matchNotes && (
                    <p className="mt-1.5 text-xs text-warm-muted line-clamp-2">
                      {match.matchNotes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  {canLoadQuick(match) && (
                    <button
                      type="button"
                      onClick={() => handleLoad(match)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-warm-surface border border-warm-border text-warm-ink hover:border-terra-border hover:bg-terra-soft hover:text-terra-text transition-colors inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{c.load}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(match.id)}
                    aria-label={`${c.delete} ${match.score}`}
                    className="p-1.5 rounded-lg text-warm-muted hover:text-status-danger hover:bg-warm-subtle transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer: Quiet Backup & Clear Controls */}
        <div className="px-5 py-3.5 border-t border-warm-border bg-warm-subtle/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportJson}
              disabled={matches.length === 0}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-warm-muted hover:text-warm-ink hover:bg-warm-subtle disabled:opacity-40 transition-colors inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{c.exportJson}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{c.importJson}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>

          {matches.length > 0 && (
            <div className="flex items-center gap-1.5">
              {confirmClear ? (
                <>
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-status-danger hover:opacity-90 transition-opacity"
                  >
                    {c.confirmClear}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1.5 rounded-lg text-xs text-warm-muted hover:text-warm-ink"
                  >
                    {c.cancel}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-warm-muted hover:text-status-danger transition-colors"
                >
                  {c.clearAll}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
