import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Search,
  StickyNote,
  Volume2,
  X
} from 'lucide-react';
import {
  computeTop10Threshold,
  extractCooperativeMatch,
  resolveTeamNumber
} from '../../utils/viqrc';
import {
  getAllMatchNotes,
  getMatchNotes,
  setMatchNotes,
  subscribeToStorage
} from '../../utils/eventsStorage';
import {
  playQueueAlertChime,
  unlockAudioContext
} from '../../utils/audioAlert';
import { translations } from '../../constants/translations';

function formatClockOnly(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDayAndClock(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString([], { weekday: 'short' });
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} ${time}`;
}

export default function MatchesTab({
  matches = [],
  teams = [],
  queueConfig = { teamNumber: '', matchesAhead: 2, enabled: false },
  onChangeQueueConfig,
  onSelectTeam,
  queuePanelOpen = false,
  onToggleQueuePanel,
  lang = 'en'
}) {
  const t = translations[lang] || translations.en;

  const [roundFilter, setRoundFilter] = useState('all'); // 'all' | 'qual' | 'finals'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'upcoming' | 'played'
  const [showPractice, setShowPractice] = useState(false);
  const [search, setSearch] = useState('');
  const [localQueueOpen, setLocalQueueOpen] = useState(false);

  const isQueueExpanded = onToggleQueuePanel ? queuePanelOpen : localQueueOpen;
  const toggleQueueExpanded = () => {
    if (onToggleQueuePanel) onToggleQueuePanel();
    else setLocalQueueOpen((prev) => !prev);
  };

  // Queue alert local draft controls synced with parent queueConfig
  const [draftTeam, setDraftTeam] = useState(queueConfig?.teamNumber || '');
  const [draftAhead, setDraftAhead] = useState(queueConfig?.matchesAhead || 2);
  const [chimeStatus, setChimeStatus] = useState('');

  // Inline match notes state
  const [openNoteId, setOpenNoteId] = useState(null);
  const [notesMap, setNotesMap] = useState(() => getAllMatchNotes());
  const [savedNoteId, setSavedNoteId] = useState(null);

  useEffect(() => {
    setDraftTeam(queueConfig?.teamNumber || '');
  }, [queueConfig?.teamNumber]);

  useEffect(() => {
    setDraftAhead(queueConfig?.matchesAhead || 2);
  }, [queueConfig?.matchesAhead]);

  useEffect(() => {
    return subscribeToStorage((detail) => {
      if (!detail?.key || detail.key === 'vexiq_live_match_notes') {
        setNotesMap(getAllMatchNotes());
      }
    });
  }, []);

  const teamNameByNumber = useMemo(() => {
    const map = new Map();
    for (const tm of Array.isArray(teams) ? teams : []) {
      const num = resolveTeamNumber(tm);
      if (num) map.set(num, tm.team_name || tm.name || '');
    }
    return map;
  }, [teams]);

  const parsedMatches = useMemo(() => {
    return (Array.isArray(matches) ? matches : []).map((raw, idx) => ({
      raw,
      parsed: extractCooperativeMatch(raw),
      key: raw?.id ?? `match_${idx}`
    }));
  }, [matches]);

  const top10Threshold = useMemo(() => computeTop10Threshold(matches), [matches]);

  const practiceCount = useMemo(
    () => parsedMatches.filter((item) => item.parsed.roundType === 'practice').length,
    [parsedMatches]
  );

  const finalsCount = useMemo(
    () => parsedMatches.filter((item) => item.parsed.roundType === 'finals').length,
    [parsedMatches]
  );

  const qualCount = useMemo(
    () => parsedMatches.filter((item) => item.parsed.roundType === 'qual').length,
    [parsedMatches]
  );

  const teamOptions = useMemo(() => {
    const set = new Set();
    for (const team of Array.isArray(teams) ? teams : []) {
      const num = resolveTeamNumber(team);
      if (num) set.add(num);
    }
    for (const { parsed } of parsedMatches) {
      for (const team of parsed.teams) {
        if (team.number) set.add(team.number);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [teams, parsedMatches]);

  const normalizedSearch = search.trim().toUpperCase();
  const activeQueueTeam = String(queueConfig?.teamNumber || '').trim().toUpperCase();
  const queueEnabled = Boolean(queueConfig?.enabled);

  const visibleMatches = useMemo(() => {
    return parsedMatches.filter(({ parsed }) => {
      if (!showPractice && parsed.roundType === 'practice') return false;

      if (roundFilter === 'qual' && parsed.roundType !== 'qual') return false;
      if (roundFilter === 'finals' && parsed.roundType !== 'finals') return false;

      if (statusFilter === 'upcoming' && parsed.isScored) return false;
      if (statusFilter === 'played' && !parsed.isScored) return false;

      if (normalizedSearch) {
        const matchNameHit = String(parsed.name || '').toUpperCase().includes(normalizedSearch);
        const fieldHit = String(parsed.field || '').toUpperCase().includes(normalizedSearch);
        const teamHit = parsed.teams.some((team) => {
          const teamName = (teamNameByNumber.get(team.number) || '').toUpperCase();
          return team.number.includes(normalizedSearch) || teamName.includes(normalizedSearch);
        });
        if (!matchNameHit && !fieldHit && !teamHit) return false;
      }

      return true;
    });
  }, [parsedMatches, showPractice, roundFilter, statusFilter, normalizedSearch, teamNameByNumber]);

  const handleToggleQueue = async () => {
    const cleanTeam = draftTeam.trim().toUpperCase();
    const nextEnabled = !queueEnabled;
    if (nextEnabled) {
      await unlockAudioContext();
    }
    onChangeQueueConfig?.({
      teamNumber: cleanTeam,
      matchesAhead: Number(draftAhead) || 2,
      enabled: nextEnabled && Boolean(cleanTeam)
    });
  };

  const handleQueueTeamBlur = () => {
    const cleanTeam = draftTeam.trim().toUpperCase();
    if (cleanTeam !== (queueConfig?.teamNumber || '')) {
      onChangeQueueConfig?.({
        teamNumber: cleanTeam,
        matchesAhead: Number(draftAhead) || 2,
        enabled: cleanTeam ? Boolean(queueConfig?.enabled) : false
      });
    }
  };

  const handleAheadChange = (value) => {
    const parsedAhead = Number(value) || 2;
    setDraftAhead(parsedAhead);
    onChangeQueueConfig?.({
      teamNumber: draftTeam.trim().toUpperCase(),
      matchesAhead: parsedAhead,
      enabled: Boolean(queueConfig?.enabled)
    });
  };

  const handleTestChime = async () => {
    setChimeStatus('');
    await unlockAudioContext();
    const result = await playQueueAlertChime({ volume: 0.35 });
    if (result?.success) {
      setChimeStatus(lang === 'vi' ? 'Đã phát' : 'Played');
    } else if (result?.reason === 'muted') {
      setChimeStatus(lang === 'vi' ? 'Đang tắt tiếng' : 'Muted');
    } else {
      setChimeStatus(lang === 'vi' ? 'Bị chặn âm thanh' : 'Blocked');
    }
    window.setTimeout(() => setChimeStatus(''), 2000);
  };

  const handleToggleNote = (matchId) => {
    if (matchId == null) return;
    const key = String(matchId);
    if (openNoteId === key) {
      setOpenNoteId(null);
      return;
    }
    const existing = getMatchNotes(matchId);
    setNotesMap((prev) => ({ ...prev, [key]: existing }));
    setOpenNoteId(key);
  };

  const handleNoteChange = (matchId, value) => {
    const key = String(matchId);
    setNotesMap((prev) => ({ ...prev, [key]: value }));
    setMatchNotes(matchId, value);
    setSavedNoteId(key);
  };

  const roundButtons = [
    { id: 'all', label: t.all },
    ...(qualCount > 0 ? [{ id: 'qual', label: t.qualsBadge }] : []),
    ...(finalsCount > 0 ? [{ id: 'finals', label: t.finalsBadge }] : [])
  ];

  return (
    <div className="space-y-3.5">
      {/* Clean Single-Row Filter & Search Toolbar */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {/* Team # / Match Search */}
          <div className="relative flex-1 min-w-[180px] sm:w-56 sm:flex-none">
            <Search
              className="w-3.5 h-3.5 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`${t.search} # / team / field...`}
              aria-label={t.search}
              className="w-full h-9 pl-8 pr-7 rounded-xl bg-warm-surface border border-warm-border text-sm text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none transition-colors"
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

          {/* Round Segmented Control */}
          {roundButtons.length > 1 && (
            <div
              role="group"
              aria-label="Round"
              className="inline-flex items-center p-0.5 rounded-xl bg-warm-subtle border border-warm-border"
            >
              {roundButtons.map((btn) => {
                const active = roundFilter === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setRoundFilter(btn.id)}
                    aria-pressed={active}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                        : 'text-warm-muted hover:text-warm-ink border border-transparent'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick Status Filter (All / Upcoming / Played) */}
          <div
            role="group"
            aria-label="Match status"
            className="inline-flex items-center p-0.5 rounded-xl bg-warm-subtle border border-warm-border"
          >
            {[
              { id: 'all', label: t.all },
              { id: 'upcoming', label: t.upcoming },
              { id: 'played', label: t.played }
            ].map((btn) => {
              const active = statusFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setStatusFilter(btn.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-warm-surface text-warm-ink shadow-xs border border-warm-border'
                      : 'text-warm-muted hover:text-warm-ink border border-transparent'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          {practiceCount > 0 && (
            <button
              type="button"
              onClick={() => setShowPractice((prev) => !prev)}
              aria-pressed={showPractice}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                showPractice
                  ? 'bg-warm-subtle text-warm-ink border-warm-ink/25'
                  : 'bg-warm-surface text-warm-muted border-warm-border hover:text-warm-ink'
              }`}
            >
              {t.practiceMatches} ({practiceCount})
            </button>
          )}
        </div>

        {/* Right: Top 10% Legend + Queue Alert Toggle */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-warm-muted">
          {top10Threshold !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-terra inline-block" aria-hidden="true" />
              <span>{t.top10Score}</span>
            </span>
          )}

          <button
            type="button"
            onClick={toggleQueueExpanded}
            aria-expanded={isQueueExpanded}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              queueEnabled
                ? 'bg-terra-soft text-terra-text border-terra-border'
                : 'bg-warm-surface text-warm-muted hover:text-warm-ink border-warm-border'
            }`}
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {queueEnabled && activeQueueTeam
                ? `${t.queueAlert}: ${activeQueueTeam}`
                : t.queueAlert}
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible Queue Alert Drawer (tucked away until needed) */}
      {isQueueExpanded && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-xl bg-warm-surface border border-terra-border/80">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-warm-ink mr-1">
            <Bell className={`w-3.5 h-3.5 ${queueEnabled ? 'text-terra-text' : 'text-warm-muted'}`} aria-hidden="true" />
            <span>{t.queueAlert}</span>
          </div>

          <input
            type="text"
            list="event-queue-teams"
            value={draftTeam}
            onChange={(e) => setDraftTeam(e.target.value.toUpperCase())}
            onBlur={handleQueueTeamBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleQueueTeamBlur();
            }}
            placeholder="Team #"
            aria-label="Queue alert team number"
            className="w-24 px-2.5 py-1 rounded-lg bg-warm-bg border border-warm-border font-mono tabular-nums text-xs text-warm-ink placeholder:text-warm-muted/70 uppercase focus:border-terra focus:outline-none"
          />
          <datalist id="event-queue-teams">
            {teamOptions.map((num) => (
              <option key={num} value={num} />
            ))}
          </datalist>

          <label className="inline-flex items-center gap-1.5 text-xs text-warm-muted">
            <span className="hidden sm:inline">{t.matchesAhead}:</span>
            <select
              value={draftAhead}
              onChange={(e) => handleAheadChange(e.target.value)}
              aria-label={t.matchesAhead}
              className="px-2 py-1 rounded-lg bg-warm-bg border border-warm-border text-xs font-mono tabular-nums text-warm-ink focus:border-terra focus:outline-none"
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
            </select>
          </label>

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={handleTestChime}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-warm-bg border border-warm-border text-xs font-medium text-warm-muted hover:text-warm-ink transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{chimeStatus || t.testChime}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleQueue}
              disabled={!draftTeam.trim() && !queueEnabled}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                queueEnabled
                  ? 'bg-terra text-white border-terra hover:bg-terra-hover'
                  : 'bg-warm-bg text-warm-ink border-warm-border hover:bg-warm-subtle'
              }`}
            >
              {queueEnabled ? (
                <>
                  <Bell className="w-3 h-3" aria-hidden="true" />
                  <span>On</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3 h-3" aria-hidden="true" />
                  <span>Off</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Symmetrical Match Rows */}
      {visibleMatches.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border border-warm-border bg-warm-surface">
          <p className="text-sm text-warm-muted">{t.noMatches}</p>
          {!showPractice && practiceCount > 0 && (
            <button
              type="button"
              onClick={() => setShowPractice(true)}
              className="mt-3 px-3 py-1.5 rounded-full text-xs font-medium border border-warm-border text-warm-ink hover:bg-warm-subtle transition-colors"
            >
              {lang === 'vi'
                ? `Hiện ${practiceCount} trận đấu tập`
                : `Show ${practiceCount} practice match${practiceCount === 1 ? '' : 'es'}`}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {visibleMatches.map(({ parsed, key }) => {
            const noteKey = parsed.id != null ? String(parsed.id) : null;
            const noteValue = noteKey ? notesMap[noteKey] || '' : '';
            const hasNote = Boolean(noteValue.trim());
            const isNoteOpen = noteKey !== null && openNoteId === noteKey;
            const isTrackedMatch = Boolean(
              queueEnabled &&
                activeQueueTeam &&
                parsed.teams.some((team) => team.number === activeQueueTeam)
            );

            const clock = formatClockOnly(parsed.scheduled);
            const pendingLabel = formatDayAndClock(parsed.scheduled);
            const isTop10 =
              parsed.isScored &&
              top10Threshold !== null &&
              parsed.score >= top10Threshold;

            const leftTeam = parsed.teams[0] || null;
            const rightTeam = parsed.teams[1] || null;
            const leftName = leftTeam ? teamNameByNumber.get(leftTeam.number) || '' : '';
            const rightName = rightTeam ? teamNameByNumber.get(rightTeam.number) || '' : '';
            const leftTracked = Boolean(leftTeam && queueEnabled && activeQueueTeam === leftTeam.number);
            const rightTracked = Boolean(rightTeam && queueEnabled && activeQueueTeam === rightTeam.number);

            return (
              <div
                key={key}
                className={`rounded-xl border transition-colors ${
                  isTrackedMatch
                    ? 'bg-terra-soft/45 border-terra-border'
                    : 'bg-warm-surface border-warm-border'
                }`}
              >
                <div className="px-3.5 py-2.5 flex flex-col gap-2 sm:grid sm:grid-cols-[152px_minmax(0,1fr)_84px_minmax(0,1fr)_34px] sm:items-center sm:gap-2.5">
                  {/* Match Meta */}
                  <div className="flex items-center justify-between sm:block min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-xs sm:text-sm text-warm-ink tracking-tight">
                        {parsed.name || `Match #${parsed.matchnum ?? '—'}`}
                      </span>
                      {parsed.roundType === 'finals' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-terra-soft text-terra-text border border-terra-border">
                          {t.finalsBadge}
                        </span>
                      )}
                      {parsed.roundType === 'practice' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                          {t.practiceMatches}
                        </span>
                      )}
                    </div>

                    <div className="mt-0 sm:mt-0.5 flex items-center gap-1.5 text-[11px] text-warm-muted truncate">
                      {parsed.isOnField ? (
                        <span className="inline-flex items-center gap-1 text-status-live font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-status-live animate-pulse" aria-hidden="true" />
                          {t.onField}
                        </span>
                      ) : (
                        <span className="truncate font-mono tabular-nums">
                          {[clock, parsed.field].filter(Boolean).join(' · ') ||
                            (parsed.isScored ? t.played : t.upcoming)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Mobile 3-col + Note wrapper; unwrapped into parent grid on sm+ */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2 sm:contents">
                    {/* Team 1 Pill */}
                    {leftTeam ? (
                      <button
                        type="button"
                        onClick={() => onSelectTeam?.(leftTeam.number)}
                        className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors min-w-0 ${
                          leftTracked
                            ? 'bg-terra text-white border-terra'
                            : 'bg-terra-soft/75 border-terra-border/65 hover:border-terra'
                        }`}
                      >
                        <div
                          className={`font-mono tabular-nums text-xs sm:text-[13px] font-semibold truncate ${
                            leftTracked ? 'text-white' : 'text-terra-text'
                          }`}
                        >
                          {leftTeam.number}
                        </div>
                        {leftName && leftName !== leftTeam.number && (
                          <div
                            className={`text-[11px] truncate ${
                              leftTracked ? 'text-white/85' : 'text-warm-muted'
                            }`}
                          >
                            {leftName}
                          </div>
                        )}
                      </button>
                    ) : (
                      <div className="px-2.5 py-1.5 text-xs text-warm-muted">—</div>
                    )}

                    {/* Center Score / Schedule Pill */}
                    <div
                      className={`px-2.5 py-1.5 rounded-lg border font-mono tabular-nums text-center min-w-[66px] sm:min-w-[82px] ${
                        parsed.isOnField
                          ? 'bg-status-live/12 text-status-live border-status-live/30 text-xs font-semibold'
                          : isTop10
                          ? 'bg-terra text-white border-terra text-base font-bold shadow-xs'
                          : parsed.isScored
                          ? 'bg-warm-subtle text-warm-ink border-warm-border text-base font-bold'
                          : 'bg-warm-bg text-warm-muted border-warm-border text-[11px] font-medium'
                      }`}
                    >
                      {parsed.isScored
                        ? parsed.score
                        : parsed.isOnField
                        ? t.onField
                        : pendingLabel || '—'}
                    </div>

                    {/* Team 2 Pill */}
                    {rightTeam ? (
                      <button
                        type="button"
                        onClick={() => onSelectTeam?.(rightTeam.number)}
                        className={`px-2.5 py-1.5 rounded-lg border text-right transition-colors min-w-0 ${
                          rightTracked
                            ? 'bg-terra text-white border-terra'
                            : 'bg-status-partner/10 border-status-partner/25 hover:border-status-partner'
                        }`}
                      >
                        <div
                          className={`font-mono tabular-nums text-xs sm:text-[13px] font-semibold truncate ${
                            rightTracked ? 'text-white' : 'text-status-partner'
                          }`}
                        >
                          {rightTeam.number}
                        </div>
                        {rightName && rightName !== rightTeam.number && (
                          <div
                            className={`text-[11px] truncate ${
                              rightTracked ? 'text-white/85' : 'text-warm-muted'
                            }`}
                          >
                            {rightName}
                          </div>
                        )}
                      </button>
                    ) : (
                      <div className="px-2.5 py-1.5 text-xs text-warm-muted text-right">—</div>
                    )}

                    {/* Scouting Note Icon */}
                    {noteKey ? (
                      <button
                        type="button"
                        onClick={() => handleToggleNote(parsed.id)}
                        aria-label={t.matchNotes}
                        title={t.matchNotes}
                        aria-expanded={isNoteOpen}
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                          isNoteOpen || hasNote
                            ? 'bg-terra-soft text-terra-text border-terra-border'
                            : 'border-transparent text-warm-muted hover:text-warm-ink hover:bg-warm-subtle'
                        }`}
                      >
                        <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="w-8" />
                    )}
                  </div>
                </div>

                {/* Inline Match Note */}
                {isNoteOpen && noteKey && (
                  <div className="px-3.5 pb-3 pt-2 border-t border-warm-border/70 bg-warm-subtle/40 rounded-b-xl">
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor={`match-note-${noteKey}`}
                        className="text-xs font-medium text-warm-muted"
                      >
                        {t.matchNotes} · {parsed.name}
                      </label>
                      <span className="text-[11px] text-warm-muted">
                        {savedNoteId === noteKey ? (
                          <span className="text-status-live font-medium">{t.saved}</span>
                        ) : (
                          t.savedOnDevice
                        )}
                      </span>
                    </div>
                    <textarea
                      id={`match-note-${noteKey}`}
                      rows={2}
                      value={noteValue}
                      onChange={(e) => handleNoteChange(parsed.id, e.target.value)}
                      placeholder={
                        lang === 'vi'
                          ? 'Ghi chú chiến thuật hoặc phối hợp cho trận này...'
                          : 'Add strategy or partner notes for this match...'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-warm-surface border border-warm-border text-sm text-warm-ink placeholder:text-warm-muted/70 focus:border-terra focus:outline-none resize-y"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Cooperative Footnote */}
      <p className="text-xs text-warm-muted px-1">{t.teamworkFootnote}</p>
    </div>
  );
}
