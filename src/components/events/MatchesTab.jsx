import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  Search,
  StickyNote,
  Volume2,
  X,
} from 'lucide-react';
import {
  extractCooperativeMatch,
  resolveTeamNumber,
} from '../../utils/viqrc';
import {
  getAllMatchNotes,
  getMatchNotes,
  setMatchNotes,
  subscribeToStorage,
} from '../../utils/eventsStorage';
import {
  playQueueAlertChime,
  unlockAudioContext,
} from '../../utils/audioAlert';
import { exportEventCalendar } from '../../utils/icsExport';
import { translations } from '../../constants/translations';

const ROUND_FILTERS = ['all', 'upcoming', 'played', 'finals'];

function formatScheduledTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function MatchesTab({
  matches = [],
  teams = [],
  event = null,
  queueConfig = { teamNumber: '', matchesAhead: 2, enabled: false },
  onChangeQueueConfig,
  onSelectTeam,
  lang = 'en',
}) {
  const t = translations[lang] || translations.en;

  const [filter, setFilter] = useState('all');
  const [showPractice, setShowPractice] = useState(false);
  const [search, setSearch] = useState('');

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

  const parsedMatches = useMemo(() => {
    return (Array.isArray(matches) ? matches : []).map((raw, idx) => ({
      raw,
      parsed: extractCooperativeMatch(raw),
      key: raw?.id ?? `match_${idx}`,
    }));
  }, [matches]);

  const practiceCount = useMemo(() => {
    return parsedMatches.filter((item) => item.parsed.roundType === 'practice').length;
  }, [parsedMatches]);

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

      if (filter === 'upcoming' && parsed.isScored) return false;
      if (filter === 'played' && !parsed.isScored) return false;
      if (filter === 'finals' && parsed.roundType !== 'finals') return false;

      if (normalizedSearch) {
        const matchNameHit = String(parsed.name || '').toUpperCase().includes(normalizedSearch);
        const fieldHit = String(parsed.field || '').toUpperCase().includes(normalizedSearch);
        const teamHit = parsed.teams.some((team) => team.number.includes(normalizedSearch));
        if (!matchNameHit && !fieldHit && !teamHit) return false;
      }

      return true;
    });
  }, [parsedMatches, showPractice, filter, normalizedSearch]);

  const counts = useMemo(() => {
    const pool = showPractice
      ? parsedMatches
      : parsedMatches.filter(({ parsed }) => parsed.roundType !== 'practice');

    return {
      all: pool.length,
      upcoming: pool.filter(({ parsed }) => !parsed.isScored).length,
      played: pool.filter(({ parsed }) => parsed.isScored).length,
      finals: pool.filter(({ parsed }) => parsed.roundType === 'finals').length,
    };
  }, [parsedMatches, showPractice]);

  const filterLabel = (key) => {
    if (key === 'all') return t.all;
    if (key === 'upcoming') return t.upcoming;
    if (key === 'played') return t.played;
    if (key === 'finals') return t.finalsBadge;
    return key;
  };

  const handleToggleQueue = async () => {
    const cleanTeam = draftTeam.trim().toUpperCase();
    const nextEnabled = !queueEnabled;
    if (nextEnabled) {
      await unlockAudioContext();
    }
    onChangeQueueConfig?.({
      teamNumber: cleanTeam,
      matchesAhead: Number(draftAhead) || 2,
      enabled: nextEnabled && Boolean(cleanTeam),
    });
  };

  const handleQueueTeamBlur = () => {
    const cleanTeam = draftTeam.trim().toUpperCase();
    if (cleanTeam !== (queueConfig?.teamNumber || '')) {
      onChangeQueueConfig?.({
        teamNumber: cleanTeam,
        matchesAhead: Number(draftAhead) || 2,
        enabled: cleanTeam ? Boolean(queueConfig?.enabled) : false,
      });
    }
  };

  const handleAheadChange = (value) => {
    const parsedAhead = Number(value) || 2;
    setDraftAhead(parsedAhead);
    onChangeQueueConfig?.({
      teamNumber: draftTeam.trim().toUpperCase(),
      matchesAhead: parsedAhead,
      enabled: Boolean(queueConfig?.enabled),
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

  const handleExportIcs = () => {
    const teamFilter = search.trim() ? search.trim().toUpperCase() : null;
    exportEventCalendar(event, matches, teamFilter);
  };

  return (
    <div className="space-y-4">
      {/* Controls bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Match filters">
          {ROUND_FILTERS.map((key) => {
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
                <span className="ml-1.5 font-mono tabular-nums opacity-75">
                  {counts[key]}
                </span>
              </button>
            );
          })}

          {practiceCount > 0 && (
            <button
              type="button"
              onClick={() => setShowPractice((prev) => !prev)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                showPractice
                  ? 'bg-warm-subtle text-warm-ink border-warm-ink/25'
                  : 'bg-transparent text-warm-muted border-warm-border hover:text-warm-ink'
              }`}
              title={t.practiceMatches}
            >
              {t.practiceMatches}
              <span className="ml-1.5 font-mono tabular-nums opacity-75">
                {practiceCount}
              </span>
            </button>
          )}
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
              placeholder={`${t.search} # / match...`}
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
            onClick={handleExportIcs}
            disabled={matches.length === 0 && !event?.start}
            title={t.exportIcs}
            aria-label={t.exportIcs}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-warm-surface border border-warm-border text-xs font-medium text-warm-muted hover:text-warm-ink hover:bg-warm-subtle disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">.ics</span>
          </button>
        </div>
      </div>

      {/* Compact Queue Alert Strip */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-warm-subtle/80 border border-warm-border">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-warm-muted mr-1">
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
          className="w-24 px-2.5 py-1 rounded-md bg-warm-surface border border-warm-border font-mono tabular-nums text-xs text-warm-ink placeholder:text-warm-muted/70 uppercase focus:border-terra focus:outline-none"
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
            className="px-2 py-1 rounded-md bg-warm-surface border border-warm-border text-xs font-mono tabular-nums text-warm-ink focus:border-terra focus:outline-none"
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-warm-surface border border-warm-border text-xs font-medium text-warm-muted hover:text-warm-ink transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{chimeStatus || t.testChime}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleQueue}
            disabled={!draftTeam.trim() && !queueEnabled}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              queueEnabled
                ? 'bg-terra text-white border-terra hover:bg-terra-hover'
                : 'bg-warm-surface text-warm-ink border-warm-border hover:bg-warm-subtle'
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

      {/* Matches List */}
      {visibleMatches.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-xl border border-warm-border bg-warm-surface">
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
            const noteValue = noteKey ? (notesMap[noteKey] || '') : '';
            const hasNote = Boolean(noteValue.trim());
            const isNoteOpen = noteKey !== null && openNoteId === noteKey;
            const isTrackedMatch = Boolean(
              queueEnabled &&
                activeQueueTeam &&
                parsed.teams.some((team) => team.number === activeQueueTeam)
            );
            const timeLabel = formatScheduledTime(parsed.scheduled);

            return (
              <div
                key={key}
                className={`rounded-xl border transition-colors ${
                  isTrackedMatch
                    ? 'bg-terra-soft border-terra-border'
                    : 'bg-warm-surface border-warm-border'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3">
                  {/* Match meta */}
                  <div className="min-w-[155px] flex-shrink-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm text-warm-ink">
                        {parsed.name || `Match #${parsed.matchnum ?? '—'}`}
                      </span>
                      {parsed.roundType === 'finals' && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-terra-soft text-terra-text border border-terra-border">
                          {t.finalsBadge}
                        </span>
                      )}
                      {parsed.roundType === 'practice' && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-warm-subtle text-warm-muted border border-warm-border">
                          {t.practiceMatches}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center gap-2 flex-wrap text-xs text-warm-muted">
                      {parsed.isOnField ? (
                        <span className="inline-flex items-center gap-1.5 text-status-live font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-status-live animate-pulse" aria-hidden="true" />
                          {t.onField}
                        </span>
                      ) : parsed.isScored ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-warm-subtle text-warm-muted text-[11px] font-medium">
                          {t.played}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-warm-border text-warm-muted text-[11px]">
                          {t.upcoming}
                        </span>
                      )}

                      {parsed.field && <span>{parsed.field}</span>}
                      {timeLabel && <span className="font-mono tabular-nums">{timeLabel}</span>}
                    </div>
                  </div>

                  {/* Cooperative 2-team alliance */}
                  <div className="flex-1 flex flex-wrap items-center gap-2">
                    {parsed.teams.length > 0 ? (
                      parsed.teams.map((team, idx) => {
                        const isTracked = queueEnabled && activeQueueTeam === team.number;
                        return (
                          <React.Fragment key={`${key}_${team.number}`}>
                            {idx > 0 && (
                              <span className="text-xs text-warm-muted select-none" aria-hidden="true">
                                &amp;
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectTeam?.(team.number)}
                              className={`px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs font-medium border transition-colors ${
                                isTracked
                                  ? 'bg-terra text-white border-terra'
                                  : 'bg-warm-subtle text-warm-ink border-warm-border hover:bg-terra-soft hover:text-terra-text hover:border-terra-border'
                              }`}
                            >
                              {team.number}
                            </button>
                          </React.Fragment>
                        );
                      })
                    ) : (
                      <span className="text-xs text-warm-muted">—</span>
                    )}
                  </div>

                  {/* Score + Match Note toggle */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-warm-border/70">
                    <span
                      className={`font-mono tabular-nums text-lg font-semibold min-w-[3.25rem] text-right ${
                        parsed.isScored ? 'text-warm-ink' : 'text-warm-muted/60'
                      }`}
                    >
                      {parsed.isScored ? parsed.score : '—'}
                    </span>

                    {noteKey && (
                      <button
                        type="button"
                        onClick={() => handleToggleNote(parsed.id)}
                        aria-label={t.matchNotes}
                        title={t.matchNotes}
                        aria-expanded={isNoteOpen}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          isNoteOpen || hasNote
                            ? 'bg-terra-soft text-terra-text border-terra-border'
                            : 'border-transparent text-warm-muted hover:text-warm-ink hover:bg-warm-subtle'
                        }`}
                      >
                        <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Match Note */}
                {isNoteOpen && noteKey && (
                  <div className="px-4 pb-3 pt-2 border-t border-warm-border/70 bg-warm-subtle/40 rounded-b-xl">
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor={`match-note-${noteKey}`}
                        className="text-xs font-medium text-warm-muted"
                      >
                        {t.matchNotes} · {parsed.name}
                      </label>
                      {savedNoteId === noteKey && (
                        <span className="text-[11px] text-status-live font-medium">
                          {t.saved}
                        </span>
                      )}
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
    </div>
  );
}
