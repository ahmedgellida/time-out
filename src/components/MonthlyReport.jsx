// Bilan mensuel imprimable (A4) : exporté en PDF via « Imprimer → Enregistrer au format PDF ».
// Toujours en thème clair, graphiques à taille fixe (un conteneur masqué n'a pas de taille mesurable).
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from 'recharts';
import { useStore } from '../store/store';
import { HEALTH, WEEKDAYS } from '../lib/constants';
import { addDays, fmtDate, fmtMinutes, parseISO, todayISO } from '../lib/dates';
import { OTHER_COLOR, chartTheme, goalColor } from '../lib/chartColors';
import { addMonths, monthInsights, monthLabel, monthStats, monthTrend } from '../lib/stats';
import { calibrate } from '../lib/estimates';
import { prioritiesOf } from '../lib/priorities';
import { SOURCES, changesBetween, changesSummary, shiftOf } from '../lib/dateChanges';

export const ct = chartTheme('light');
export const pctAccuracy = (a) => (a == null ? '—' : `${a >= 1 ? '+' : '−'}${Math.round(Math.abs(a - 1) * 100)} %`);
export const Th = ({ children, right }) => <th className={`border-b border-zinc-300 px-2 py-1 font-semibold first:pl-0 last:pr-0 ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
export const Td = ({ children, right, className = '' }) => <td className={`border-b border-zinc-100 px-2 py-1 first:pl-0 last:pr-0 ${right ? 'text-right tabular-nums' : ''} ${className}`}>{children}</td>;

export function H2({ children }) {
  return <h2 className="mb-2 mt-5 border-b-2 border-indigo-600 pb-1 text-[13px] font-bold uppercase tracking-wide text-indigo-700">{children}</h2>;
}

function Heatmap({ m }) {
  const T = todayISO();
  const offset = (parseISO(m.first).getDay() + 6) % 7;
  const max = Math.max(0, ...Object.values(m.byDay));
  const shade = (min) => (!min ? '#F1F3F8' : min >= max * 0.75 ? '#4839C8' : min >= max * 0.5 ? '#5B4CE6' : min >= max * 0.25 ? '#AA9FF3' : '#E4E0FC');
  const cells = [...Array(offset).fill(null), ...Array.from({ length: m.days }, (_, i) => addDays(m.first, i))];
  return (
    <div style={{ width: 230 }}>
      <div className="grid grid-cols-7 gap-[3px] text-center text-[8px] text-zinc-500">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
        {cells.map((d, i) =>
          d ? (
            <div
              key={d}
              className="flex h-[26px] flex-col items-center justify-center rounded text-[8px] leading-none"
              style={{ background: d > T ? '#fff' : shade(m.byDay[d]), color: m.byDay[d] >= max * 0.5 ? '#fff' : '#4B5563', border: d > T ? '1px solid #F1F3F8' : 'none' }}
            >
              <span>{Number(d.slice(8))}</span>
              {m.byDay[d] ? <span className="mt-[1px] text-[7px] opacity-90">{Math.round((m.byDay[d] / 60) * 10) / 10}h</span> : null}
            </div>
          ) : (
            <span key={`e${i}`} />
          )
        )}
      </div>
    </div>
  );
}

export default function MonthlyReport({ ym }) {
  const { state, idx } = useStore();
  const T = todayISO();
  const m = monthStats(state, idx, ym, T);
  const prev = monthStats(state, idx, addMonths(ym, -1), T);
  const trend = monthTrend(state, idx, ym, 6, T);
  const tips = monthInsights(m, prev, state, idx);
  const cal = calibrate(state, idx, T);
  const delta = prev.total ? Math.round(((m.total - prev.total) / prev.total) * 100) : null;

  const trendGoals = state.goals.filter((g) => trend.some((r) => r[g.id]));
  const hasOther = trend.some((r) => r._other);
  const series = [
    ...trendGoals.map((g) => ({ id: g.id, name: g.title.length > 30 ? `${g.title.slice(0, 29)}…` : g.title, fill: goalColor(state.goals, g.id, 'light') })),
    ...(hasOther ? [{ id: '_other', name: 'Sans objectif', fill: OTHER_COLOR.light }] : []),
  ];

  // Progression gagnée : photo de la dernière revue avant le mois → photo de la dernière revue du mois (ou état actuel).
  const reviews = [...(state.reviews || [])].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const before = [...reviews].reverse().find((r) => r.weekStart < m.first && r.progress);
  const lastIn = [...reviews].reverse().find((r) => r.weekStart >= m.first && r.weekStart <= m.last && r.progress);
  const isCurrent = m.last >= T;
  const progressEnd = (gid) => (isCurrent ? idx.goalStats[gid]?.progress : lastIn?.progress?.[gid] ?? idx.goalStats[gid]?.progress);
  const monthReviews = reviews.filter((r) => r.weekStart >= addDays(m.first, -6) && r.weekStart <= m.last && (r.wins || r.blockers || r.nextFocus));

  const moves = changesBetween(state, m.first, m.last);
  const movesSum = changesSummary(moves);
  const prios = prioritiesOf(state, ym);
  const nextPrios = prioritiesOf(state, addMonths(ym, 1));
  const goalName = (id) => idx.goalById[id]?.title;

  const goals = state.goals
    .filter((g) => g.startDate <= m.last && (g.deadline >= m.first || m.byGoal[g.id]))
    .map((g) => {
      const st = idx.goalStats[g.id];
      const end = progressEnd(g.id);
      const start = before?.progress?.[g.id];
      return { g, st, min: m.byGoal[g.id] || 0, habit: m.habitByGoal?.[g.id] || 0, done: m.doneByGoal[g.id] || 0, end, gain: start != null && end != null ? end - start : null };
    })
    .sort((a, b) => b.min - a.min);

  return (
    <div className="mx-auto bg-white text-[11px] leading-snug text-zinc-900" style={{ width: 720, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
      {/* En-tête */}
      <div className="flex items-end justify-between border-b border-zinc-200 pb-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-indigo-600">Time-Out · Bilan mensuel</div>
          <h1 className="mt-0.5 text-[22px] font-bold capitalize">{monthLabel(ym)}</h1>
        </div>
        <div className="text-right text-[10px] text-zinc-500">
          Édité le {fmtDate(T, { day: 'numeric', month: 'long', year: 'numeric' })}
          {isCurrent && <div>Mois en cours : données au {fmtDate(T, { day: 'numeric', month: 'long' })}</div>}
        </div>
      </div>

      {/* Indicateurs */}
      <div className="mt-3 grid grid-cols-5 gap-2">
        {[
          ['Temps investi', fmtMinutes(m.total) || '0 min', delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta} % vs ${monthLabel(addMonths(ym, -1), true)}`],
          ['Tâches terminées', m.tasksDone, m.completion == null ? 'aucune prévue' : `${m.completion} % des prévues`],
          ['Écart aux estimations', pctAccuracy(m.accuracy), m.accuracy == null ? 'pas de mesure' : m.accuracy >= 1 ? 'plus long que prévu' : 'plus court que prévu'],
          ['Jours actifs', `${m.activeDays} / ${m.elapsedDays}`, m.elapsedDays ? `${Math.round((m.activeDays / m.elapsedDays) * 100)} % des jours` : '—'],
          ['Événements', m.habitRate == null ? '—' : `${m.habitRate} %`, `${m.habits.length} suivi${m.habits.length > 1 ? 's' : ''}`],
        ].map(([label, value, sub]) => (
          <div key={label} className="rounded-md border border-zinc-200 px-2 py-1.5">
            <div className="text-[9px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
            <div className="mt-0.5 text-[17px] font-bold tabular-nums">{value}</div>
            <div className="text-[9px] text-zinc-500">{sub}</div>
          </div>
        ))}
      </div>

      {tips.length > 0 && (
        <div className="avoid-break">
          <H2>Constats</H2>
          <ul className="list-disc space-y-0.5 pl-4">
            {tips.map((t, i) => (
              <li key={i}>{t.text}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Priorités */}
      {(prios.length > 0 || nextPrios.length > 0) && (
        <div className="avoid-break">
          <H2>Priorités</H2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="mb-1 text-[10px] font-semibold text-zinc-600">
                Priorités du mois{prios.length > 0 && ` · ${prios.filter((p) => p.done).length} sur ${prios.length} tenue${prios.filter((p) => p.done).length > 1 ? 's' : ''}`}
              </div>
              {prios.length ? (
                <ul className="space-y-1">
                  {prios.map((p) => (
                    <li key={p.id} className="flex gap-1.5">
                      <span className={p.done ? 'font-bold text-emerald-700' : isCurrent ? 'text-zinc-400' : 'font-bold text-red-700'}>{p.done ? '✓' : isCurrent ? '○' : '✗'}</span>
                      <span>
                        {p.text}
                        <span className="text-zinc-500">
                          {' '}— {p.done ? 'tenue' : isCurrent ? 'en cours' : 'non tenue'}
                          {goalName(p.goalId) && ` · ${goalName(p.goalId)}`}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-zinc-500">Aucune priorité fixée pour ce mois.</p>
              )}
            </div>
            <div>
              <div className="mb-1 text-[10px] font-semibold text-zinc-600">Pour {monthLabel(addMonths(ym, 1))}</div>
              {nextPrios.length ? (
                <ol className="list-decimal space-y-1 pl-4">
                  {nextPrios.map((p) => (
                    <li key={p.id}>
                      {p.text}
                      {goalName(p.goalId) && <span className="text-zinc-500"> · {goalName(p.goalId)}</span>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-zinc-500">À fixer.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Temps par objectif (6 mois) + calendrier */}
      <div className="avoid-break">
        <H2>Temps investi</H2>
        <div className="flex items-start gap-4">
          <div>
            <div className="mb-1 text-[10px] font-semibold text-zinc-600">Par objectif · 6 derniers mois (heures)</div>
            {series.length === 0 ? (
              <div className="flex h-[190px] w-[460px] items-center justify-center rounded border border-dashed border-zinc-300 text-[11px] text-zinc-500">
                Aucun temps enregistré sur ces 6 mois.
              </div>
            ) : (
            <BarChart width={460} height={190} data={trend} margin={{ left: -14, right: 4, top: 4, bottom: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="#E3E6EE" />
              <XAxis dataKey="label" tick={{ fill: '#4B5563', fontSize: 9 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#4B5563', fontSize: 9 }} axisLine={false} tickLine={false} unit="h" allowDecimals={false} />
              <Legend iconType="square" iconSize={7} wrapperStyle={{ fontSize: 9 }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
              {series.map((sr, i) => (
                <Bar key={sr.id} dataKey={sr.id} name={sr.name} stackId="m" fill={sr.fill} stroke="#fff" strokeWidth={1.5} radius={i === series.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
              ))}
            </BarChart>
            )}
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold text-zinc-600">Calendrier du mois</div>
            <Heatmap m={m} />
          </div>
        </div>
        <table className="mt-2 w-full border-collapse text-[9.5px]">
          <thead>
            <tr>
              <Th>Mois</Th>
              {trend.map((r) => (
                <Th key={r.ym} right>
                  {r.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td>Temps investi</Td>
              {trend.map((r) => (
                <Td key={r.ym} right>
                  {fmtMinutes(r.total) || '—'}
                </Td>
              ))}
            </tr>
            <tr>
              <Td>Tâches prévues terminées</Td>
              {trend.map((r) => (
                <Td key={r.ym} right>
                  {r.completion == null ? '—' : `${r.completion} %`}
                </Td>
              ))}
            </tr>
            <tr>
              <Td>Réussite des événements</Td>
              {trend.map((r) => (
                <Td key={r.ym} right>
                  {r.habitRate == null ? '—' : `${r.habitRate} %`}
                </Td>
              ))}
            </tr>
            <tr>
              <Td>Écart aux estimations</Td>
              {trend.map((r) => (
                <Td key={r.ym} right>
                  {pctAccuracy(r.accuracy)}
                </Td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Objectifs */}
      {goals.length > 0 && (
        <div className="avoid-break">
          <H2>Objectifs</H2>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <Th>Objectif</Th>
                <Th right>Temps du mois</Th>
                <Th right>Tâches terminées</Th>
                <Th right>Progression</Th>
                <Th right>Gain du mois</Th>
                <Th>État</Th>
                <Th right>Échéance</Th>
              </tr>
            </thead>
            <tbody>
              {goals.map(({ g, st, min, habit, done, end, gain }) => (
                <tr key={g.id}>
                  <Td>
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: goalColor(state.goals, g.id, 'light') }} />
                    {g.title}
                  </Td>
                  <Td right>
                    {fmtMinutes(min) || '—'}
                    {habit > 0 && <span className="block text-[8.5px] text-zinc-500">dont {fmtMinutes(habit)} d'événements</span>}
                  </Td>
                  <Td right>{done}</Td>
                  <Td right>{end == null ? '—' : `${end} %`}</Td>
                  <Td right>{gain == null ? '—' : `${gain >= 0 ? '+' : ''}${gain} pts`}</Td>
                  <Td>{HEALTH[st.health]?.label}</Td>
                  <Td right>{fmtDate(g.deadline, { day: 'numeric', month: 'short', year: '2-digit' })}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[8.5px] text-zinc-500">
            Gain du mois : progression comparée à la photo de la dernière revue hebdomadaire précédant le mois
            {before ? ` (semaine du ${fmtDate(before.weekStart)})` : ' (aucune revue enregistrée avant ce mois)'}.
          </p>
        </div>
      )}

      {/* Reports de dates */}
      {moves.length > 0 && (
        <div className="avoid-break">
          <H2>Reports de dates</H2>
          <p className="mb-1 text-[10px] text-zinc-600">
            {movesSum.postponed} date{movesSum.postponed > 1 ? 's' : ''} repoussée{movesSum.postponed > 1 ? 's' : ''}
            {movesSum.days ? ` (+${movesSum.days} j au total)` : ''}
            {movesSum.advanced ? `, ${movesSum.advanced} avancée${movesSum.advanced > 1 ? 's' : ''}` : ''}.
          </p>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <Th>Le</Th>
                <Th>Étape ou objectif</Th>
                <Th right>Ancienne date</Th>
                <Th right>Nouvelle date</Th>
                <Th right>Écart</Th>
                <Th>Raison</Th>
              </tr>
            </thead>
            <tbody>
              {moves.map((c) => (
                <tr key={c.id}>
                  <Td>{fmtDate(c.at)}</Td>
                  <Td>
                    {c.kind === 'goal' ? `Objectif « ${idx.goalById[c.entityId]?.title || c.title} »` : idx.milestoneById[c.entityId]?.title || c.title}
                    {c.kind === 'milestone' && idx.goalById[c.goalId] && <span className="block text-[8.5px] text-zinc-500">{idx.goalById[c.goalId].title}</span>}
                  </Td>
                  <Td right>{fmtDate(c.from, { day: 'numeric', month: 'short', year: '2-digit' })}</Td>
                  <Td right>{fmtDate(c.to, { day: 'numeric', month: 'short', year: '2-digit' })}</Td>
                  <Td right>{`${shiftOf(c) > 0 ? '+' : ''}${shiftOf(c)} j`}</Td>
                  <Td>
                    {c.reason || <span className="text-zinc-400">—</span>}
                    <span className="block text-[8.5px] text-zinc-500">{SOURCES[c.source]}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Événements */}
      {m.habits.length > 0 && (
        <div className="avoid-break">
          <H2>Événements</H2>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <Th>Événement</Th>
                <Th right>Jours faits / attendus</Th>
                <Th right>Réussite</Th>
                <Th right>Meilleure série du mois</Th>
                <Th right>Temps</Th>
              </tr>
            </thead>
            <tbody>
              {m.habits.map((x) => (
                <tr key={x.habit.id}>
                  <Td>{x.habit.title}</Td>
                  <Td right>
                    {x.hit} / {x.target || '—'}
                  </Td>
                  <Td right>{x.rate == null ? '—' : `${x.rate} %`}</Td>
                  <Td right>{x.best || '—'}</Td>
                  <Td right>{fmtMinutes(x.minutes) || '—'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Estimations */}
      {cal.overall.n > 0 && (
        <div className="avoid-break">
          <H2>Estimations</H2>
          <p>
            Sur les 90 derniers jours, {cal.overall.n} tâche{cal.overall.n > 1 ? 's' : ''} mesurée{cal.overall.n > 1 ? 's' : ''} : temps réel{' '}
            <b>{pctAccuracy(cal.overall.raw)}</b> par rapport aux estimations (facteur d'ajustement retenu ×{cal.overall.factor.toFixed(2).replace('.', ',')}).
          </p>
        </div>
      )}

      {/* Notes des revues */}
      {monthReviews.length > 0 && (
        <div>
          <H2>Notes des revues hebdomadaires</H2>
          <div className="space-y-2">
            {monthReviews.map((r) => (
              <div key={r.id} className="avoid-break rounded-md border border-zinc-200 px-2.5 py-1.5">
                <div className="mb-0.5 flex justify-between text-[10px] font-semibold">
                  <span>Semaine du {fmtDate(r.weekStart, { day: 'numeric', month: 'long' })}</span>
                  {r.rating > 0 && <span className="text-amber-600">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>}
                </div>
                {r.wins && (
                  <p>
                    <b>Réussites :</b> {r.wins}
                  </p>
                )}
                {r.blockers && (
                  <p>
                    <b>Blocages :</b> {r.blockers}
                  </p>
                )}
                {r.nextFocus && (
                  <p>
                    <b>Priorité suivante :</b> {r.nextFocus}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 border-t border-zinc-200 pt-1.5 text-center text-[8.5px] text-zinc-400">Time-Out · bilan généré automatiquement à partir de vos données</div>
    </div>
  );
}
