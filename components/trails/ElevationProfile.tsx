'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cumulativeDistances, gradeColor, grades, nearestIndex, haversine } from '@/lib/trails/geo';
import { POI_META, type TrailCoord, type TrailPoi } from '@/lib/trails/types';

export type ProfileTrack = {
  points: TrailCoord[];
  /** Distances (m) where a new day starts, for dashed dividers. */
  breaks?: Array<{ at: number; label: string }>;
};

type Props = {
  track: ProfileTrack;
  pois?: TrailPoi[];
  /** Highlighted distance in metres (e.g. during a fly-through). */
  cursor?: number | null;
  onHover?: (distM: number | null) => void;
  onPoiClick?: (poi: TrailPoi) => void;
  height?: number;
  dark?: boolean;
  className?: string;
};

const PAD = { top: 26, right: 10, bottom: 22, left: 40 };

/** Interactive elevation profile: steepness-coloured fill, POIs, scrubbing. */
export function ElevationProfile({ track, pois = [], cursor, onHover, onPoiClick, height = 170, dark, className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const data = useMemo(() => {
    const pts = track.points;
    const dist = cumulativeDistances(pts);
    const total = dist[dist.length - 1] ?? 0;
    const eles = pts.map((p) => p[2]);
    const known = eles.filter((e): e is number => e != null);
    if (pts.length < 2 || known.length < 2 || total <= 0) return null;
    let min = Math.min(...known);
    let max = Math.max(...known);
    const span = Math.max(max - min, 80);
    min = Math.floor((min - span * 0.08) / 50) * 50;
    max = Math.ceil((max + span * 0.12) / 50) * 50;
    // Fill missing elevations by carrying the previous value so the line is continuous.
    let last = known[0];
    const filled = eles.map((e) => (e == null ? last : (last = e)));
    const g = grades(pts, 300);
    const poiPos = pois
      .map((p) => {
        const i = nearestIndex(pts, p.lng, p.lat);
        if (i < 0 || haversine(pts[i], [p.lng, p.lat]) > 400) return null; // not on this stretch
        return { poi: p, at: dist[i], ele: filled[i] };
      })
      .filter((v): v is { poi: TrailPoi; at: number; ele: number } => v != null);
    return { dist, total, filled, g, min, max, poiPos };
  }, [track.points, pois]);

  if (!data) {
    return (
      <div ref={wrapRef} className={className}>
        <div className={`grid place-items-center rounded-xl border border-dashed text-sm ${dark ? 'border-white/20 text-white/50' : 'border-gray-300 text-gray-400'}`} style={{ height }}>
          Elevation profile appears once the route has elevation data
        </div>
      </div>
    );
  }

  const { dist, total, filled, g, min, max, poiPos } = data;
  const W = width;
  const H = height;
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (d: number) => PAD.left + (d / total) * iw;
  const y = (e: number) => PAD.top + ih - ((e - min) / (max - min)) * ih;

  // Downsample to ~2 points per pixel for the path.
  const step = Math.max(1, Math.floor(filled.length / (iw * 2)));
  let line = '';
  for (let i = 0; i < filled.length; i += step) line += `${line ? 'L' : 'M'}${x(dist[i]).toFixed(1)},${y(filled[i]).toFixed(1)}`;
  line += `L${x(total).toFixed(1)},${y(filled[filled.length - 1]).toFixed(1)}`;
  const area = `${line}L${x(total).toFixed(1)},${PAD.top + ih}L${PAD.left},${PAD.top + ih}Z`;

  // Gradient stops by steepness, merged when the colour doesn't change.
  const stops: Array<{ o: number; c: string }> = [];
  const stopStep = Math.max(1, Math.floor(filled.length / 160));
  for (let i = 0; i < filled.length; i += stopStep) {
    const c = gradeColor(g[i]);
    const o = dist[i] / total;
    if (stops.length && stops[stops.length - 1].c === c) continue;
    if (stops.length) stops.push({ o, c: stops[stops.length - 1].c });
    stops.push({ o, c });
  }
  stops.push({ o: 1, c: stops[stops.length - 1]?.c ?? '#22c55e' });

  const yTicks = niceTicks(min, max, 4);
  const xTicks = niceTicks(0, total / 1000, Math.max(2, Math.floor(iw / 90)));
  const active = hover ?? cursor ?? null;
  let activeIdx = -1;
  if (active != null) {
    let lo = 0;
    let hi = dist.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (dist[mid] <= active) lo = mid; else hi = mid;
    }
    activeIdx = lo;
  }

  function toDist(clientX: number) {
    const r = wrapRef.current!.getBoundingClientRect();
    const px = clientX - r.left;
    return Math.max(0, Math.min(total, ((px - PAD.left) / iw) * total));
  }

  const grid = dark ? 'rgba(255,255,255,.12)' : 'rgba(14,19,16,.08)';
  const text = dark ? 'rgba(255,255,255,.55)' : 'rgba(14,19,16,.5)';
  const gid = `eg-${Math.round(total)}-${filled.length}`;

  return (
    <div ref={wrapRef} className={`relative select-none ${className ?? ''}`} style={{ touchAction: 'pan-y' }}>
      <svg
        width={W}
        height={H}
        className="block"
        role="img"
        aria-label={`Elevation profile, ${(total / 1000).toFixed(1)} km, from ${Math.round(Math.min(...filled))} to ${Math.round(Math.max(...filled))} metres`}
        onPointerMove={(e) => { const d = toDist(e.clientX); setHover(d); onHover?.(d); }}
        onPointerDown={(e) => { const d = toDist(e.clientX); setHover(d); onHover?.(d); }}
        onPointerLeave={() => { setHover(null); onHover?.(null); }}
        onPointerCancel={() => { setHover(null); onHover?.(null); }}
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="1" y1="0" y2="0">
            {stops.map((s, i) => <stop key={i} offset={s.o} stopColor={s.c} />)}
          </linearGradient>
          <linearGradient id={`${gid}-fill`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={dark ? '#ffffff' : '#2e8a57'} stopOpacity={dark ? 0.28 : 0.3} />
            <stop offset="1" stopColor={dark ? '#ffffff' : '#2e8a57'} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={grid} />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill={text}>{t.toLocaleString('en-GB')}</text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={`x${t}`} x={x(t * 1000)} y={H - 6} textAnchor="middle" fontSize="10" fill={text}>{t} km</text>
        ))}
        <path d={area} fill={`url(#${gid}-fill)`} />
        <path d={line} fill="none" stroke={`url(#${gid})`} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {track.breaks?.map((b) => (
          <g key={`b${b.at}`}>
            <line x1={x(b.at)} x2={x(b.at)} y1={PAD.top - 4} y2={PAD.top + ih} stroke={text} strokeDasharray="3 3" />
            <text x={x(b.at) + 3} y={PAD.top + ih - 4} fontSize="9" fill={text} fontWeight={600}>{b.label}</text>
          </g>
        ))}
        {poiPos.map(({ poi, at, ele }) => (
          <g
            key={poi.id}
            transform={`translate(${x(at)},0)`}
            style={{ cursor: onPoiClick ? 'pointer' : 'default' }}
            onClick={() => onPoiClick?.(poi)}
          >
            <line y1={14} y2={y(ele)} stroke={POI_META[poi.type].color} strokeWidth={1} opacity={0.6} />
            <text y={14} textAnchor="middle" fontSize="13">{POI_META[poi.type].emoji}</text>
            <title>{poi.name}</title>
          </g>
        ))}
        {activeIdx >= 0 && (
          <g>
            <line x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={PAD.top + ih} stroke={dark ? '#fff' : '#0E1310'} strokeWidth={1} />
            <circle cx={x(active!)} cy={y(filled[activeIdx])} r={5} fill="#fff" stroke="#0E1310" strokeWidth={2} />
          </g>
        )}
      </svg>
      {activeIdx >= 0 && (
        <div
          className="pointer-events-none absolute top-0 rounded-md bg-ink/90 px-2 py-1 text-[11px] font-medium text-white shadow-lg whitespace-nowrap"
          style={{ left: Math.min(Math.max(x(active!) - 60, 0), W - 130) }}
        >
          {(active! / 1000).toFixed(1)} km · {Math.round(filled[activeIdx]).toLocaleString('en-GB')} m ·{' '}
          <span style={{ color: gradeColor(g[activeIdx]) }}>{g[activeIdx] > 0 ? '↗' : g[activeIdx] < 0 ? '↘' : '→'} {Math.abs(Math.round(g[activeIdx]))}%</span>
        </div>
      )}
    </div>
  );
}

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  if (span <= 0) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
