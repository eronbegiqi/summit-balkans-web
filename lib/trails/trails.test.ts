import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as geo from './geo';
import { parseGpx, toGpx, guessPoiType } from './gpx';
import type { TrailCoord } from './types';

test('haversine: 1 degree of latitude ≈ 111.2 km', () => {
  const d = geo.haversine([19.8, 42.0], [19.8, 43.0]);
  assert.ok(Math.abs(d - 111195) < 50, String(d));
});

test('gainLoss ignores noise below threshold', () => {
  const noisy = [1000, 1001, 999, 1002, 1000, 1001, 999];
  assert.deepEqual(geo.gainLoss(noisy), { gain: 0, loss: 0 });
  assert.deepEqual(geo.gainLoss([1000, 1100, 1050, 1200, null, 1150]), { gain: 250, loss: 100 });
});

test('hikingHours DIN 33466', () => {
  // 12 km, 600 up, 600 down: horiz 3h, vert 2+1.2=3.2h → 3.2 + 1.5 = 4.7
  assert.ok(Math.abs(geo.hikingHours(12, 600, 600) - 4.7) < 1e-9);
});

test('segment stats on a 10% climb', () => {
  const pts: TrailCoord[] = [];
  for (let i = 0; i <= 100; i++) pts.push([19.8, 42 + i * 0.0001, 1000 + i * 1.112]); // ~11.12 m per step, +1.112 m
  const s = geo.segmentStats(pts);
  assert.ok(Math.abs(s.distanceKm - 1.112) < 0.01, String(s.distanceKm));
  assert.ok(Math.abs(s.gainM - 111) <= 6, String(s.gainM));
  assert.equal(s.lossM, 0);
  assert.ok(s.maxGradePct >= 9 && s.maxGradePct <= 10, String(s.maxGradePct));
  assert.equal(s.minEleM, 1000);
  assert.equal(s.maxEleM, 1111);
});

test('trailStats sums segments and honours manual overrides', () => {
  const seg = (lat: number): TrailCoord[] => [[19.8, lat, 1000], [19.8, lat + 0.01, 1200]];
  const t = { version: 1 as const, segments: [{ id: 'a', name: 'A', points: seg(42) }, { id: 'b', name: 'B', points: seg(42.1) }], pois: [] };
  const s = geo.trailStats(t);
  assert.ok(Math.abs(s.distanceKm - 2.224) < 0.01);
  assert.equal(s.gainM, 400);
  const s2 = geo.trailStats({ ...t, manualStats: { distanceKm: 5, gainM: 999 } });
  assert.equal(s2.distanceKm, 5);
  assert.equal(s2.gainM, 999);
  assert.equal(s2.computed.gainM, 400);
});

test('simplify keeps endpoints and drops collinear points', () => {
  const line: TrailCoord[] = Array.from({ length: 50 }, (_, i) => [19 + i * 0.001, 42, null]);
  const out = geo.simplify(line, 1);
  assert.equal(out.length, 2);
  const zig: TrailCoord[] = [[19, 42, null], [19.001, 42.001, null], [19.002, 42, null]];
  assert.equal(geo.simplify(zig, 1).length, 3);
  const big: TrailCoord[] = Array.from({ length: 5000 }, (_, i) => [19 + i * 0.0001, 42 + Math.sin(i / 3) * 0.0002, null]);
  assert.ok(geo.simplifyTo(big, 800).length <= 800);
});

test('densify inserts points every ~step', () => {
  const out = geo.densify([[19.8, 42, 1], [19.8, 42.01, 2]], 100); // 1112 m
  assert.equal(out.length, 13);
  assert.equal(out[0][2], 1);
  assert.equal(out.at(-1)![2], 2);
});

test('pointAtDistance interpolates', () => {
  const pts: TrailCoord[] = [[0, 0, 0], [0, 1, 100]];
  const d = geo.cumulativeDistances(pts);
  const { coord } = geo.pointAtDistance(pts, d, d[1] / 2);
  assert.ok(Math.abs(coord[1] - 0.5) < 1e-9);
  assert.equal(coord[2], 50);
});

test('effortLevel', () => {
  assert.equal(geo.effortLevel({ distanceKm: 6, gainM: 200, maxGradePct: 10 }).level, 1);
  assert.equal(geo.effortLevel({ distanceKm: 18, gainM: 1100, maxGradePct: 20 }).level, 4);
  assert.equal(geo.effortLevel({ distanceKm: 120, gainM: 7000, maxGradePct: 30 }, 10).level, 3);
});

test('sanitizeTrail drops junk and bounds input', () => {
  const t = geo.sanitizeTrail({
    segments: [{ name: 'x'.repeat(500), points: [[19.1234567, 42.1, 1000.123], ['a', 1], [500, 1], [19, 42]] }, 'junk'],
    pois: [{ type: 'bogus', name: 'P', lng: 19, lat: 42, photoUrl: 'javascript:alert(1)' }, { name: 'no coords' }],
    manualStats: { distanceKm: 12, gainM: -5, lossM: 'x' },
    extra: 'ignored',
  });
  assert.equal(t.segments.length, 2);
  assert.equal(t.segments[0].name.length, 120);
  assert.deepEqual(t.segments[0].points, [[19.123457, 42.1, 1000.1], [19, 42, null]]);
  assert.equal(t.pois.length, 1);
  assert.equal(t.pois[0].type, 'info');
  assert.equal(t.pois[0].photoUrl, undefined);
  assert.deepEqual(t.manualStats, { distanceKm: 12 });
  assert.deepEqual(geo.sanitizeTrail(null), { version: 1, segments: [], pois: [] });
});

const GPX = `<?xml version="1.0"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Theth &amp; Valbona</name></metadata>
  <wpt lat="42.4210" lon="19.7720"><ele>1812</ele><name>Valbona Pass</name><sym>Summit</sym><desc>Qafa e Valbonës &lt;b&gt;views&lt;/b&gt;</desc></wpt>
  <wpt lat="42.40" lon="19.78"><name>Spring</name><sym>Drinking Water</sym></wpt>
  <trk><name>Day 1</name><trkseg>
    <trkpt lat="42.3950" lon="19.7740"><ele>750</ele></trkpt>
    <trkpt lat="42.4050" lon="19.7730"><ele>1200</ele></trkpt>
    <trkpt lat="42.4210" lon="19.7720"/>
  </trkseg></trk>
  <trk><name>Day 2</name><trkseg><trkpt lat="42.43" lon="19.80"><ele>1000</ele></trkpt><trkpt lat="42.45" lon="19.85"><ele>900</ele></trkpt></trkseg></trk>
  <rte><name>Planned</name><rtept lat="42.5" lon="19.9"/><rtept lat="42.51" lon="19.91"/></rte>
</gpx>`;

test('parseGpx reads tracks, routes and waypoints', () => {
  const r = parseGpx(GPX);
  assert.equal(r.name, 'Theth & Valbona');
  assert.deepEqual(r.segments.map((s) => s.name), ['Day 1', 'Day 2', 'Planned']);
  assert.deepEqual(r.segments[0].points[0], [19.774, 42.395, 750]);
  assert.equal(r.segments[0].points[2][2], null);
  assert.equal(r.pois.length, 2);
  assert.equal(r.pois[0].type, 'summit');
  assert.equal(r.pois[0].ele, 1812);
  assert.equal(r.pois[0].description, 'Qafa e Valbonës views');
  assert.equal(r.pois[1].type, 'water');
});

test('parseGpx splits one track with several trksegs and handles prefixes', () => {
  const xml = `<gpx:gpx xmlns:gpx="x"><gpx:trk><gpx:name>T</gpx:name><gpx:trkseg><gpx:trkpt lon="1" lat="2"/><gpx:trkpt lon="1.1" lat="2.1"/></gpx:trkseg><gpx:trkseg><gpx:trkpt lon="3" lat="4"/><gpx:trkpt lon="3.1" lat="4.1"/></gpx:trkseg></gpx:trk></gpx:gpx>`;
  const r = parseGpx(xml);
  assert.deepEqual(r.segments.map((s) => s.name), ['T · part 1', 'T · part 2']);
  assert.deepEqual(r.segments[1].points[0], [3, 4, null]);
});

test('parseGpx rejects non-GPX and empty files', () => {
  assert.throws(() => parseGpx('<kml></kml>'), /not a GPX/);
  assert.throws(() => parseGpx('<gpx></gpx>'), /No track/);
});

test('toGpx round-trips', () => {
  const r = parseGpx(GPX);
  const again = parseGpx(toGpx({ version: 1, segments: r.segments, pois: r.pois }, 'A & B'));
  assert.equal(again.name, 'A & B');
  assert.deepEqual(again.segments.map((s) => s.points), r.segments.map((s) => s.points));
  assert.deepEqual(again.pois.map((p) => [p.name, p.lat, p.lng, p.ele]), r.pois.map((p) => [p.name, p.lat, p.lng, p.ele]));
});

test('guessPoiType', () => {
  assert.equal(guessPoiType('Lodge'), 'hut');
  assert.equal(guessPoiType(null, 'Qafa Pejës'), 'pass');
  assert.equal(guessPoiType('random'), 'info');
  assert.equal(guessPoiType('Drinking Water', null, 'Spring below the pass'), 'water');
});

test('grades are windowed (no spikes from a single noisy point)', () => {
  const pts: TrailCoord[] = [];
  for (let i = 0; i <= 60; i++) pts.push([19.8, 42 + i * 0.0001, i === 30 ? 1030 : 1000]);
  const g = geo.grades(pts);
  assert.ok(Math.max(...g.map(Math.abs)) < 25, String(Math.max(...g)));
});
