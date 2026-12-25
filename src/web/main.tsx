import { render } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { blurredAgain } from '../core/index.ts';
import { required } from '../core/internal/required.ts';
import { illustrate } from '../proof/demo.ts';
import { Grid } from './grid.tsx';
import { Bolts, distance, Footer, l, Navigation, t } from './shared.tsx';
import { SurveyPanel } from './survey.tsx';

const outset = illustrate(0).distance;
function Demonstration() {
  const [bits, set] = useState(0),
    [fixed, fix] = useState(false);
  const [view, show] = useState(() => illustrate(0));
  const prev = useRef(view.distance);
  function change(next: number, repair = false) {
    prev.current = view.distance;
    set(next);
    fix(repair);
    show(illustrate(next, repair));
  }
  const clue = (
    { 0: t['s-none'], 1: t['s-copy'], 2: t['s-time'], 4: t['s-station'], 8: t['s-photo'] } as Record<
      number,
      string
    >
  )[view.clue];
  const fields = [required(t.copy2[0]), t.time, t.station, t.photo];
  const values = fixed ? [t.ch1, t.day, t.ch2, t.ch3] : [required(t.copy2[1]), '04:12', 'ST 07', 'GPS'];
  return (
    <section class="board">
      <Bolts />
      <h1>{t.title}</h1>
      <p class="s">{t.intro}</p>
      <div class="two">
        <div class="frame">
          <img src="./animal.svg" alt={t.alt} width="320" height="180" />
          <div class="strip">
            <p class={fixed ? 'cue done' : 'cue'}>{t.press}</p>
            {fields.map((label, i) => (
              <button
                type="button"
                key={label}
                disabled={fixed}
                aria-pressed={!!(bits & (1 << i)) && !fixed}
                onClick={() => change(bits ^ (1 << i))}
              >
                {label}
                <b>{values[i]}</b>
              </button>
            ))}
            <div class="idle">
              <span>{fixed ? t.day : '14 MAR 2026'}</span>
              <span>
                <i class="moon" />
                {t.moon}
              </span>
              <span>11 °C</span>
            </div>
          </div>
        </div>
        <div class="reading" aria-live="polite" aria-atomic="true">
          <Grid d={view.distance} prev={prev.current} start={outset} example />
          <p class="caption">{fixed ? t.cost : clue}</p>
        </div>
      </div>
      <div class="boardfoot">
        <button class="fix" type="button" onClick={() => change(bits, !fixed)}>
          {fixed ? t.undo : t.fix}
        </button>
        {fixed && <a href="#nest">{t.why}</a>}
      </div>
    </section>
  );
}
function Nest() {
  const [n, set] = useState(10),
    values = Object.values(blurredAgain(n, 10000));
  return (
    <section class="notice nest" id="nest">
      <div>
        <h2>{t.nest}</h2>
        <label>
          {t.copies} <strong>{n}</strong>
          <input
            type="range"
            min="1"
            max="50"
            value={n}
            onInput={(e) => set(Number(e.currentTarget.value))}
            onKeyDown={(e) => {
              if (['PageUp', 'PageDown'].includes(e.key)) {
                e.preventDefault();
                set(Math.max(1, Math.min(50, n + (e.key === 'PageUp' ? 10 : -10))));
              }
            }}
          />
        </label>
        {[t.offset, t.random, t.square].map((x, i) => (
          <div key={x} class="legend">
            <i />
            {x}
            <strong>{distance(required(values[i]))}</strong>
          </div>
        ))}
        <p>{t.fixed}</p>
      </div>
      <svg viewBox="-120 -120 240 240" aria-hidden="true">
        {values.map((v, i) => (
          <circle
            key={[t.offset, t.random, t.square][i]}
            r={v / 100}
            stroke={i === 1 ? 'white' : 'var(--paint)'}
            stroke-width={i === 0 ? 6 : 2}
            stroke-dasharray={i === 2 ? '4 5' : undefined}
            fill="none"
          />
        ))}
      </svg>
    </section>
  );
}
function App() {
  return (
    <>
      <Navigation />
      <main>
        <Demonstration />
        {l === 'es' && <p class="draft">{t.warning}</p>}
        <SurveyPanel />
        <Nest />
      </main>
      <Footer />
    </>
  );
}
render(<App />, required(document.getElementById('app')));
