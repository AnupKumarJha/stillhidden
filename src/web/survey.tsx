import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  type CheckResult,
  explainProblem,
  type Level,
  type OpenOptions,
  type Plan,
  type Problem,
  type Survey,
} from '../core/index.ts';
import { aliases } from '../core/internal/read/table.ts';
import { clearDownloads, download } from './download.ts';
import { Results } from './results.tsx';
import { Dot, distance, l, t } from './shared.tsx';
import type { Request, Response } from './worker.ts';

/** The browser labels its own file button in its own language. This one speaks the page's. */
function FilePick({
  label,
  multiple,
  onFiles,
}: {
  label: string;
  multiple: boolean;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null),
    id = useId();
  const [names, show] = useState<string[]>([]);
  return (
    <div class="file">
      <span id={`${id}-label`}>{label}</span>
      <div>
        <input
          hidden
          type="file"
          ref={input}
          multiple={multiple}
          onChange={(e) => {
            const files = [...(e.currentTarget.files ?? [])];
            show(files.map((f) => f.name));
            onFiles(files);
          }}
        />
        <button
          type="button"
          id={`${id}-button`}
          aria-labelledby={`${id}-label ${id}-button`}
          aria-describedby={`${id}-files`}
          onClick={() => input.current?.click()}
        >
          {multiple ? t.pickMany : t.pick}
        </button>
        <small id={`${id}-files`}>
          {!names.length ? t.noFile : names.length === 1 ? names[0] : `${names.length} ${t.files}`}
        </small>
      </div>
    </div>
  );
}
export function SurveyPanel() {
  const worker = useRef<Worker | null>(null),
    panel = useRef<HTMLElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const [s, set] = useState<Survey>(),
    [progress, stage] = useState<Response['progress']>(),
    [error, problem] = useState<Problem>();
  const [names, select] = useState<string[]>([]),
    [all, mark] = useState(false),
    [query, search] = useState(''),
    [level, choose] = useState<Level>(),
    [hint, suggest] = useState(0.1);
  const [result, show] = useState<CheckResult>(),
    [plans, list] = useState<Plan[]>(),
    [saved, save] = useState<Response>();
  const extras = useRef<Partial<Request>>({}),
    settings = useRef<OpenOptions>({});
  const [limit, more] = useState(150);
  const sensitive = all ? 'all' : names;
  // Move focus in the same render as the new controls. A delayed callback
  // can otherwise steal the next keystroke from a user who moved on.
  const pendingFocus = useRef<string | undefined>(undefined);
  function focus(selector = '') {
    pendingFocus.current = selector;
  }
  useLayoutEffect(() => {
    const selector = pendingFocus.current;
    if (selector === undefined) return;
    pendingFocus.current = undefined;
    const target = (selector ? panel.current?.querySelector<HTMLElement>(selector) : null) ?? panel.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: target === panel.current ? 'start' : 'nearest' });
  });
  function clear() {
    clearDownloads();
    worker.current?.terminate();
    worker.current = null;
    extras.current = {};
    settings.current = {};
    set(undefined);
    stage(undefined);
    problem(undefined);
    show(undefined);
    list(undefined);
    save(undefined);
    select([]);
    mark(false);
    search('');
    choose(undefined);
    suggest(0.1);
    more(150);
    if (picker.current) picker.current.value = '';
  }
  function send(r: Request) {
    if (!worker.current) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.current = w;
      w.onmessage = ({ data: d }: { data: Response }) => {
        if (worker.current !== w) return;
        if (d.level) {
          suggest(d.level);
          return;
        }
        if (d.report) {
          download(d.report, 'report.txt');
          return;
        }
        stage(d.progress);
        if (d.progress) return;
        if (d.problem) problem(d.problem);
        if (d.survey) {
          set(d.survey);
          mark(d.survey.kind === 'photographs');
          select([]);
        }
        if (d.result) {
          show(d.result);
          list(undefined);
          save(d.downloads ? d : undefined);
        }
        if (d.plans) list(d.plans);
        if (d.problem) focus('[role=alert]');
        else if (d.plans) focus('.plansSection h3');
        else if (d.result) focus('.result h2');
        else if (d.survey)
          focus(d.survey.species.length ? 'input[type=search]' : '.questions input[type=checkbox]');
      };
      w.onerror = () => {
        if (worker.current !== w) return;
        stage(undefined);
        problem({ file: 'worker', code: 'format', stops: true });
      };
    }
    if (!['level', 'report'].includes(r.action)) {
      problem(undefined);
      stage(['first', 0, 1]);
    }
    worker.current.postMessage(r);
  }
  function open(files: File[]) {
    if (!files.length) return;
    clear();
    send({ action: 'open', files });
    focus();
  }
  function reopen(opts: OpenOptions) {
    settings.current = { ...settings.current, ...opts };
    send({ action: 'open', settings: settings.current });
  }
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault(),
      drop = (e: DragEvent) => {
        e.preventDefault();
        if (e.dataTransfer) open([...e.dataTransfer.files]);
      };
    window.addEventListener('pagehide', clear);
    document.addEventListener('dragover', over);
    document.addEventListener('drop', drop);
    return () => {
      clearDownloads();
      window.removeEventListener('pagehide', clear);
      document.removeEventListener('dragover', over);
      document.removeEventListener('drop', drop);
      worker.current?.terminate();
    };
  }, []);
  useEffect(() => {
    if (!result) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [result]);
  useEffect(() => {
    if (s && (all || names.length)) send({ action: 'level', sensitive });
  }, [s, all, names]);
  const matches = s?.species.filter((x) => x.name.toLowerCase().includes(query.toLowerCase())) ?? [];
  return (
    <section id="survey" class="notice" ref={panel} tabIndex={-1}>
      <div class="open">
        <div>
          <h2>{t.own}</h2>
          <p>{t.private}</p>
        </div>
        <div>
          <input
            hidden
            type="file"
            ref={picker}
            multiple
            onChange={(e) => open([...(e.currentTarget.files ?? [])])}
          />
          {s || progress || error ? (
            <button
              type="button"
              onClick={() => {
                clear();
                focus('.open button');
              }}
            >
              {progress ? t.stop : t.restart}
            </button>
          ) : typeof Worker === 'undefined' ? (
            t.noWorker
          ) : (
            <button type="button" class="primary" onClick={() => picker.current?.click()}>
              {t.open}
            </button>
          )}
          {!s && !progress && !error && <small>{t.drop}</small>}
        </div>
      </div>
      {!s && !progress && <p>{t.accepts}</p>}
      {(s || progress || error) && <small class="screen">{t.clearHint}</small>}
      {progress && (
        <p role="status">
          {t[progress[0] as 'first']}
          <Dot />
          {progress[1]} / {progress[2]} <progress value={progress[1]} max={Math.max(progress[2], 1)} />
        </p>
      )}
      {error && (
        <div tabIndex={-1} role="alert" class="alarm">
          {error.file === 'worker' ? t.noWorker : explainProblem(error, l)}
          {error.code === 'comma' && (
            <div class="actions">
              <button type="button" onClick={() => reopen({ comma: 'thousands' })}>
                {t.thousands}
              </button>
              <button type="button" onClick={() => reopen({ comma: 'decimal' })}>
                {t.decimal}
              </button>
            </div>
          )}
          {error.code === 'date-order' && (
            <div class="actions">
              <button type="button" onClick={() => reopen({ dateOrder: 'dmy' })}>
                {t.dayFirst}
              </button>
              <button type="button" onClick={() => reopen({ dateOrder: 'mdy' })}>
                {t.monthFirst}
              </button>
            </div>
          )}
        </div>
      )}
      {s && !result && (
        <div class="questions" hidden={!!progress}>
          <p>
            {s.rows} {t.rows}
            <Dot />
            {s.photographs} JPEG
          </p>
          {!!s.problems.length && (
            <details>
              <summary>
                {t.issue} ({s.problems.length})
              </summary>
              {s.problems.slice(0, 100).map((p, i) => (
                <p key={p.code + String(i)}>{explainProblem(p, l)}</p>
              ))}
            </details>
          )}
          {s.columns.length > 0 && (
            <details>
              <summary>{t.columns}</summary>
              <div class="roles">
                {Object.keys(aliases).map((role) => (
                  <label key={role}>
                    {role}
                    <select
                      value={s.columns.find((c) => c.role === role)?.name ?? ''}
                      onChange={(e) =>
                        reopen({ columns: { ...settings.current.columns, [role]: e.currentTarget.value } })
                      }
                    >
                      <option value="">—</option>
                      {s.columns.map((c) => (
                        <option value={c.name} key={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}
          <h3>{t['q-species']}</h3>
          <p>{t['q-why']}</p>
          {s.species.length > 0 ? (
            <>
              <label>
                {t.search}
                <input
                  autoComplete="off"
                  type="search"
                  value={query}
                  onInput={(e) => search(e.currentTarget.value)}
                />
              </label>
              <div class="species">
                {matches.slice(0, limit).map((x) => (
                  <label key={x.name}>
                    <input
                      type="checkbox"
                      checked={all || names.includes(x.name)}
                      disabled={all}
                      onChange={() =>
                        select(
                          names.includes(x.name) ? names.filter((n) => n !== x.name) : [...names, x.name],
                        )
                      }
                    />
                    <span>
                      <i>{x.name}</i>
                      <Dot />
                      {x.rows}
                    </span>
                  </label>
                ))}
                {matches.length > limit && (
                  <button type="button" onClick={() => more(limit + 150)}>
                    + {Math.min(150, matches.length - limit)}
                  </button>
                )}
              </div>
            </>
          ) : (
            <p>{t.blank}</p>
          )}
          <label>
            <input type="checkbox" checked={all} onChange={() => mark(!all)} />
            {t.all}
          </label>
          {s.species.some((x) => x.alreadyMarked) && (
            <button
              type="button"
              onClick={() => select(s.species.filter((x) => x.alreadyMarked).map((x) => x.name))}
            >
              {t.marked}
            </button>
          )}
          <h3>{t['q-level']}</h3>
          <p>{t.gridHint}</p>
          <div class="actions">
            {([1, 0.1, 0.01, 0.001] as Level[]).map((x) => (
              <label key={x}>
                <input type="radio" name="level" checked={(level ?? hint) === x} onChange={() => choose(x)} />
                <span>
                  {x.toLocaleString(l)}°
                  <Dot />
                  {distance(x * 111320)}
                </span>
              </label>
            ))}
          </div>
          <p>
            {t.auto}
            <Dot />
            {hint.toLocaleString(l)}°
            <Dot />
            {distance(hint * 111320)}
          </p>
          <label>
            <input
              type="checkbox"
              onChange={(e) => {
                extras.current.round = e.currentTarget.checked;
              }}
            />
            {t.round}
          </label>
          <h3>{t['q-extra']}</h3>
          {(['original', 'older', 'photos'] as const).map((k) => (
            <FilePick
              key={k}
              label={t[`x-${k}`]}
              multiple={k === 'photos'}
              onFiles={(files) => {
                extras.current[k] = files;
              }}
            />
          ))}
          <button
            class="primary"
            type="button"
            disabled={!all && !names.length}
            onClick={() => send({ action: 'check', sensitive, level, ...extras.current })}
          >
            {t.go}
          </button>
        </div>
      )}
      {result && !progress && (
        <Results
          r={result}
          send={send}
          plans={plans}
          saved={saved}
          camera={s?.kind === 'camera-trap-package'}
        />
      )}
    </section>
  );
}
