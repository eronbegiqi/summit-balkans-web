import {
  POI_TYPES,
  type PoiType,
  type TourTrail,
  type TrailCoord,
  type TrailPoi,
  type TrailSegment,
  type TrailStats,
} from './types';

const R = 6371008.8; // mean Earth radius, metres
const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two [lng, lat] points. */
export function haversine(a: readonly [number, number, ...unknown[]], b: readonly [number, number, ...unknown[]]): number {
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Cumulative distance (metres) at each point. */
export function cumulativeDistances(points: TrailCoord[]): number[] {
  const out = new Array<number>(points.length);
  let d = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) d += haversine(points[i - 1], points[i]);
    out[i] = d;
  }
  return out;
}

export function pathLength(points: TrailCoord[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
  return d;
}

/**
 * Elevation gain and loss with a hysteresis threshold, so GPS/DEM noise on flat
 * ground isn't counted as climbing (raw sums typically over-report by 20–40%).
 */
export function gainLoss(elevations: Array<number | null>, threshold = 4): { gain: number; loss: number } {
  let gain = 0;
  let loss = 0;
  let ref: number | null = null;
  for (const e of elevations) {
    if (e == null || !Number.isFinite(e)) continue;
    if (ref == null) { ref = e; continue; }
    const diff = e - ref;
    if (diff >= threshold) { gain += diff; ref = e; }
    else if (diff <= -threshold) { loss -= diff; ref = e; }
  }
  return { gain: Math.round(gain), loss: Math.round(loss) };
}

/**
 * Elevations averaged over a ±windowM/2 distance window. Removes the jitter of
 * GPS altitudes and of DEM samples taken along tight switchbacks, which would
 * otherwise inflate ascent figures and create fake cliffs.
 */
export function smoothElevations(points: TrailCoord[], windowM = 120, dist = cumulativeDistances(points)): Array<number | null> {
  const n = points.length;
  const out = new Array<number | null>(n).fill(null);
  let lo = 0;
  let hi = -1;
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    while (hi < n - 1 && dist[hi + 1] - dist[i] <= windowM / 2) {
      hi++;
      const e = points[hi][2];
      if (e != null) { sum += e; cnt++; }
    }
    while (lo < i && dist[i] - dist[lo] > windowM / 2) {
      const e = points[lo][2];
      if (e != null) { sum -= e; cnt--; }
      lo++;
    }
    out[i] = cnt ? sum / cnt : null;
  }
  return out;
}

/**
 * Grade (%) at each point, measured over a window of ~`windowM` metres
 * centred on the point, on smoothed elevations.
 */
export function grades(points: TrailCoord[], windowM = 120): number[] {
  const dist = cumulativeDistances(points);
  const n = points.length;
  const smooth = smoothElevations(points, windowM, dist);
  const out = new Array<number>(n).fill(0);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    while (lo < i && dist[i] - dist[lo] > windowM / 2) lo++;
    while (hi < n - 1 && dist[hi + 1] - dist[i] <= windowM / 2) hi++;
    const a = smooth[lo];
    const b = smooth[hi];
    const run = dist[hi] - dist[lo];
    out[i] = a != null && b != null && run > 20 ? ((b - a) / run) * 100 : 0;
  }
  return out;
}

/**
 * DIN 33466 hiking time: 4 km/h on the flat, 300 m/h up, 500 m/h down; the
 * smaller of horizontal and vertical time is halved and added to the larger.
 */
export function hikingHours(distanceKm: number, gainM: number, lossM: number): number {
  const horizontal = distanceKm / 4;
  const vertical = gainM / 300 + lossM / 500;
  return Math.max(horizontal, vertical) + Math.min(horizontal, vertical) / 2;
}

export function segmentStats(points: TrailCoord[]): TrailStats {
  const distanceKm = pathLength(points) / 1000;
  const eles = points.map((p) => p[2]);
  const { gain, loss } = gainLoss(smoothElevations(points, 80), 3);
  const known = eles.filter((e): e is number => e != null && Number.isFinite(e));
  // Report sustained steepness (200 m window), not a single noisy step.
  const g = grades(points, 200);
  return {
    distanceKm,
    gainM: gain,
    lossM: loss,
    minEleM: known.length ? Math.round(Math.min(...known)) : null,
    maxEleM: known.length ? Math.round(Math.max(...known)) : null,
    durationH: hikingHours(distanceKm, gain, loss),
    maxGradePct: g.length ? Math.round(Math.max(...g.map(Math.abs))) : 0,
  };
}

/** Totals across all segments, with the guide's manual overrides applied. */
export function trailStats(trail: TourTrail): TrailStats & { computed: TrailStats } {
  const parts = trail.segments.filter((s) => s.points.length > 1).map((s) => segmentStats(s.points));
  const mins = parts.map((p) => p.minEleM).filter((v): v is number => v != null);
  const maxs = parts.map((p) => p.maxEleM).filter((v): v is number => v != null);
  const computed: TrailStats = {
    distanceKm: parts.reduce((s, p) => s + p.distanceKm, 0),
    gainM: parts.reduce((s, p) => s + p.gainM, 0),
    lossM: parts.reduce((s, p) => s + p.lossM, 0),
    minEleM: mins.length ? Math.min(...mins) : null,
    maxEleM: maxs.length ? Math.max(...maxs) : null,
    durationH: parts.reduce((s, p) => s + p.durationH, 0),
    maxGradePct: parts.length ? Math.max(...parts.map((p) => p.maxGradePct)) : 0,
  };
  const m = trail.manualStats ?? {};
  return {
    ...computed,
    distanceKm: m.distanceKm ?? computed.distanceKm,
    gainM: m.gainM ?? computed.gainM,
    lossM: m.lossM ?? computed.lossM,
    maxEleM: m.maxEleM ?? computed.maxEleM,
    durationH: m.durationH ?? computed.durationH,
    computed,
  };
}

/** Effort rating 1–5 from distance, climbing and steepness (per day). */
export function effortLevel(stats: Pick<TrailStats, 'distanceKm' | 'gainM' | 'maxGradePct'>, days = 1): {
  level: 1 | 2 | 3 | 4 | 5;
  label: string;
} {
  const perDayKm = stats.distanceKm / Math.max(1, days);
  const perDayGain = stats.gainM / Math.max(1, days);
  // "Effort kilometres": 1 km per 100 m of climb, a widely used rule of thumb.
  const ekm = perDayKm + perDayGain / 100;
  let level = ekm < 10 ? 1 : ekm < 16 ? 2 : ekm < 23 ? 3 : ekm < 30 ? 4 : 5;
  if (stats.maxGradePct > 40 && level < 4) level += 1;
  const labels = ['', 'Easy', 'Moderate', 'Challenging', 'Hard', 'Very hard'];
  return { level: level as 1 | 2 | 3 | 4 | 5, label: labels[level] };
}

/** Colour for a grade value, from flat green to steep dark red. */
export function gradeColor(pct: number): string {
  const g = Math.abs(pct);
  if (g < 5) return '#22c55e';
  if (g < 10) return '#a3e635';
  if (g < 15) return '#facc15';
  if (g < 22) return '#fb923c';
  if (g < 30) return '#ef4444';
  return '#7f1d1d';
}

export const GRADE_LEGEND: Array<{ label: string; color: string }> = [
  { label: '<5%', color: '#22c55e' },
  { label: '5–10%', color: '#a3e635' },
  { label: '10–15%', color: '#facc15' },
  { label: '15–22%', color: '#fb923c' },
  { label: '22–30%', color: '#ef4444' },
  { label: '30%+', color: '#7f1d1d' },
];

/** Ramer–Douglas–Peucker on a local equirectangular projection (tolerance in metres). */
export function simplify(points: TrailCoord[], toleranceM = 5): TrailCoord[] {
  if (points.length <= 2) return points.slice();
  const lat0 = toRad(points[0][1]);
  const kx = R * Math.cos(lat0) * (Math.PI / 180);
  const ky = R * (Math.PI / 180);
  const xy = points.map((p) => [p[0] * kx, p[1] * ky] as const);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  const tol2 = toleranceM * toleranceM;
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const [x1, y1] = xy[s];
    const [x2, y2] = xy[e];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1e-9;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const [x, y] = xy[i];
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
      const px = x1 + t * dx - x;
      const py = y1 + t * dy - y;
      const d2 = px * px + py * py;
      if (d2 > maxD) { maxD = d2; idx = i; }
    }
    if (maxD > tol2 && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Simplify with increasing tolerance until the track fits under `maxPoints`. */
export function simplifyTo(points: TrailCoord[], maxPoints = 1500): TrailCoord[] {
  let out = simplify(points, 3);
  let tol = 3;
  while (out.length > maxPoints && tol < 200) {
    tol *= 1.6;
    out = simplify(points, tol);
  }
  return out;
}

/** Insert points so no gap exceeds `stepM` (used before sampling elevation). */
export function densify(points: TrailCoord[], stepM = 60): TrailCoord[] {
  if (points.length < 2) return points.slice();
  const out: TrailCoord[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const d = haversine(a, b);
    const n = Math.floor(d / stepM);
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, null]);
    }
    out.push(b);
  }
  return out;
}

/** Index of the track point closest to [lng, lat]. */
export function nearestIndex(points: TrailCoord[], lng: number, lat: number): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = haversine(points[i], [lng, lat]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Point at a given distance (metres) along the track, interpolated. */
export function pointAtDistance(points: TrailCoord[], dist: number[], target: number): { coord: TrailCoord; index: number } {
  if (!points.length) return { coord: [0, 0, null], index: 0 };
  if (target <= 0) return { coord: points[0], index: 0 };
  const last = points.length - 1;
  if (target >= dist[last]) return { coord: points[last], index: last };
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] <= target) lo = mid; else hi = mid;
  }
  const span = dist[hi] - dist[lo] || 1;
  const t = (target - dist[lo]) / span;
  const a = points[lo];
  const b = points[hi];
  const ele = a[2] != null && b[2] != null ? a[2] + (b[2] - a[2]) * t : a[2] ?? b[2];
  return { coord: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ele], index: lo };
}

/** Initial compass bearing in degrees from a to b. */
export function bearing(a: readonly [number, number, ...unknown[]], b: readonly [number, number, ...unknown[]]): number {
  const φ1 = toRad(a[1]);
  const φ2 = toRad(b[1]);
  const Δλ = toRad(b[0] - a[0]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function bounds(trail: TourTrail): [[number, number], [number, number]] | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  };
  trail.segments.forEach((s) => s.points.forEach((p) => add(p[0], p[1])));
  // POIs only widen the view when there is no track to frame.
  if (!Number.isFinite(minX)) trail.pois.forEach((p) => add(p.lng, p.lat));
  if (!Number.isFinite(minX)) return null;
  return [[minX, minY], [maxX, maxY]];
}

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 10);
}

export function formatDuration(h: number): string {
  if (!Number.isFinite(h) || h <= 0) return '—';
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  if (mm === 60) return `${hh + 1}h`;
  return mm ? `${hh}h ${String(mm).padStart(2, '0')}m` : `${hh}h`;
}

export function hasTrack(trail: TourTrail | null | undefined): boolean {
  return !!trail && trail.segments.some((s) => s.points.length > 1);
}

// ─── Validation (server side, before saving) ─────────────────────────────────

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * Coerce untrusted input into a well-formed TourTrail, dropping anything
 * malformed. Keeps stored JSON bounded (points, POIs, string lengths).
 */
export function sanitizeTrail(input: unknown): TourTrail {
  const src = (input ?? {}) as Record<string, unknown>;
  const segIn = Array.isArray(src.segments) ? src.segments.slice(0, 40) : [];
  const segments: TrailSegment[] = segIn.map((s, i) => {
    const seg = (s ?? {}) as Record<string, unknown>;
    const ptsIn = Array.isArray(seg.points) ? seg.points : [];
    const points: TrailCoord[] = [];
    for (const p of ptsIn) {
      if (!Array.isArray(p)) continue;
      const lng = num(p[0]);
      const lat = num(p[1]);
      if (lng == null || lat == null || Math.abs(lng) > 180 || Math.abs(lat) > 90) continue;
      const ele = num(p[2]);
      points.push([round(lng, 6), round(lat, 6), ele == null ? null : Math.round(ele * 10) / 10]);
    }
    return {
      id: str(seg.id, 40) || uid('s'),
      name: str(seg.name, 120) || `Day ${i + 1}`,
      points: points.length > 5000 ? simplifyTo(points, 5000) : points,
    };
  });
  const poiIn = Array.isArray(src.pois) ? src.pois.slice(0, 200) : [];
  const pois: TrailPoi[] = [];
  for (const raw of poiIn) {
    const p = (raw ?? {}) as Record<string, unknown>;
    const lng = num(p.lng);
    const lat = num(p.lat);
    if (lng == null || lat == null) continue;
    const type = (POI_TYPES as readonly string[]).includes(p.type as string) ? (p.type as PoiType) : 'info';
    const photo = str(p.photoUrl, 500);
    pois.push({
      id: str(p.id, 40) || uid('p'),
      type,
      name: str(p.name, 120),
      description: str(p.description, 2000) || undefined,
      photoUrl: /^https?:\/\//.test(photo) ? photo : undefined,
      lng: round(lng, 6),
      lat: round(lat, 6),
      ele: num(p.ele),
    });
  }
  const ms = (src.manualStats ?? {}) as Record<string, unknown>;
  const manualStats: TourTrail['manualStats'] = {};
  for (const k of ['distanceKm', 'gainM', 'lossM', 'maxEleM', 'durationH'] as const) {
    const v = num(ms[k]);
    if (v != null && v >= 0) manualStats[k] = v;
  }
  return {
    version: 1,
    segments,
    pois,
    ...(Object.keys(manualStats).length ? { manualStats } : {}),
  };
}

function round(v: number, dp: number) {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
