import { simplifyTo, uid } from './geo';
import type { PoiType, TourTrail, TrailCoord, TrailPoi, TrailSegment } from './types';

/**
 * Minimal GPX 1.0/1.1 reader. Regex-based so it runs the same in the browser and
 * in Node (no DOMParser), and tolerates the namespace prefixes some apps emit.
 *
 * - Each <trk> becomes a segment (its <trkseg>s are joined); if a file has one
 *   track with several <trkseg>s, each trkseg becomes its own segment instead.
 * - <rte>s become segments too (planned routes exported by e.g. Komoot).
 * - <wpt>s become points of interest.
 */

const TAG = (name: string) => `(?:[a-zA-Z0-9_]+:)?${name}`;

function blocks(xml: string, name: string): string[] {
  const re = new RegExp(`<${TAG(name)}\\b[^>]*>([\\s\\S]*?)<\\/${TAG(name)}>`, 'g');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[0]);
  return out;
}

function attr(tag: string, name: string): number | null {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`));
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) ? v : null;
}

function child(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${TAG(name)}\\b[^>]*>([\\s\\S]*?)<\\/${TAG(name)}>`));
  return m ? decode(m[1].trim()) : null;
}

function decode(s: string): string {
  return s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}

function points(xml: string, name: string): TrailCoord[] {
  // Self-closing (<trkpt lat=".." lon=".."/>) or with children.
  const re = new RegExp(`<${TAG(name)}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${TAG(name)}>)`, 'g');
  const out: TrailCoord[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const lat = attr(m[1], 'lat');
    const lon = attr(m[1], 'lon');
    if (lat == null || lon == null) continue;
    const eleRaw = m[2] ? child(m[2], 'ele') : null;
    const ele = eleRaw != null ? parseFloat(eleRaw) : NaN;
    out.push([lon, lat, Number.isFinite(ele) ? ele : null]);
  }
  return out;
}

const SYM_TO_TYPE: Array<[RegExp, PoiType]> = [
  [/summit|peak|maja|mountain/i, 'summit'],
  [/pass|qafa|saddle|col\b/i, 'pass'],
  [/view|scenic|panorama/i, 'viewpoint'],
  [/waterfall|cascade/i, 'waterfall'],
  [/lake|liqen|jezero/i, 'lake'],
  [/water|spring|drinking|fountain|burim/i, 'water'],
  [/hut|lodge|guest|hotel|house|shelter|bujtin/i, 'hut'],
  [/camp/i, 'camp'],
  [/village|town|city/i, 'village'],
  [/border/i, 'border'],
  [/danger|caution|warning|exposed/i, 'warning'],
  [/photo|camera/i, 'photo'],
  [/start|trailhead/i, 'start'],
  [/finish|end\b/i, 'finish'],
];

/** Hints in priority order (GPX <sym>, then <type>, then the name): the first one that matches wins. */
export function guessPoiType(...hints: Array<string | null | undefined>): PoiType {
  for (const hint of hints) {
    if (!hint) continue;
    for (const [re, type] of SYM_TO_TYPE) if (re.test(hint)) return type;
  }
  return 'info';
}

export type GpxResult = {
  name: string | null;
  segments: TrailSegment[];
  pois: TrailPoi[];
  pointCount: number;
};

export function parseGpx(xml: string, opts: { maxPointsPerSegment?: number } = {}): GpxResult {
  if (!/<(?:[a-zA-Z0-9_]+:)?gpx\b/.test(xml)) throw new Error('This file is not a GPX file.');
  const maxPts = opts.maxPointsPerSegment ?? 1500;
  const segs: Array<{ name: string | null; pts: TrailCoord[] }> = [];

  const trks = blocks(xml, 'trk');
  if (trks.length === 1) {
    const trkName = child(trks[0].replace(/<(?:[a-zA-Z0-9_]+:)?trkseg[\s\S]*$/, ''), 'name');
    const trksegs = blocks(trks[0], 'trkseg');
    trksegs.forEach((s, i) =>
      segs.push({ name: trksegs.length > 1 ? `${trkName ?? 'Track'} · part ${i + 1}` : trkName, pts: points(s, 'trkpt') }),
    );
  } else {
    for (const t of trks) {
      const name = child(t.replace(/<(?:[a-zA-Z0-9_]+:)?trkseg[\s\S]*$/, ''), 'name');
      segs.push({ name, pts: blocks(t, 'trkseg').flatMap((s) => points(s, 'trkpt')) });
    }
  }
  for (const r of blocks(xml, 'rte')) {
    const name = child(r.replace(/<(?:[a-zA-Z0-9_]+:)?rtept[\s\S]*$/, ''), 'name');
    segs.push({ name, pts: points(r, 'rtept') });
  }

  const pois: TrailPoi[] = [];
  const wre = new RegExp(`<${TAG('wpt')}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${TAG('wpt')}>)`, 'g');
  let m: RegExpExecArray | null;
  while ((m = wre.exec(xml))) {
    const lat = attr(m[1], 'lat');
    const lon = attr(m[1], 'lon');
    if (lat == null || lon == null) continue;
    const body = m[2] ?? '';
    const name = child(body, 'name') ?? 'Waypoint';
    const desc = child(body, 'desc') ?? child(body, 'cmt');
    const sym = child(body, 'sym');
    const type = child(body, 'type');
    const ele = parseFloat(child(body, 'ele') ?? '');
    pois.push({
      id: uid('p'),
      type: guessPoiType(sym, type, name),
      name: name.slice(0, 120),
      description: desc ? desc.replace(/<[^>]+>/g, '').slice(0, 2000) : undefined,
      lng: lon,
      lat,
      ele: Number.isFinite(ele) ? ele : null,
    });
  }

  const usable = segs.filter((s) => s.pts.length > 1);
  if (!usable.length && !pois.length) throw new Error('No track, route or waypoints found in this GPX file.');
  const pointCount = usable.reduce((n, s) => n + s.pts.length, 0);
  const docName = child(xml.replace(/<(?:[a-zA-Z0-9_]+:)?(trk|rte|wpt)\b[\s\S]*$/, ''), 'name');

  return {
    name: docName,
    pointCount,
    pois,
    segments: usable.map((s, i) => ({
      id: uid('s'),
      name: s.name ?? (usable.length > 1 ? `Day ${i + 1}` : docName ?? 'Route'),
      points: simplifyTo(s.pts, maxPts),
    })),
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toGpx(trail: TourTrail, name = 'Summit Balkans route'): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Summit Balkans" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${esc(name)}</name></metadata>`,
  ];
  for (const p of trail.pois) {
    lines.push(`  <wpt lat="${p.lat}" lon="${p.lng}">`);
    if (p.ele != null) lines.push(`    <ele>${p.ele}</ele>`);
    lines.push(`    <name>${esc(p.name)}</name>`);
    if (p.description) lines.push(`    <desc>${esc(p.description)}</desc>`);
    lines.push(`    <type>${p.type}</type>`, '  </wpt>');
  }
  for (const s of trail.segments) {
    lines.push('  <trk>', `    <name>${esc(s.name)}</name>`, '    <trkseg>');
    for (const [lng, lat, ele] of s.points) {
      lines.push(ele != null ? `      <trkpt lat="${lat}" lon="${lng}"><ele>${ele}</ele></trkpt>` : `      <trkpt lat="${lat}" lon="${lng}"/>`);
    }
    lines.push('    </trkseg>', '  </trk>');
  }
  lines.push('</gpx>');
  return lines.join('\n');
}
