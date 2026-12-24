import type { CheckResult, Finding, Plan, PlanName } from '../core/index.ts';
import { required } from '../core/internal/required.ts';
import { limitations, outcome, reasonText, repairText } from '../core/report.ts';
import { download } from './download.ts';
import { Grid } from './grid.tsx';
import { distance, l, t } from './shared.tsx';
import type { Request, Response } from './worker.ts';

type Send = (r: Request) => void;
const titles: Record<PlanName, string> = {
  links: t.p1,
  'links-wider': t.p2,
  'links-neighbours': t.p3,
  'leave-out': t.p4,
};
function Plans({ plans, send }: { plans: Plan[]; send: Send }) {
  const scale = Math.max(
    1,
    ...plans.flatMap((p) => [p.squareBefore ?? 0, p.squareAfter ?? 0, p.closestAfter ?? 0]),
  );
  return (
    <div class="plansSection">
      <h3 tabIndex={-1}>{t.repairs}</h3>
      <p>
        {t.suggest} {t['too-much']}
      </p>
      {plans.some((p) => p.name === 'leave-out' && p.recommended) && <p class="alarm">{t['not-enough']}</p>}
      <div class="plans">
        {[...plans]
          .sort((a, b) => Number(b.recommended) - Number(a.recommended))
          .map((p) => (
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
                {t.size}
                <br />
                {distance(p.squareBefore)} → {distance(p.squareAfter)}
              </p>
              <p>
                {t.remaining}
                <br />
                <b>
                  {p.closestAfter === null
                    ? p.name === 'leave-out'
                      ? t.omitted
                      : p.reachesLevel
                        ? t.unchanged
                        : t.unavailable
                    : distance(p.closestAfter)}
                </b>
              </p>
              <p>
                {t.dates}
                <br />
                {Object.values(p.dates).join(' / ')}
              </p>
              <p>
                {t.others}: {p.otherRowsChanged}
                <br />
                {t.out}: {p.rowsLeftOut}
              </p>
              <button type="button" onClick={() => send({ action: 'apply', plan: p.name })}>
                {t.choose}
              </button>
            </article>
          ))}
      </div>
    </div>
  );
}
function Table({ rows }: { rows: Finding[] }) {
  const f = required(rows[0]);
  return (
    <details class="finding">
      <summary>
        {reasonText(f, l)} <strong>({rows.length})</strong>
      </summary>
      <table>
        <thead>
          <tr>
            {[t.row, t.field, t.severity, t.half, t.nine, t.fixField].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((x) => (
            <tr key={x.id}>
              <td data-label={t.row}>{x.row ?? '—'}</td>
              <td data-label={t.field}>{x.columns.join(', ') || '—'}</td>
              <td data-label={t.severity}>{x.severity === 'look' ? t.review : t[x.severity]}</td>
              <td data-label={t.half}>
                {distance(x.within)} {x.basis === 'other-surveys' && t.otherSurveys}
              </td>
              <td data-label={t.nine}>{distance(x.usuallyWithin)}</td>
              <td data-label={t.fixField}>{repairText(x, l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
export function Results({
  r,
  plans,
  send,
  saved,
}: {
  r: CheckResult;
  plans?: Plan[];
  send: Send;
  saved?: Response;
}) {
  const by = new Map<string, Finding[]>();
  for (const f of r.findings) {
    const rows = by.get(f.reason) ?? [];
    rows.push(f);
    by.set(f.reason, rows);
  }
  const test = r.selfTest,
    leak = r.outcome === 'leaks-found' || r.outcome === 'inconclusive',
    first = r.findings.find((x) => x.within === r.closest && x.severity !== 'look');
  return (
    <div class="result">
      <div class="resultHead">
        <div>
          <h2 tabIndex={-1}>{saved ? t.after : t.findings}</h2>
          <h3 class={leak ? 'alarm' : ''}>{outcome(r, l)}</h3>
          <p>{limitations(r, l)}</p>
          <p>{t.contact}</p>
          {first && <p>{reasonText(first, l)}</p>}
          {r.findings.some((f) => f.alreadyPublic) && <p class="alarm">{t.already}</p>}
        </div>
        {r.closest !== null && <Grid d={r.closest} />}
      </div>
      {r.findings.length > 200 && <p>{t.shown}</p>}
      {[...by].map(([reason, rows]) => (
        <Table key={reason} rows={rows} />
      ))}
      {r.sensitiveRows > 0 && (
        <>
          {' '}
          <h3>{test ? t.thief : t.trials}</h3>
          <p>
            {test
              ? `${t['thief-2'].replace('{n}', String(test.tested)).replace('{d}', distance(test.half))} ${t.nine}: ${distance(test.nineInTen)}.`
              : t.small}
          </p>
        </>
      )}
      <div class="actions">
        {!saved && !plans && (
          <button class="primary" type="button" onClick={() => send({ action: 'plans' })}>
            {t.repairs}
          </button>
        )}
        <button type="button" onClick={() => send({ action: 'report', lang: l })}>
          {t['save-report']}
        </button>
        <button type="button" onClick={() => window.print()}>
          {t.print}
        </button>
      </div>
      {plans && <Plans plans={plans} send={send} />}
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
        Still Hidden {r.toolVersion} · {t.report}
      </p>
    </div>
  );
}
