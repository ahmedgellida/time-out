// Bilan annuel imprimable (A4, une à deux pages) : exporté en PDF comme le bilan mensuel.
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from 'recharts';
import { useStore } from '../store/store';
import { HEALTH } from '../lib/constants';
import { addDays, fmtDate, fmtMinutes, parseISO, todayISO } from '../lib/dates';
import { OTHER_COLOR, goalColor } from '../lib/chartColors';
import { yearInsights, yearStats } from '../lib/stats';
import { H2, Td, Th, ct, pctAccuracy } from './MonthlyReport';
import { prioritiesScore } from '../lib/priorities';
import { changesBetween, changesSummary, shiftOf } from '../lib/dateChanges';

const MONTH_INITIALS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const CELL = 10;
const GAP = 2;

/** Calendrier de l'année : une colonne par semaine (lundi → dimanche), une seule teinte. */
function YearHeatmap({ y }) {
  const T = todayISO();
  const first = `${y.year}-01-01`;
  const start = addDays(first, -((parseISO(first).getDay() + 6) % 7));
  const weeks = Math.ceil((((parseISO(`${y.year}-12-31`) - parseISO(start)) / 86400000) + 1) / 7);
  const max = Math.max(0, ...Object.values(y.byDay));
  const shade = (min) => (!min ? '#F1F3F8' : min >= max * 0.75 ? '#4839C8' : min >= max * 0.5 ? '#5B4CE6' : min >= max * 0.25 ? '#AA9FF3' : '#E4E0FC');
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  return (
    <div>
      <div className="flex" style={{ marginLeft: 22, gap: GAP }}>
        {cols.map((c, w) => {
          const m = c.find((d) => d.slice(8) === '01' && d.startsWith(String(y.year)));
          return (
            <div key={w} className="text-[7.5px] text-zinc-500" style={{ width: CELL, whiteSpace: 'nowrap' }}>
              {m ? MONTH_INITIALS[Number(m.slice(5, 7)) - 1] : ''}
            </div>
          );
        })}
      </div>
      <div className="mt-0.5 flex">
        <div className="flex flex-col text-[7.5px] leading-none text-zinc-500" style={{ width: 22, gap: GAP }}>
          {['Lun', '', 'Mer', '', 'Ven', '', 'Dim'].map((l, i) => (
            <span key={i} style={{ height: CELL, lineHeight: `${CELL}px` }}>
              {l}
            </span>
          ))}
        </div>
        <div className="flex" style={{ gap: GAP }}>
          {cols.map((c, w) => (
            <div key={w} className="flex flex-col" style={{ gap: GAP }}>
              {c.map((d) => {
                const out = !d.startsWith(String(y.year));
                return (
                  <div
                    key={d}
                    title={`${fmtDate(d)} : ${fmtMinutes(y.byDay[d] || 0) || '0 min'}`}
                    style={{ width: CELL, height: CELL, borderRadius: 2, background: out ? 'transparent' : d > T ? '#fff' : shade(y.byDay[d]), border: !out && d > T ? '1px solid #F1F3F8' : 'none' }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex items-center justify-end gap-1 text-[7.5px] text-zinc-500">
        Moins
        {['#F1F3F8', '#E4E0FC', '#AA9FF3', '#5B4CE6', '#4839C8'].map((c) => (
          <span key={c} style={{ width: CELL, height: CELL, borderRadius: 2, background: c, display: 'inline-block' }} />
        ))}
        Plus
      </div>
    </div>
  );
}

export default function AnnualReport({ year }) {
  const { state, idx } = useStore();
  const T = todayISO();
  const y = yearStats(state, idx, year, T);
  const prev = yearStats(state, idx, year - 1, T);
  const tips = yearInsights(y, prev, state);
  const isCurrent = y.last >= T;
  const prio = prioritiesScore(state, y.months.map((r) => r.ym));
  const moves = changesBetween(state, y.first, y.last);
  const movesSum = changesSummary(moves);
  const mostMoved = Object.entries(
    moves.filter((c) => shiftOf(c) > 0).reduce((acc, c) => ({ ...acc, [c.goalId]: (acc[c.goalId] || 0) + 1 }), {})
  ).sort((a, b) => b[1] - a[1])[0];
  const delta = prev.total ? Math.round(((y.total - prev.total) / prev.total) * 100) : null;

  const chartGoals = state.goals.filter((g) => y.months.some((r) => r[g.id]));
  const hasOther = y.months.some((r) => r._other);
  const series = [
    ...chartGoals.map((g) => ({ id: g.id, name: g.title.length > 30 ? `${g.title.slice(0, 29)}…` : g.title, fill: goalColor(state.goals, g.id, 'light') })),
    ...(hasOther ? [{ id: '_other', name: 'Sans objectif', fill: OTHER_COLOR.light }] : []),
  ];

  // Progression : photo de la dernière revue avant l'année → photo de la dernière revue de l'année (ou état actuel).
  const reviews = [...(state.reviews || [])].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const before = [...reviews].reverse().find((r) => r.weekStart < y.first && r.progress);
  const lastIn = [...reviews].reverse().find((r) => r.weekStart >= y.first && r.weekStart <= y.last && r.progress);
  const progressEnd = (gid) => (isCurrent ? idx.goalStats[gid]?.progress : lastIn?.progress?.[gid] ?? idx.goalStats[gid]?.progress);
  const doneAt = Object.fromEntries(y.goalsDone.map((x) => [x.goal.id, x.at]));

  const goals = state.goals
    .filter((g) => g.startDate <= y.last && (g.deadline >= y.first || y.byGoal[g.id] || doneAt[g.id]))
    .map((g) => {
      const end = progressEnd(g.id);
      const start = before?.progress?.[g.id];
      return {
        g,
        st: idx.goalStats[g.id],
        min: y.byGoal[g.id] || 0,
        habit: y.habitByGoal?.[g.id] || 0,
        done: y.doneByGoal[g.id] || 0,
        steps: y.milestonesByGoal[g.id] || 0,
        start,
        end,
      };
    })
    .sort((a, b) => b.min - a.min);

  return (
    <div className="mx-auto bg-white text-[11px] leading-snug text-zinc-900" style={{ width: 720, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
      {/* En-tête */}
      <div className="flex items-end justify-between border-b border-zinc-200 pb-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-indigo-600">Time-Out · Bilan annuel</div>
          <h1 className="mt-0.5 text-[22px] font-bold">Année {year}</h1>
        </div>
        <div className="text-right text-[10px] text-zinc-500">
          Édité le {fmtDate(T, { day: 'numeric', month: 'long', year: 'numeric' })}
          {isCurrent && <div>Année en cours : données au {fmtDate(T, { day: 'numeric', month: 'long' })}</div>}
        </div>
      </div>

      {/* Indicateurs */}
      <div className="mt-3 grid grid-cols-6 gap-2">
        {[
          ['Temps investi', fmtMinutes(y.total) || '0 min', delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta} % vs ${year - 1}`],
          ['Objectifs atteints', y.goalsDone.length, `${y.milestonesDone.length} étape${y.milestonesDone.length > 1 ? 's' : ''} validée${y.milestonesDone.length > 1 ? 's' : ''}`],
          ['Tâches terminées', y.tasksDone, y.due ? `${Math.round((y.dueDone / y.due) * 100)} % des prévues` : 'aucune prévue'],
          ['Jours actifs', y.activeDays, y.elapsedDays ? `${Math.round((y.activeDays / y.elapsedDays) * 100)} % des jours` : '—'],
          ['Événements', y.habitRate == null ? '—' : `${y.habitRate} %`, `${y.habits.length} suivi${y.habits.length > 1 ? 's' : ''}`],
          ['Revues', y.reviewsCount, y.avgRating ? `note moyenne ${y.avgRating.toFixed(1).replace('.', ',')} / 5` : `sur ${y.reviewWeeks} semaines`],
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
          <H2>Faits marquants</H2>
          <ul className="list-disc space-y-0.5 pl-4">
            {tips.map((t, i) => (
              <li key={i}>{t.text}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Temps par mois et par objectif */}
      <div className="avoid-break">
        <H2>Temps investi mois par mois</H2>
        <div className="mb-1 text-[10px] font-semibold text-zinc-600">Par objectif (heures)</div>
        {series.length === 0 ? (
          <div className="flex h-[150px] w-full items-center justify-center rounded border border-dashed border-zinc-300 text-[11px] text-zinc-500">Aucun temps enregistré cette année.</div>
        ) : (
          <BarChart width={720} height={200} data={y.months} margin={{ left: -14, right: 4, top: 4, bottom: 0 }} barCategoryGap="24%">
            <CartesianGrid vertical={false} stroke="#E3E6EE" />
            <XAxis dataKey="label" tick={{ fill: '#4B5563', fontSize: 9 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#4B5563', fontSize: 9 }} axisLine={false} tickLine={false} unit="h" allowDecimals={false} />
            <Legend iconType="square" iconSize={7} wrapperStyle={{ fontSize: 9 }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
            {series.map((sr, i) => (
              <Bar key={sr.id} dataKey={sr.id} name={sr.name} stackId="y" fill={sr.fill} stroke="#fff" strokeWidth={1.5} radius={i === series.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
            ))}
          </BarChart>
        )}
        <table className="mt-2 w-full border-collapse text-[9px]">
          <thead>
            <tr>
              <Th>Mois</Th>
              {y.months.map((r) => (
                <Th key={r.ym} right>
                  {MONTH_INITIALS[Number(r.ym.slice(5)) - 1]}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['Temps', (r) => (r.total ? `${Math.round(r.total / 60)} h` : '—')],
              ['Tâches prévues faites', (r) => (r.completion == null ? '—' : `${r.completion} %`)],
              ['Événements', (r) => (r.habitRate == null ? '—' : `${r.habitRate} %`)],
              ['Écart estimations', (r) => pctAccuracy(r.accuracy)],
            ].map(([label, fn]) => (
              <tr key={label}>
                <Td>{label}</Td>
                {y.months.map((r) => (
                  <Td key={r.ym} right>
                    {fn(r)}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="avoid-break">
        <H2>Calendrier de l'année</H2>
        <YearHeatmap y={y} />
      </div>

      {/* Objectifs */}
      {goals.length > 0 && (
        <div className="avoid-break">
          <H2>Objectifs</H2>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <Th>Objectif</Th>
                <Th right>Temps de l'année</Th>
                <Th right>Part</Th>
                <Th right>Tâches</Th>
                <Th right>Étapes validées</Th>
                <Th right>Progression</Th>
                <Th>État</Th>
              </tr>
            </thead>
            <tbody>
              {goals.map(({ g, st, min, habit, done, steps, start, end }) => (
                <tr key={g.id}>
                  <Td>
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: goalColor(state.goals, g.id, 'light') }} />
                    {g.title}
                  </Td>
                  <Td right>
                    {fmtMinutes(min) || '—'}
                    {habit > 0 && <span className="block text-[8.5px] text-zinc-500">dont {fmtMinutes(habit)} d'événements</span>}
                  </Td>
                  <Td right>{y.total && min ? `${Math.round((min / y.total) * 100)} %` : '—'}</Td>
                  <Td right>{done}</Td>
                  <Td right>{steps}</Td>
                  <Td right>{end == null ? '—' : start != null ? `${start} → ${end} %` : `${end} %`}</Td>
                  <Td>
                    {doneAt[g.id] ? (
                      <span className="text-emerald-700">Atteint le {fmtDate(doneAt[g.id], { day: 'numeric', month: 'short' })}</span>
                    ) : (
                      <>
                        {HEALTH[st.health]?.label}
                        <span className="block text-[8.5px] text-zinc-500">échéance {fmtDate(g.deadline, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                      </>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[8.5px] text-zinc-500">
            Progression : depuis la dernière revue hebdomadaire précédant l'année
            {before ? ` (semaine du ${fmtDate(before.weekStart)})` : ' (aucune revue avant cette année : progression actuelle seulement)'}. Date d'atteinte et étapes validées :
            fin de leur dernière tâche.
          </p>
        </div>
      )}

      {/* Événements */}
      {y.habits.length > 0 && (
        <div className="avoid-break">
          <H2>Événements</H2>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <Th>Événement</Th>
                <Th right>Jours faits / attendus</Th>
                <Th right>Réussite</Th>
                <Th right>Plus longue série</Th>
                <Th right>Temps</Th>
              </tr>
            </thead>
            <tbody>
              {y.habits.map((x) => (
                <tr key={x.habit.id}>
                  <Td>{x.habit.title}</Td>
                  <Td right>
                    {x.hit} / {x.target || '—'}
                  </Td>
                  <Td right>{x.rate == null ? '—' : `${x.rate} %`}</Td>
                  <Td right>{x.best ? `${x.best} j` : '—'}</Td>
                  <Td right>{fmtMinutes(x.minutes) || '—'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Estimations et revues */}
      {(y.accuracy != null || y.reviewsCount > 0 || prio.set > 0 || moves.length > 0) && (
        <div className="avoid-break">
          <H2>Méthode</H2>
          {y.accuracy != null && (
            <p>
              Estimations : {fmtMinutes(y.actMin)} passées pour {fmtMinutes(y.estMin)} prévues sur les tâches terminées mesurées, soit <b>{pctAccuracy(y.accuracy)}</b>.
            </p>
          )}
          {movesSum.postponed > 0 && (
            <p>
              Reports de dates : {movesSum.postponed} date{movesSum.postponed > 1 ? 's' : ''} repoussée{movesSum.postponed > 1 ? 's' : ''}, +{movesSum.days} j au total
              {mostMoved && idx.goalById[mostMoved[0]] ? ` (le plus souvent : « ${idx.goalById[mostMoved[0]].title} », ${mostMoved[1]} fois)` : ''}.
            </p>
          )}
          {prio.set > 0 && (
            <p>
              Priorités mensuelles : {prio.done} tenue{prio.done > 1 ? 's' : ''} sur {prio.set} fixée{prio.set > 1 ? 's' : ''} ({Math.round((prio.done / prio.set) * 100)} %).
            </p>
          )}
          {y.reviewsCount > 0 && (
            <p>
              Revues hebdomadaires : {y.reviewsCount} sur {y.reviewWeeks} semaine{y.reviewWeeks > 1 ? 's' : ''}
              {y.avgRating ? `, note moyenne ${y.avgRating.toFixed(1).replace('.', ',')} / 5` : ''}.
            </p>
          )}
        </div>
      )}

      <div className="mt-6 border-t border-zinc-200 pt-1.5 text-center text-[8.5px] text-zinc-400">Time-Out · bilan généré automatiquement à partir de vos données</div>
    </div>
  );
}
