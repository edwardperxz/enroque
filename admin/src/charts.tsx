import { useState } from 'react';
import { fmtNum } from './api';

export type Point = { label: string; value: number; hint?: string };

/** Escala "bonita" para el eje Y: 3 líneas de guía. */
function niceMax(max: number) {
  if (max <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const n = Math.ceil(max / step);
  const nice = n <= 2 ? 2 : n <= 4 ? 4 : n <= 5 ? 5 : 10;
  return nice * step;
}

/** Barras verticales de una sola serie, con tooltip al pasar el ratón. */
export function BarChart({ data, unit, height = 180 }: { data: Point[]; unit: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { l: 34, r: 6, t: 8, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const slot = iw / Math.max(1, data.length);
  const gap = Math.min(2, slot * 0.2);
  const bw = Math.max(1, slot - gap);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  const total = data.reduce((a, d) => a + d.value, 0);

  if (data.length === 0) return <div className="empty">Sin datos</div>;

  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${unit}: ${fmtNum(total)} en total`}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text className="axis-label" x={pad.l - 6} y={y(t) + 4} textAnchor="end">
              {fmtNum(Math.round(t))}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * slot + gap / 2;
          const top = y(d.value);
          const h = pad.t + ih - top;
          const r = Math.min(4, bw / 2, h);
          const base = pad.t + ih;
          const path =
            d.value > 0
              ? `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${base} Z`
              : '';
          return (
            <g key={i}>
              {path && <path d={path} className={`bar ${hover === i ? 'active' : ''}`} />}
              {/* zona de ratón más grande que la barra */}
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
              {i % labelEvery === 0 && (
                <text className="axis-label" x={x + bw / 2} y={H - 6} textAnchor="middle">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div
          className="tooltip"
          style={{
            left: `${((pad.l + hover * slot + slot / 2) / W) * 100}%`,
            top: `${(y(data[hover].value) / H) * 100}%`,
          }}
        >
          <span>{data[hover].hint ?? data[hover].label}</span> · <b>{fmtNum(data[hover].value)}</b> {unit}
        </div>
      )}
    </div>
  );
}

/** Barras horizontales con el valor al lado (para rankings: clics por red, etc.). */
export function HBars({ data, empty = 'Sin datos' }: { data: { label: string; value: number }[]; empty?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0 || data.every((d) => d.value === 0)) return <div className="empty">{empty}</div>;
  return (
    <div className="hbars">
      {data.map((d) => (
        <div className="hbar" key={d.label} title={`${d.label}: ${fmtNum(d.value)}`}>
          <span className="hbar-label">{d.label}</span>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(d.value / max) * 100}%` }} />
          </div>
          <span className="hbar-value">{fmtNum(d.value)}</span>
        </div>
      ))}
    </div>
  );
}
