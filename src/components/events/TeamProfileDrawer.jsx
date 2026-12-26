import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  Building2,
  MapPin,
  Scale,
  Star,
  X,
} from 'lucide-react';
import {
  extractCooperativeMatch,
  normalizeEventSkills,
  resolveTeamNumber,
} from '../../utils/viqrc';
import {
  getFavorites,
  getTeamNotes,
  setTeamNotes,
  subscribeToStorage,
  toggleFavorite,
} from '../../utils/eventsStorage';
import { translations } from '../../constants/translations';

function formatTeamLocation(loc) {
  if (!loc || typeof loc !== 'object') return '';
  return [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
}

export default function TeamProfileDrawer({
  isOpen = false,
  onClose,
  teamNumber = '',
  event = null,
  division = null,
  matches = [],
  rankings = [],
  skills = [],
  teams = [],
  awards = [],
  oprMap = {},
  onSelectTeam,
  onOpenCompare,
  onSetQueueAlertTeam,
  lang = 'en',
}) {
  const t = translations[lang] || translations.en;
  const dialogRef = useRef(null);
  const titleId = useId();
  const savedTimerRef = useRef(null);

  const normTeam = String(teamNumber || '').trim().toUpperCase();

  const [favTeams, setFavTeams] = useState(() => getFavorites().teams);
  const [notes, setNotes] = useState(() => (normTeam ? getTeamNotes(normTeam) : ''));
  const [showSaved, setShowSaved] = useState(false);

  // Sync native <dialog> open/close state cleanly without touching body overflow
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && normTeam) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isOpen, normTeam]);

  // Load pit scouting notes whenever active team changes
  useEffect(() => {
    setNotes(normTeam ? getTeamNotes(normTeam) : '');
    setShowSaved(false);
  }, [normTeam]);

  // Subscribe to favorites & notes storage changes
  useEffect(() => {
    return subscribeToStorage((detail) => {
      if (!detail?.key || detail.key === 'vexiq_live_favorites') {
        setFavTeams(getFavorites().teams);
      }
      if (
        normTeam &&
        detail?.key === 'vexiq_live_scouting_notes' &&
        detail?.action === 'storage_sync'
      ) {
        setNotes(getTeamNotes(normTeam));
      }
    });
  }, [normTeam]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const isFav = useMemo(() => favTeams.includes(normTeam), [favTeams, normTeam]);

  const teamInfo = useMemo(() => {
    if (!normTeam) return null;
    return (
      (Array.isArray(teams) ? teams : []).find(
        (item) => resolveTeamNumber(item) === normTeam
      ) || null
    );
  }, [teams, normTeam]);

  const rankingRow = useMemo(() => {
    if (!normTeam) return null;
    return (
      (Array.isArray(rankings) ? rankings : []).find(
        (item) => resolveTeamNumber(item?.team, item) === normTeam
      ) || null
    );
  }, [rankings, normTeam]);

  const skillsRow = useMemo(() => {
    if (!normTeam) return null;
    return (
      normalizeEventSkills(skills, teams).find(
        (item) => item.teamNumber === normTeam
      ) || null
    );
  }, [skills, teams, normTeam]);

  const teamAwards = useMemo(() => {
    if (!normTeam) return [];
    return (Array.isArray(awards) ? awards : []).filter((award) =>
      (Array.isArray(award?.teamWinners) ? award.teamWinners : []).some(
        (w) => resolveTeamNumber(w?.team, w) === normTeam
      )
    );
  }, [awards, normTeam]);

  const teamMatches = useMemo(() => {
    if (!normTeam) return [];
    return (Array.isArray(matches) ? matches : [])
      .map((raw, idx) => ({ parsed: extractCooperativeMatch(raw), key: raw?.id ?? idx }))
      .filter(({ parsed }) => parsed.teams.some((tm) => tm.number === normTeam));
  }, [matches, normTeam]);

  const opr = useMemo(() => {
    if (!normTeam) return null;
    const val = oprMap?.[normTeam];
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }, [oprMap, normTeam]);

  const handleNotesChange = (value) => {
    setNotes(value);
    if (!normTeam) return;
    setTeamNotes(normTeam, value);
    setShowSaved(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setShowSaved(false), 1600);
  };

  // Pointer-outside backdrop fallback for browsers without closedby support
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

  const locationStr = formatTeamLocation(teamInfo?.location);
  const avgVal = rankingRow?.average_points;
  const highVal = rankingRow?.high_score;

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
      className="max-w-lg w-full h-full max-h-screen ml-auto mr-0 my-0 p-0 bg-warm-surface text-warm-ink border-l border-warm-border rounded-none sm:rounded-l-2xl shadow-xl overflow-hidden"
    >
      <div className="flex flex-col h-full">
        {/* Sticky Header */}
        <header className="px-5 py-4 border-b border-warm-border bg-warm-surface flex-shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id={titleId}
                  className="font-mono tabular-nums text-xl font-semibold text-warm-ink"
                >
                  {normTeam || t.teamProfile}
                </h2>
                {teamInfo?.grade && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                    {teamInfo.grade}
                  </span>
                )}
              </div>

              {teamInfo?.team_name && teamInfo.team_name !== normTeam && (
                <p className="mt-0.5 text-sm font-serif text-warm-ink truncate">
                  {teamInfo.team_name}
                </p>
              )}

              {(teamInfo?.organization || locationStr) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-warm-muted">
                  {teamInfo?.organization && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[220px]">{teamInfo.organization}</span>
                    </span>
                  )}
                  {locationStr && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                      <span>{locationStr}</span>
                    </span>
                  )}
                </div>
              )}

              {(event?.name || division?.name) && (
                <p className="mt-1 text-[11px] text-warm-muted/80 truncate">
                  {[event?.name, division?.name].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              {normTeam && (
                <button
                  type="button"
                  onClick={() => toggleFavorite('teams', normTeam)}
                  aria-label={isFav ? `Remove ${normTeam} from favorites` : `Favorite ${normTeam}`}
                  aria-pressed={isFav}
                  className={`p-2 rounded-lg transition-colors ${
                    isFav
                      ? 'text-terra-text bg-terra-soft'
                      : 'text-warm-muted hover:text-warm-ink hover:bg-warm-subtle'
                  }`}
                >
                  <Star
                    className="w-4 h-4"
                    fill={isFav ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>
              )}
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label={t.close}
                className="p-2 rounded-lg text-warm-muted hover:text-warm-ink hover:bg-warm-subtle transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Quiet secondary actions */}
          {normTeam && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenCompare?.(normTeam)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-warm-subtle border border-warm-border text-xs font-medium text-warm-ink hover:bg-terra-soft hover:border-terra-border hover:text-terra-text transition-colors"
              >
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'vi' ? 'So sánh' : 'Compare'}</span>
              </button>
              <button
                type="button"
                onClick={() => onSetQueueAlertTeam?.(normTeam)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-warm-subtle border border-warm-border text-xs font-medium text-warm-ink hover:bg-terra-soft hover:border-terra-border hover:text-terra-text transition-colors"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.queueAlert}</span>
              </button>
            </div>
          )}
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-6">
          {/* Event Stats Grid */}
          <section aria-label="Event statistics">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-warm-border bg-warm-bg p-3">
                <div className="text-[11px] text-warm-muted">{t.rank}</div>
                <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-warm-ink">
                  {rankingRow?.rank != null ? `#${rankingRow.rank}` : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-warm-border bg-warm-bg p-3">
                <div className="text-[11px] text-warm-muted">{t.avgScore}</div>
                <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-warm-ink">
                  {typeof avgVal === 'number' && Number.isFinite(avgVal)
                    ? avgVal.toFixed(1)
                    : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-warm-border bg-warm-bg p-3">
                <div className="text-[11px] text-warm-muted">{t.highScore}</div>
                <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-warm-ink">
                  {typeof highVal === 'number' && Number.isFinite(highVal) ? highVal : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-warm-border bg-warm-bg p-3">
                <div className="text-[11px] text-warm-muted">{t.opr}</div>
                <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-terra-text">
                  {opr != null ? opr.toFixed(1) : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-warm-border bg-warm-bg p-3 col-span-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-warm-muted">Skills {t.totalScore}</span>
                  {skillsRow?.rank != null && (
                    <span className="text-[11px] font-mono tabular-nums text-warm-muted">
                      #{skillsRow.rank}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2 flex-wrap">
                  <span className="font-mono tabular-nums text-lg font-semibold text-warm-ink">
                    {skillsRow ? skillsRow.totalScore : '—'}
                  </span>
                  {skillsRow && (
                    <span className="font-mono tabular-nums text-xs text-warm-muted">
                      {t.driverScore} {skillsRow.driverScore} ({skillsRow.driverAttempts}/3) ·{' '}
                      {t.autoScore} {skillsRow.progScore} ({skillsRow.progAttempts}/3)
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Awards Won */}
          {teamAwards.length > 0 && (
            <section>
              <h3 className="text-xs font-medium uppercase tracking-wider text-warm-muted mb-2">
                {t.tabAwards}
              </h3>
              <div className="space-y-1.5">
                {teamAwards.map((award, idx) => (
                  <div
                    key={award?.id ?? idx}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-terra-soft border border-terra-border text-sm text-warm-ink"
                  >
                    <Award className="w-3.5 h-3.5 text-terra-text flex-shrink-0" aria-hidden="true" />
                    <span className="font-medium">{award?.title}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Event Match History */}
          <section>
            <h3 className="text-xs font-medium uppercase tracking-wider text-warm-muted mb-2">
              {t.tabMatches} ({teamMatches.length})
            </h3>
            {teamMatches.length === 0 ? (
              <p className="text-xs text-warm-muted py-3 px-3 rounded-lg bg-warm-bg border border-warm-border">
                {t.noMatches}
              </p>
            ) : (
              <div className="divide-y divide-warm-border/70 rounded-xl border border-warm-border bg-warm-bg overflow-hidden">
                {teamMatches.map(({ parsed, key }) => {
                  const partners = parsed.teams.filter((tm) => tm.number !== normTeam);
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-warm-ink">
                            {parsed.name || `Match #${parsed.matchnum ?? '—'}`}
                          </span>
                          {parsed.roundType === 'finals' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-terra-soft text-terra-text border border-terra-border">
                              {t.finalsBadge}
                            </span>
                          )}
                          {parsed.roundType === 'practice' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                              {t.practiceMatches}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap text-xs text-warm-muted">
                          <span>{lang === 'vi' ? 'Đồng minh:' : 'Partner:'}</span>
                          {partners.length > 0 ? (
                            partners.map((partner) => (
                              <button
                                key={partner.number}
                                type="button"
                                onClick={() => onSelectTeam?.(partner.number)}
                                className="px-1.5 py-0.5 rounded bg-warm-surface border border-warm-border font-mono tabular-nums text-[11px] font-medium text-status-partner hover:bg-terra-soft hover:text-terra-text hover:border-terra-border transition-colors"
                              >
                                {partner.number}
                              </button>
                            ))
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`font-mono tabular-nums text-base font-semibold flex-shrink-0 ${
                          parsed.isScored ? 'text-warm-ink' : 'text-warm-muted/60'
                        }`}
                      >
                        {parsed.isScored ? parsed.score : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Pit Scouting Notes */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor={`pit-notes-${normTeam || 'team'}`}
                className="text-xs font-medium uppercase tracking-wider text-warm-muted"
              >
                {t.pitNotes}
              </label>
              {showSaved && (
                <span className="text-[11px] text-status-live font-medium">
                  {t.saved}
                </span>
              )}
            </div>
            <textarea
              id={`pit-notes-${normTeam || 'team'}`}
              rows={4}
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder={t.pitNotesPlaceholder}
              className="w-full px-3 py-2.5 rounded-xl bg-warm-bg border border-warm-border text-sm text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none resize-y"
            />
          </section>
        </div>
      </div>
    </dialog>
  );
}
