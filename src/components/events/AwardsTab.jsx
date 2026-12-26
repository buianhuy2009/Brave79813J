import React, { useMemo } from 'react';
import { Award } from 'lucide-react';
import { resolveTeamNumber } from '../../utils/viqrc';
import { translations } from '../../constants/translations';

export default function AwardsTab({
  awards = [],
  teams = [],
  onSelectTeam,
  lang = 'en'
}) {
  const t = translations[lang] || translations.en;
  const list = Array.isArray(awards) ? awards : [];

  const teamNameByNumber = useMemo(() => {
    const map = new Map();
    for (const tm of Array.isArray(teams) ? teams : []) {
      const num = resolveTeamNumber(tm);
      if (num) map.set(num, tm.team_name || tm.name || '');
    }
    return map;
  }, [teams]);

  if (list.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-2xl border border-warm-border bg-warm-surface">
        <Award className="w-6 h-6 text-warm-muted/60 mx-auto mb-2" aria-hidden="true" />
        <p className="text-sm text-warm-muted">{t.noAwards}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      {list.map((award, idx) => {
        const winners = Array.isArray(award?.teamWinners) ? award.teamWinners : [];
        const individuals = Array.isArray(award?.individualWinners) ? award.individualWinners : [];
        const qualifications = Array.isArray(award?.qualifications)
          ? award.qualifications.filter(Boolean)
          : [];

        return (
          <article
            key={award?.id ?? `${award?.title || 'award'}_${idx}`}
            className="rounded-2xl border border-warm-border bg-warm-surface p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-1.5">
              <div className="flex items-start gap-2">
                <Award className="w-4 h-4 text-terra-text shrink-0 mt-0.5" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-warm-ink leading-snug">
                  {award?.title || 'Award'}
                </h3>
              </div>

              {qualifications.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pl-6">
                  {qualifications.map((q) => (
                    <span
                      key={q}
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-status-live/10 text-status-live border border-status-live/25"
                    >
                      {q}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="pl-6 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {winners.map((winner, wIdx) => {
                const teamNum = resolveTeamNumber(winner?.team, winner);
                if (!teamNum) return null;
                const teamName =
                  teamNameByNumber.get(teamNum) ||
                  winner?.team?.team_name ||
                  (winner?.team?.name !== teamNum ? winner?.team?.name : '') ||
                  '';

                return (
                  <button
                    key={`${award?.id ?? idx}_${teamNum}_${wIdx}`}
                    type="button"
                    onClick={() => onSelectTeam?.(teamNum)}
                    className="inline-flex items-baseline gap-1.5 text-left group"
                  >
                    <span className="font-mono tabular-nums text-xs font-semibold text-warm-ink group-hover:text-terra-text transition-colors">
                      {teamNum}
                    </span>
                    {teamName && teamName !== teamNum && (
                      <span className="text-xs text-warm-muted truncate max-w-[160px]">
                        {teamName}
                      </span>
                    )}
                  </button>
                );
              })}

              {individuals.map((person, pIdx) => (
                <span
                  key={`${award?.id ?? idx}_ind_${pIdx}`}
                  className="text-xs text-warm-ink font-medium"
                >
                  {person}
                </span>
              ))}

              {winners.length === 0 && individuals.length === 0 && (
                <span className="text-xs text-warm-muted">—</span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
