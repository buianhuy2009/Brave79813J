import React, { useEffect, useRef } from 'react';
import { X, BookOpen, ExternalLink, Download } from 'lucide-react';
import { GAME_INFO } from '../constants/rules';

const COPY = {
  en: {
    title: 'Level Up Quick Reference',
    subtitle: `Official VEX IQ Game Manual ${GAME_INFO.manualVersion} · ${GAME_INFO.season}`,
    scoringHeading: 'Scoring Values',
    maxPerfect: 'Max Perfect Score: 480 pts (6 × L4 + 32 × L3)',
    l4Note: 'Yellow only · max 6',
    anyColor: 'Red, Blue, Yellow',
    floorNote: 'In matching color zone',
    fieldHeading: 'Field & Match Rules',
    rules: [
      { label: 'Bean Bags', value: '38 total — 16 Red, 16 Blue, 6 Yellow' },
      { label: 'Match Duration', value: '60s match · 35s–25s Driver Switch (<GG11>)' },
      { label: 'Possession Limit', value: '1-Bag Possession Limit (<SG6>)' },
      { label: 'Robot Size', value: '11" × 20" × 15" starting & horizontal limit' }
    ],
    openPdf: 'Open Official PDF',
    downloadPdf: 'Download PDF',
    close: 'Close'
  },
  vi: {
    title: 'Tóm tắt luật Level Up',
    subtitle: `Sổ tay luật chính thức VEX IQ ${GAME_INFO.manualVersion} · ${GAME_INFO.season}`,
    scoringHeading: 'Bảng điểm theo tầng',
    maxPerfect: 'Điểm tối đa: 480 điểm (6 × L4 + 32 × L3)',
    l4Note: 'Chỉ túi vàng · tối đa 6',
    anyColor: 'Đỏ, Xanh, Vàng',
    floorNote: 'Trong vùng màu tương ứng',
    fieldHeading: 'Quy định sân & trận đấu',
    rules: [
      { label: 'Tổng túi hạt', value: '38 túi — 16 Đỏ, 16 Xanh, 6 Vàng' },
      { label: 'Thời lượng trận', value: '60 giây · Đổi người lái 35s–25s (<GG11>)' },
      { label: 'Giới hạn giữ túi', value: 'Tối đa 1 túi hạt cùng lúc (<SG6>)' },
      { label: 'Kích thước Robot', value: '11" × 20" × 15" lúc xuất phát & mở rộng ngang' }
    ],
    openPdf: 'Mở PDF chính thức',
    downloadPdf: 'Tải PDF',
    close: 'Đóng'
  }
};

export default function RulesModal({ isOpen, onClose, lang = 'en' }) {
  const c = COPY[lang] || COPY.en;
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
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
    return () => {
      if (dialog && dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleBackdropClick = (e) => {
    if (e.target === dialogRef.current) {
      onClose?.();
    }
  };

  const scoreRows = [
    { level: 'L4', pts: '16 pts', note: c.l4Note, highlight: true },
    { level: 'L3', pts: '12 pts', note: c.anyColor },
    { level: 'L2', pts: '6 pts', note: c.anyColor },
    { level: 'L1', pts: '3 pts', note: c.anyColor },
    { level: 'Floor', pts: '1 pt', note: c.floorNote }
  ];

  const dialogProps = { closedby: 'any' };

  return (
    <dialog
      ref={dialogRef}
      {...dialogProps}
      aria-labelledby="rules-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={handleBackdropClick}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-warm-surface text-warm-ink border border-warm-border shadow-2xl p-0 backdrop:bg-black/45 backdrop:backdrop-blur-[2px]"
    >
      <div className="p-5 sm:p-6 space-y-5 max-h-[85vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-warm-border pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-terra-soft border border-terra-border flex items-center justify-center text-terra-text flex-shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="rules-modal-title"
                className="font-serif text-xl font-semibold text-warm-ink leading-tight"
              >
                {c.title}
              </h2>
              <p className="text-xs text-warm-muted mt-0.5">{c.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={c.close}
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scoring Table */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
              {c.scoringHeading}
            </h3>
            <span className="text-xs font-mono text-terra-text font-medium">
              480 max
            </span>
          </div>

          <div className="rounded-xl border border-warm-border divide-y divide-warm-border overflow-hidden">
            {scoreRows.map((row) => (
              <div
                key={row.level}
                className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm ${
                  row.highlight ? 'bg-status-warn/10' : 'bg-warm-bg/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-serif font-semibold w-12 ${
                      row.highlight ? 'text-status-warn' : 'text-warm-ink'
                    }`}
                  >
                    {row.level}
                  </span>
                  <span className="text-xs text-warm-muted">{row.note}</span>
                </div>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    row.highlight ? 'text-status-warn' : 'text-warm-ink'
                  }`}
                >
                  {row.pts}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-warm-muted font-mono">{c.maxPerfect}</p>
        </div>

        {/* Field & Match Rules */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-warm-muted">
            {c.fieldHeading}
          </h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {c.rules.map((rule) => (
              <div
                key={rule.label}
                className="p-3 rounded-xl bg-warm-subtle/60 border border-warm-border"
              >
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-warm-muted">
                  {rule.label}
                </dt>
                <dd className="mt-1 text-xs text-warm-ink leading-relaxed">
                  {rule.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* PDF Actions */}
        <div className="pt-2 border-t border-warm-border flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/assets/LevelUp-2.1.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-terra hover:bg-terra-hover text-white transition-colors inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{c.openPdf}</span>
            </a>

            <a
              href="/assets/LevelUp-2.1.pdf"
              download="VEX-IQ-LevelUp-Manual-v2.1.pdf"
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{c.downloadPdf}</span>
            </a>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-warm-muted hover:text-warm-ink transition-colors"
          >
            {c.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
