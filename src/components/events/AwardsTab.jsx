import React from 'react';
import { Award } from 'lucide-react';
import { resolveTeamNumber } from '../../utils/viqrc';
import { translations } from '../../constants/translations';

export default function AwardsTab({
  awards = [],
  onSelectTeam,
  lang = 'en',
}) {
  const t = translations[lang] || translations.en;
  const list = Array.isArray(awards) ? awards : [];

  if (list.length === 0) {
    return (
      <div className="py-12 px-4 text-center rounded-xl border border-warm-border bg-warm-surface">
        <Award className="w-6 h-6 text-warm-muted/60 mx-auto mb-2" aria-hidden="true" />
        <p className="text-sm text-warm-muted">{t.noAwards}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {list.map((award, idx) => {
        const winners = Array.isArray(award?.teamWinners) ? award.teamWinners : [];
        const individuals = Array.isArray(award?.individualWinners) ? award.individualWinners : [];
        const qualifications = Array.isArray(award?.qualifications)
          ? award.qualifications.filter(Boolean)
          : [];

        return (
          <div
            key={award?.id ?? `${award?.title || 'award'}_${idx}`}
            className="rounded-xl border border-warm-border bg-warm-surface px-4 py-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Award className="w-4 h-4 text-terra-text flex-shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-base font-medium text-warm-ink">
                    {award?.title || 'Award'}
                  </h3>
                </div>

                {qualifications.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {qualifications.map((q) => (
                      <span
                        key={q}
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-live/10 text-status-live border border-status-live/25"
                      >
                        {q}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                {winners.map((winner, wIdx) => {
                  const teamNum = resolveTeamNumber(winner?.team, winner);
                  if (!teamNum) return null;
                  const teamName = winner?.team?.team_name || winner?.team?.name || '';
                  return (
                    <button
                      key={`${award?.id ?? idx}_${teamNum}_${wIdx}`}
                      type="button"
                      onClick={() => onSelectTeam?.(teamNum)}
                      title={teamName && teamName !== teamNum ? `${teamNum} — ${teamName}` : teamNum}
                      className="px-2.5 py-1 rounded-lg bg-warm-subtle border border-warm-border hover:bg-terra-soft hover:border-terra-border hover:text-terra-text font-mono tabular-nums text-xs font-medium text-warm-ink transition-colors"
                    >
                      {teamNum}
                    </button>
                  );
                })}

                {individuals.map((person, pIdx) => (
                  <span
                    key={`${award?.id ?? idx}_ind_${pIdx}`}
                    className="px-2.5 py-1 rounded-lg bg-warm-subtle border border-warm-border text-xs text-warm-ink"
                  >
                    {person}
                  </span>
                ))}

                {winners.length === 0 && individuals.length === 0 && (
                  <span className="text-xs text-warm-muted">—</span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
