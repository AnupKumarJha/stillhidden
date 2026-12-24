import { useEffect, useState } from 'preact/hooks';
import { distance, t } from './shared.tsx';
export function Grid({ d, prev = d, example = false }: { d: number; prev?: number; example?: boolean }) {
  const unit = !example
    ? Math.max(0.01, Number((d / 2).toPrecision(1)))
    : d >= 3000
      ? 5000
      : d > 500
        ? 1000
        : d > 100
          ? 100
          : 50;
  const [scale, setScale] = useState(unit);
  useEffect(() => {
    const delay = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 600;
    const timer = setTimeout(() => setScale(unit), delay);
    return () => clearTimeout(timer);
  }, [unit]);
  const r = (v: number) => Math.min(176, Math.max(3, (41 * v) / scale));
  return (
    <div class="map">
      <svg viewBox="0 0 440 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {Array.from({ length: 17 }, (_, i) => {
          const z = (i - 8) * 41;
          return (
            <path
              key={z}
              d={`M${220 + z} -100V500 M-200 ${213 + z}H700`}
              stroke="var(--grid)"
              stroke-width={i % 4 ? 1 : 2}
              opacity=".65"
            />
          );
        })}
        <circle
          cx="220"
          cy="213"
          r={Math.min(126, r(prev))}
          fill="none"
          stroke="var(--soft)"
          stroke-width="2"
          stroke-dasharray="5 6"
        />
        <circle
          class="ring"
          cx="220"
          cy="213"
          r={Math.min(137, r(d))}
          stroke="var(--paint)"
          stroke-width="8"
          fill="var(--paint)"
          fill-opacity=".14"
        />
        {example && <path d="M208 213h24m-12-12v24" stroke="white" stroke-width="4" />}
      </svg>
      <span class="sc">{t.scale.replace('{d}', distance(scale))}</span>
      <div class="big">
        <small>{example ? t.close : t['how-close']}</small>
        {distance(d)}
      </div>
    </div>
  );
}
