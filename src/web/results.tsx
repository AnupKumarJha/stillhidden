import type { CheckResult, Finding, Plan, PlanName } from '../core/index.ts';
import { required } from '../core/internal/required.ts';
import {
  columnText,
  distanceNote,
  limitations,
  olderText,
  outcome,
  reasonText,
  repairText,
  scope,
  selfTestText,
  severityText,
  unreadForms,
} from '../core/report.ts';
import { download } from './download.ts';
import { Grid } from './grid.tsx';
import { Dot, distance, l, t } from './shared.tsx';
import type { Request, Response } from './worker.ts';

type Send = (r: Request) => void;
const titles: Record<PlanName, string> = {
  links: t.p1,
  'links-wider': t.p2,
  'links-neighbours': t.p3,
  'leave-out': t.p4,
};
/** "52 rows show only the month", one line for each precision that is left. */
const dateWords = (dates: Plan['dates']) =>
  (['instant', 'day', 'month', 'year', 'withheld'] as const)
    .filter((k) => dates[k])
    .map((k) => t[`d-${k}`].replace('{n}', String(dates[k])));
function Plans({ plans, send, camera }: { plans: Plan[]; send: Send; camera: boolean }) {
  const scale = Math.max(
    1,
    ...plans.flatMap((p) => [p.squareBefore ?? 0, p.squareAfter ?? 0, p.closestAfter ?? 0]),
  );
  const known = plans.flatMap((p) => (p.alreadyPublicRows === null ? [] : [p.alreadyPublicRows])),
    older = known.length ? Math.max(...known) : null;
  return (
    <div class="plansSection">
      <h3 tabIndex={-1}>{t.repairs}</h3>
      <p>
        {t.suggest} {t['too-much']}
      </p>
      {plans.some((p) => p.name === 'leave-out' && p.recommended) && <p class="alarm">{t['not-enough']}</p>}
      {older !== null && (
        <p class="alarm">
          {olderText(older, l)} {t.withdraw}
        </p>
      )}
      <div class="plans">
        {[...plans]
          .sort((a, b) => Number(b.recommended) - Number(a.recommended))
          .map((p) => {
            const idle = p.name !== 'leave-out' && p.leaksBefore > 0 && p.leaksAfter >= p.leaksBefore;
            return (
              <article key={p.name}>
                <h4>{titles[p.name]}</h4>
                {p.recommended && <strong>{t.recommended}</strong>}
                <svg viewBox="-50 -50 100 100" aria-hidden="true">
                  <circle
                    r={(44 * (p.squareBefore ?? 0)) / scale}
                    fill="none"
                    stroke="var(--soft)"
                    stroke-dasharray="2 3"
                  />
                  <circle
                    r={(44 * (p.squareAfter ?? 0)) / scale}
                    fill="none"
                    stroke="var(--paint)"
                    stroke-width="3"
                  />
                </svg>
                <p>
                  {t.still}
                  <br />
                  <b>
                    {p.name === 'leave-out'
                      ? t.omitted
                      : t.count.replace('{n}', String(p.leaksAfter)).replace('{m}', String(p.leaksBefore))}
                  </b>
                  {!!p.alreadyPublicRows && (
                    <>
                      <br />
                      <b class="public">{t['public-rows'].replace('{n}', String(p.alreadyPublicRows))}</b>
                    </>
                  )}
                  {p.closestAfter !== null && (
                    <>
                      <br />
                      {t.remaining} {distance(p.closestAfter)}
                    </>
                  )}
                </p>
                {p.name !== 'leave-out' && (
                  <>
                    <p>
                      {t.size}
                      <br />
                      {distance(p.squareBefore)} → {distance(p.squareAfter)}
                    </p>
                    <p>
                      {t.dates}
                      {dateWords(p.dates).map((line) => (
                        <span class="line" key={line}>
                          {line}
                        </span>
                      ))}
                    </p>
                    {p.rowsMoved > 0 && <p>{t.moved.replace('{n}', String(p.rowsMoved))}</p>}
                  </>
                )}
                <p>
                  {t.others}: {p.otherRowsChanged}
                  <br />
                  {t.out}: {p.rowsLeftOut}
                </p>
                {idle ? (
                  <p class="idlePlan">{camera ? t['no-help-camera'] : t['no-help']}</p>
                ) : (
                  <button type="button" onClick={() => send({ action: 'apply', plan: p.name })}>
                    {t.choose}
                  </button>
                )}
              </article>
            );
          })}
      </div>
    </div>
  );
}
function Table({ rows }: { rows: Finding[] }) {
  const f = required(rows[0]);
  // A column of dashes answers nothing and pushes the words together.
  const measured = rows.some((x) => x.within !== null || x.usuallyWithin !== null);
  const columns: [string, (x: Finding) => preact.ComponentChildren][] = [
    [t.row, (x) => x.row ?? '—'],
    [t.severity, (x) => severityText(x, l)],
    ...(measured
      ? ([
          [t.half, (x) => `${distance(x.within)} ${x.basis === 'other-surveys' ? t.otherSurveys : ''}`],
          [t.nine, (x) => distance(x.usuallyWithin)],
        ] as [string, (x: Finding) => string][])
      : []),
    [t.fixField, (x) => repairText(x, l)],
  ];
  return (
    <details class="finding">
      <summary>
        {!!f.columns.length && (
          <>
            {columnText(f, l)}
            <Dot />
          </>
        )}
        {reasonText(f, l)} <strong>({rows.length})</strong>
      </summary>
      {!measured && f.finerThanBlur && <p>{t.finer}</p>}
      <table>
        <thead>
          <tr>
            {columns.map(([x]) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((x) => (
            <tr key={x.id}>
              {columns.map(([name, cell]) => (
                <td key={name} data-label={name}>
                  {cell(x)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
const weight = { leak: 0, narrows: 1, look: 2 };
/** One table for each clue and column, the ones that give most rows away first. */
function grouped(findings: readonly Finding[]) {
  const by = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = JSON.stringify([f.reason, f.columns, f.severity === 'look']);
    const rows = by.get(key) ?? [];
    rows.push(f);
    by.set(key, rows);
  }
  const rank = (rows: Finding[]) => Math.min(...rows.map((x) => weight[x.severity]));
  return [...by].sort(
    ([, a], [, b]) =>
      rank(a) - rank(b) ||
      b.length - a.length ||
      // At a tie, name the column that can be cut before the crowd it draws.
      Number(!!b[0]?.columns.length) - Number(!!a[0]?.columns.length),
  );
}
export function Results({
  r,
  plans,
  send,
  saved,
  camera,
}: {
  r: CheckResult;
  camera: boolean;
  plans?: Plan[];
  send: Send;
  saved?: Response;
}) {
  const leak = r.outcome === 'leaks-found' || r.outcome === 'inconclusive',
    first =
      r.closest === null
        ? undefined
        : r.findings.find((x) => x.within === r.closest && x.severity !== 'look'),
    unmeasured = r.closest === null && r.findings.some((x) => x.finerThanBlur);
  const today = new Date().toLocaleDateString(l, { dateStyle: 'long' });
  return (
    <div class="result">
      <div class="print">
        <h1>{t.reportTitle}</h1>
        <p>
          {today}
          <Dot />
          {scope(r, l)}
        </p>
        <p class="byhand">{t.surveyName}</p>
      </div>
      <div class="resultHead">
        <div>
          <h2 tabIndex={-1}>{saved ? t.after : t.findings}</h2>
          <h3 class={leak ? 'alarm' : ''}>{outcome(r, l)}</h3>
          <p>{limitations(r, l)}</p>
          <p class="screen">{t.contact}</p>
          {unmeasured && <p>{distanceNote(r, l)}</p>}
          {first && !first.alreadyPublic && (
            <p>{[columnText(first, l), reasonText(first, l)].filter(Boolean).join(': ')}</p>
          )}
          {r.findings.some((f) => f.alreadyPublic) && <p class="alarm">{t.already}</p>}
        </div>
        {r.closest !== null && <Grid d={r.closest} />}
      </div>
      {r.findings.length > 200 && <p>{t.shown}</p>}
      {grouped(r.findings).map(([key, rows]) => (
        <Table key={key} rows={rows} />
      ))}
      {r.sensitiveRows > 0 && (
        <>
          <h3>{r.selfTest ? t.thief : t.trials}</h3>
          <p>{selfTestText(r, l)}</p>
        </>
      )}
      <details class="forms">
        <summary>{t.forms}</summary>
        <p>{unreadForms(l)}</p>
      </details>
      <div class="actions">
        {!saved && !plans && (
          <button class="primary" type="button" onClick={() => send({ action: 'plans' })}>
            {t.repairs}
          </button>
        )}
        <button type="button" onClick={() => send({ action: 'report', lang: l, date: today })}>
          {t['save-report']}
        </button>
        <button type="button" onClick={() => window.print()}>
          {t.print}
        </button>
      </div>
      {plans && <Plans plans={plans} send={send} camera={camera} />}
      {saved && (
        <>
          <h3>{t.publish}</h3>
          {!Object.keys(saved.downloads ?? {}).length && <p>{t.noCopy}</p>}
          <p>{t.final}</p>
          <p>{t.note}</p>
          <div class="actions">
            {Object.entries(saved.downloads ?? {}).map(([name, b]) => (
              <button class="primary" key={name} type="button" onClick={() => download(b, name)}>
                {t['save-copy']}
              </button>
            ))}
            <button type="button" onClick={() => download(required(saved.note), 'treatment.zip')}>
              {t['save-note']}
            </button>
          </div>
          {saved.key && (
            <button
              type="button"
              class="alarm"
              onClick={() => download(required(saved.key), 'PRIVATE-identifiers.csv')}
            >
              {t['save-key']}
            </button>
          )}
        </>
      )}
      <p class="print">
        Still Hidden {r.toolVersion}
        <Dot />
        {t.report}
      </p>
    </div>
  );
}
