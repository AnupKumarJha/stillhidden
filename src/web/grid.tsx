import { useEffect, useState } from 'preact/hooks';
import { distance, t } from './shared.tsx';

// Forty-one drawing units to a square. The square changes so that the ring
// always fits the frame, and no ring is ever drawn at a size the grid denies.
const cell = 41,
  widest = 110 / cell;
export function square(d: number) {
  const least = Math.max(d, 1) / widest,
    power = 10 ** Math.floor(Math.log10(least));
  return (([1, 2, 5, 10].find((n) => n * power >= least * 0.999) ?? 10) * power) as number;
}
export function Grid({
  d,
  prev = d,
  start,
  example = false,
}: {
  d: number;
  prev?: number;
  start?: number;
  example?: boolean;
}) {
  const unit = square(d);
  const [scale, setScale] = useState(unit);
  useEffect(() => {
    const delay = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 600;
    const timer = setTimeout(() => setScale(unit), delay);
    return () => clearTimeout(timer);
  }, [unit]);
  const r = (v: number) => (cell * v) / scale;
  return (
    <div class="map">
      <svg viewBox="0 0 440 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {Array.from({ length: 17 }, (_, i) => {
          const z = (i - 8) * cell;
          return (
            <path
              key={z}
              d={`M${220 + z} -100V500 M-200 ${205 + z}H700`}
              stroke="var(--grid)"
              stroke-width={i % 4 ? 1 : 2}
              opacity=".65"
            />
          );
        })}
        {prev !== d && (
          <circle
            cx="220"
            cy="205"
            r={r(prev)}
            fill="none"
            stroke="var(--soft)"
            stroke-width="2"
            stroke-dasharray="5 6"
          />
        )}
        <circle
          class="ring"
          cx="220"
          cy="205"
          r={Math.max(3, r(d))}
          stroke="var(--paint)"
          stroke-width="8"
          fill="var(--paint)"
          fill-opacity=".14"
        />
        {example && <path d="M208 205h24m-12-12v24" stroke="white" stroke-width="4" />}
      </svg>
      {start && (
        <div class="inset">
          <svg class="inset-ring" viewBox="-50 -50 100 100" aria-hidden="true">
            <circle r="46" fill="none" stroke="var(--soft)" stroke-width="3" stroke-dasharray="5 5" />
            <circle
              class="ring"
              r={Math.max(3, (46 * d) / start)}
              fill="var(--paint)"
              fill-opacity={d === start ? '.14' : '1'}
              stroke="var(--paint)"
              stroke-width="3"
            />
          </svg>
          <span>{t.start.replace('{d}', distance(start))}</span>
        </div>
      )}
      <span class="sc">
        {prev !== d && (
          <span>
            <i class="dash" />
            {t.before.replace('{d}', distance(prev))}
          </span>
        )}
        {t.scale.replace('{d}', distance(scale))}
      </span>
      <div class="big">
        <small>{example ? t.close : t['how-close']}</small>
        {distance(d)}
      </div>
    </div>
  );
}
