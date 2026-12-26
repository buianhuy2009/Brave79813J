import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  Copy,
  Check,
  AlertTriangle,
  Clock,
  Plus,
  Minus,
  X,
  Bookmark,
  Save,
  Sparkles
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  GAME_INFO,
  INITIAL_QUICK_STATE,
  calculateQuickScore
} from '../constants/rules';
import { saveMatch, getSavedMatches } from '../utils/storage';
import SavedScoresDrawer from './SavedScoresDrawer';

const COPY = {
  en: {
    scoreLabel: 'Total Score',
    pts: 'pts',
    pt: 'pt',
    bags: 'bags',
    stopTime: 'Stop Time',
    clearStopTime: 'Clear stop time',
    over38: `Warning: Maximum ${GAME_INFO.maxBags.total} Bean Bags on the field.`,
    reset: 'Reset',
    copy: 'Copy',
    copied: 'Copied!',
    maxPreset: 'Max (480)',
    save: 'Save',
    savedBtn: 'Saved',
    savedToast: 'Score saved.',
    newHighToast: 'New personal high score saved!',
    teamwork: 'Teamwork',
    driving: 'Driver',
    auton: 'Auto',
    notePlaceholder: 'Optional team # or note...',
    confirmSave: 'Confirm Save',
    cancel: 'Cancel',
    yellowOnly: 'Yellow only · max 6',
    l4Label: 'L4',
    l3Label: 'L3',
    l2Label: 'L2',
    l1Label: 'L1',
    floorLabel: 'Floor',
    decrease: 'Decrease',
    increase: 'Increase'
  },
  vi: {
    scoreLabel: 'Tổng điểm',
    pts: 'điểm',
    pt: 'điểm',
    bags: 'túi',
    stopTime: 'Thời gian dừng',
    clearStopTime: 'Xóa thời gian dừng',
    over38: `Cảnh báo: Trên sân chỉ có tối đa ${GAME_INFO.maxBags.total} túi hạt.`,
    reset: 'Đặt lại',
    copy: 'Sao chép',
    copied: 'Đã chép!',
    maxPreset: 'Tối đa (480)',
    save: 'Lưu',
    savedBtn: 'Đã lưu',
    savedToast: 'Đã lưu điểm.',
    newHighToast: 'Đã lưu kỷ lục cá nhân mới!',
    teamwork: 'Teamwork',
    driving: 'Driver',
    auton: 'Auto',
    notePlaceholder: 'Số đội hoặc ghi chú (tùy chọn)...',
    confirmSave: 'Xác nhận lưu',
    cancel: 'Hủy',
    yellowOnly: 'Chỉ túi vàng · tối đa 6',
    l4Label: 'L4',
    l3Label: 'L3',
    l2Label: 'L2',
    l1Label: 'L1',
    floorLabel: 'Sàn',
    decrease: 'Giảm',
    increase: 'Tăng'
  }
};

export default function ScoreCalculator({
  skillsStopTime = 0,
  setSkillsStopTime,
  lang = 'en'
}) {
  const c = COPY[lang] || COPY.en;

  const [quickState, setQuickState] = useState(INITIAL_QUICK_STATE);
  const [copied, setCopied] = useState(false);

  // Compact inline save bar state
  const [isSaveBarOpen, setIsSaveBarOpen] = useState(false);
  const [matchType, setMatchType] = useState('teamwork');
  const [note, setNote] = useState('');
  const [saveFeedback, setSaveFeedback] = useState('');

  // Saved Scores Drawer state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [savedCount, setSavedCount] = useState(() => getSavedMatches().length);

  useEffect(() => {
    const syncCount = () => setSavedCount(getSavedMatches().length);
    syncCount();
    window.addEventListener('vexiq_storage_change', syncCount);
    return () => window.removeEventListener('vexiq_storage_change', syncCount);
  }, []);

  const result = calculateQuickScore(quickState);
  const totalPoints = result.totalPoints;
  const totalBags = result.totalBags;
  const isOverLimit = totalBags > GAME_INFO.maxBags.total;

  const updateLevel = (key, delta, max) => {
    setQuickState((prev) => {
      const next = Math.max(0, (prev[key] || 0) + delta);
      const clamped = typeof max === 'number' ? Math.min(max, next) : next;
      return { ...prev, [key]: clamped };
    });
  };

  const handleReset = () => {
    setQuickState(INITIAL_QUICK_STATE);
    if (typeof setSkillsStopTime === 'function') {
      setSkillsStopTime(0);
    }
    setSaveFeedback('');
  };

  const handleMaxPreset = () => {
    setQuickState({
      ...INITIAL_QUICK_STATE,
      l3: 32,
      l4: 6
    });
  };

  const handleCopy = () => {
    const lines = [
      `${GAME_INFO.name} (${GAME_INFO.season})`,
      `Total: ${totalPoints} pts (${totalBags}/${GAME_INFO.maxBags.total} bags)`,
      skillsStopTime > 0 ? `Stop Time: ${skillsStopTime}s` : null,
      `L4 (16): ${quickState.l4} = ${quickState.l4 * 16} pts`,
      `L3 (12): ${quickState.l3} = ${quickState.l3 * 12} pts`,
      `L2 (6): ${quickState.l2} = ${quickState.l2 * 6} pts`,
      `L1 (3): ${quickState.l1} = ${quickState.l1 * 3} pts`,
      `Floor (1): ${quickState.floor} = ${quickState.floor * 1} pts`
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(lines).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleConfirmSave = (e) => {
    e.preventDefault();
    const existing = getSavedMatches();
    const prevHigh = existing.reduce((max, m) => Math.max(max, Number(m.score) || 0), 0);

    saveMatch({
      score: totalPoints,
      totalBags,
      matchType,
      matchNotes: note.trim(),
      skillsStopTime: Number(skillsStopTime) || 0,
      mode: 'quick',
      details: {
        l4: quickState.l4,
        l3: quickState.l3,
        l2: quickState.l2,
        l1: quickState.l1,
        floor: quickState.floor
      },
      breakdown: result
    });

    const isNewHigh = totalPoints > 0 && totalPoints > prevHigh;
    if (isNewHigh) {
      try {
        confetti({
          particleCount: 55,
          spread: 60,
          origin: { y: 0.65 },
          colors: ['#D97757', '#E0A44A', '#2E7D5B']
        });
      } catch {
        // Ignore in headless/test environments
      }
    }

    setSavedCount(getSavedMatches().length);
    setNote('');
    setIsSaveBarOpen(false);
    setSaveFeedback(isNewHigh ? c.newHighToast : c.savedToast);
    setTimeout(() => setSaveFeedback(''), 3000);
  };

  const handleLoadQuickState = (loadedQuick, match) => {
    setQuickState({
      ...INITIAL_QUICK_STATE,
      l4: loadedQuick.l4 || 0,
      l3: loadedQuick.l3 || 0,
      l2: loadedQuick.l2 || 0,
      l1: loadedQuick.l1 || 0,
      floor: loadedQuick.floor || 0
    });
    if (typeof setSkillsStopTime === 'function' && match?.skillsStopTime !== undefined) {
      setSkillsStopTime(Number(match.skillsStopTime) || 0);
    }
  };

  const levels = [
    {
      key: 'l4',
      label: c.l4Label,
      pts: GAME_INFO.pointValues.l4,
      sub: c.yellowOnly,
      max: GAME_INFO.maxBags.yellow,
      isL4: true
    },
    {
      key: 'l3',
      label: c.l3Label,
      pts: GAME_INFO.pointValues.l3
    },
    {
      key: 'l2',
      label: c.l2Label,
      pts: GAME_INFO.pointValues.l2
    },
    {
      key: 'l1',
      label: c.l1Label,
      pts: GAME_INFO.pointValues.l1
    },
    {
      key: 'floor',
      label: c.floorLabel,
      pts: GAME_INFO.pointValues.floor
    }
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Warm Editorial Hero Score Card */}
      <section className="bg-warm-surface border border-warm-border rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-warm-muted">
              {c.scoreLabel}
            </p>
            <div className="mt-1 flex items-baseline gap-2.5">
              <span
                data-testid="total-score"
                className="text-6xl sm:text-7xl font-mono font-bold tabular-nums tracking-tight text-warm-ink leading-none"
              >
                {totalPoints}
              </span>
              <span className="text-lg font-medium text-warm-muted">{c.pts}</span>
            </div>

            {/* Meta Pills: Bag Counter + Optional Stop Time */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span
                data-testid="bag-counter"
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-medium border ${
                  isOverLimit
                    ? 'bg-status-danger/10 text-status-danger border-status-danger/30'
                    : 'bg-warm-subtle text-warm-muted border-warm-border'
                }`}
              >
                {totalBags} / {GAME_INFO.maxBags.total} {c.bags}
              </span>

              {skillsStopTime > 0 && (
                <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-xs font-mono font-medium text-status-warn bg-status-warn/10 border border-status-warn/30">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {c.stopTime}: {skillsStopTime}s
                  </span>
                  {typeof setSkillsStopTime === 'function' && (
                    <button
                      type="button"
                      onClick={() => setSkillsStopTime(0)}
                      aria-label={c.clearStopTime}
                      className="p-0.5 rounded-full hover:bg-status-warn/20 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              )}
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              disabled={totalPoints === 0 && totalBags === 0 && skillsStopTime === 0}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-medium bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border hover:text-terra-text disabled:opacity-40 transition-colors inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{c.reset}</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-medium bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center gap-1.5"
            >
              {copied ? (
                <Check className="w-4 h-4 text-status-live" />
              ) : (
                <Copy className="w-4 h-4 text-warm-muted" />
              )}
              <span>{copied ? c.copied : c.copy}</span>
            </button>

            <button
              type="button"
              onClick={handleMaxPreset}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-mono font-medium text-warm-muted hover:text-terra-text hover:bg-terra-soft border border-transparent hover:border-terra-border transition-colors inline-flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{c.maxPreset}</span>
            </button>
          </div>
        </div>

        {/* Quiet Secondary Row: Save + Saved (N) */}
        <div className="mt-5 pt-4 border-t border-warm-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSaveBarOpen((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5 ${
                isSaveBarOpen
                  ? 'bg-terra text-white border-terra'
                  : 'bg-transparent text-warm-muted border-warm-border hover:text-warm-ink hover:bg-warm-subtle'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{c.save}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-warm-muted border border-warm-border hover:text-warm-ink hover:bg-warm-subtle transition-colors inline-flex items-center gap-1.5"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>
                {c.savedBtn} ({savedCount})
              </span>
            </button>
          </div>

          {saveFeedback && (
            <span className="text-xs font-medium text-status-live inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              {saveFeedback}
            </span>
          )}
        </div>

        {/* Over-38 Warning Banner */}
        {isOverLimit && (
          <div
            role="alert"
            className="mt-4 px-3.5 py-2.5 rounded-xl bg-status-danger/10 border border-status-danger/30 text-status-danger text-xs font-medium flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{c.over38}</span>
          </div>
        )}
      </section>

      {/* Compact Inline Save Bar */}
      {isSaveBarOpen && (
        <form
          onSubmit={handleConfirmSave}
          className="bg-warm-surface border border-terra-border rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <div className="inline-flex rounded-xl bg-warm-subtle p-1 border border-warm-border flex-shrink-0">
            {[
              { id: 'teamwork', label: c.teamwork },
              { id: 'driving', label: c.driving },
              { id: 'auton', label: c.auton }
            ].map((type) => (
              <button
                key={type.id}
                type="button"
                onClick={() => setMatchType(type.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  matchType === type.id
                    ? 'bg-warm-surface text-warm-ink shadow-sm'
                    : 'text-warm-muted hover:text-warm-ink'
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={c.notePlaceholder}
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-warm-bg border border-warm-border text-sm text-warm-ink placeholder:text-warm-muted focus:outline-none focus:border-terra"
          />

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-terra hover:bg-terra-hover text-white transition-colors"
            >
              {c.confirmSave}
            </button>
            <button
              type="button"
              onClick={() => setIsSaveBarOpen(false)}
              className="px-2.5 py-2 rounded-xl text-xs font-medium text-warm-muted hover:text-warm-ink transition-colors"
            >
              {c.cancel}
            </button>
          </div>
        </form>
      )}

      {/* 5 Quick Level Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {levels.map((item) => {
          const count = quickState[item.key] || 0;
          const subtotal = count * item.pts;
          const atMin = count <= 0;
          const atMax = typeof item.max === 'number' && count >= item.max;

          return (
            <div
              key={item.key}
              data-level={item.key}
              className={`bg-warm-surface rounded-2xl p-4 flex flex-col justify-between text-center border transition-colors ${
                item.isL4
                  ? 'border-status-warn/60 col-span-2 sm:col-span-1'
                  : 'border-warm-border'
              }`}
            >
              <div>
                <div className="flex items-center justify-center gap-1.5">
                  <span
                    className={`font-serif text-base font-semibold ${
                      item.isL4 ? 'text-status-warn' : 'text-warm-ink'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-xs text-warm-muted">
                  {item.pts} {item.pts === 1 ? c.pt : c.pts}
                </div>
                {item.sub && (
                  <div className="mt-1 text-[10px] font-medium text-status-warn">
                    {item.sub}
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="font-mono text-xs tabular-nums text-warm-muted">
                  {subtotal} {c.pts}
                </div>

                <div className="flex items-center justify-between gap-1 bg-warm-subtle p-1 rounded-xl border border-warm-border">
                  <button
                    type="button"
                    onClick={() => updateLevel(item.key, -1, item.max)}
                    disabled={atMin}
                    aria-label={`${c.decrease} ${item.label}`}
                    className="min-h-[44px] min-w-[44px] sm:min-w-[36px] flex items-center justify-center rounded-lg bg-warm-surface text-warm-ink border border-warm-border hover:border-terra-border disabled:opacity-35 active:scale-95 transition-all"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <span
                    data-testid={`count-${item.key}`}
                    className={`flex-1 font-mono text-lg font-bold tabular-nums ${
                      item.isL4 ? 'text-status-warn' : 'text-warm-ink'
                    }`}
                  >
                    {count}
                  </span>

                  <button
                    type="button"
                    onClick={() => updateLevel(item.key, 1, item.max)}
                    disabled={atMax}
                    aria-label={`${c.increase} ${item.label}`}
                    className="min-h-[44px] min-w-[44px] sm:min-w-[36px] flex items-center justify-center rounded-lg bg-terra hover:bg-terra-hover text-white disabled:opacity-35 active:scale-95 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Saved Scores Slide-Over Drawer */}
      <SavedScoresDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onLoadQuickState={handleLoadQuickState}
        lang={lang}
      />
    </div>
  );
}
