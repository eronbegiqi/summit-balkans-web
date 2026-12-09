'use client';

import type { GeoJSONSource, Map as MlMap, StyleSpecification } from 'maplibre-gl';
import { BASE_LAYERS, buildStyle, type BaseLayer } from '@/lib/trails/map-style';
import { bounds, grades, gradeColor } from '@/lib/trails/geo';
import { POI_META, SEGMENT_COLORS, type TourTrail, type TrailPoi } from '@/lib/trails/types';

export type MapLibre = typeof import('maplibre-gl');

let libPromise: Promise<MapLibre> | null = null;
/**
 * Load maplibre-gl only when a map is actually shown. We use the CSP build with
 * its worker served as a separate static file: the default build turns its
 * worker into a blob from stringified code, which breaks once the bundler
 * transpiles it (helpers like _wrap_native_super aren't in the worker scope).
 * It also keeps the page working under a strict worker-src CSP.
 */
export function loadMapLibre(): Promise<MapLibre> {
  if (!libPromise) {
    libPromise = Promise.all([
      import('maplibre-gl/dist/maplibre-gl-csp.js'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]).then(([m]) => {
      const ml = ((m as unknown as { default?: MapLibre }).default ?? m) as MapLibre;
      ml.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-csp-worker.js', import.meta.url).toString());
      return ml;
    });
    libPromise.catch(() => { libPromise = null; });
  }
  return libPromise;
}

/** One style with all three base maps; switching just toggles visibility. */
export function multiBaseStyle(initial: BaseLayer): StyleSpecification {
  const style = buildStyle(initial);
  const layers = (Object.keys(BASE_LAYERS) as BaseLayer[]).flatMap((key) => {
    const b = BASE_LAYERS[key];
    style.sources[`base-${key}`] = { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
    return [{ id: `base-${key}`, type: 'raster' as const, source: `base-${key}`, layout: { visibility: key === initial ? ('visible' as const) : ('none' as const) } }];
  });
  delete style.sources.base;
  style.layers = [...layers, ...style.layers.filter((l) => l.id !== 'base')];
  return style;
}

export function setBaseLayer(map: MlMap, base: BaseLayer) {
  (Object.keys(BASE_LAYERS) as BaseLayer[]).forEach((key) => {
    if (map.getLayer(`base-${key}`)) map.setLayoutProperty(`base-${key}`, 'visibility', key === base ? 'visible' : 'none');
  });
  if (map.getLayer('hillshade')) map.setPaintProperty('hillshade', 'hillshade-exaggeration', base === 'satellite' ? 0.15 : 0.35);
}

export function setTerrain3D(map: MlMap, on: boolean, exaggeration = 1.2) {
  map.setTerrain(on ? { source: 'dem', exaggeration } : null);
}

export type ColorBy = 'day' | 'grade';

/**
 * Trail as GeoJSON lines. Coloured by day: one feature per segment. Coloured
 * by steepness: each segment is cut into runs of the same grade bucket.
 */
export function trailLines(trail: TourTrail, colorBy: ColorBy, activeId: string | null): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  trail.segments.forEach((seg, i) => {
    if (seg.points.length < 2) return;
    const dim = activeId != null && activeId !== seg.id;
    const base = { segmentId: seg.id, dim: dim ? 1 : 0 };
    if (colorBy === 'day') {
      features.push({
        type: 'Feature',
        properties: { ...base, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] },
        geometry: { type: 'LineString', coordinates: seg.points.map((p) => [p[0], p[1]]) },
      });
      return;
    }
    const g = grades(seg.points, 300);
    let start = 0;
    let color = gradeColor(g[0]);
    for (let k = 1; k <= seg.points.length; k++) {
      const c = k < seg.points.length ? gradeColor(g[k]) : null;
      if (c !== color) {
        const coords = seg.points.slice(start, k + (k < seg.points.length ? 1 : 0)).map((p) => [p[0], p[1]]);
        if (coords.length > 1) features.push({ type: 'Feature', properties: { ...base, color }, geometry: { type: 'LineString', coordinates: coords } });
        start = k;
        color = c ?? color;
      }
    }
  });
  return { type: 'FeatureCollection', features };
}

/** Start/end dots for each segment (day boundaries). */
export function trailEnds(trail: TourTrail): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  trail.segments.forEach((seg, i) => {
    if (seg.points.length < 2) return;
    const color = SEGMENT_COLORS[i % SEGMENT_COLORS.length];
    features.push({ type: 'Feature', properties: { color, kind: 'start' }, geometry: { type: 'Point', coordinates: [seg.points[0][0], seg.points[0][1]] } });
    features.push({ type: 'Feature', properties: { color, kind: 'end' }, geometry: { type: 'Point', coordinates: [seg.points[seg.points.length - 1][0], seg.points[seg.points.length - 1][1]] } });
  });
  return { type: 'FeatureCollection', features };
}

function addArrowImage(map: MlMap) {
  if (map.hasImage('trail-arrow')) return;
  const size = 24;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(8, 6);
  ctx.lineTo(16, 12);
  ctx.lineTo(8, 18);
  ctx.stroke();
  const img = ctx.getImageData(0, 0, size, size);
  map.addImage('trail-arrow', { width: size, height: size, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
}

/** Add (once) the sources and layers that draw a trail. */
export function ensureTrailLayers(map: MlMap) {
  if (map.getSource('trail')) return;
  addArrowImage(map);
  map.addSource('trail', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource('trail-ends', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'trail-casing',
    type: 'line',
    source: 'trail',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#0E1310',
      'line-opacity': ['case', ['==', ['get', 'dim'], 1], 0.25, 0.55],
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 14, 9],
    },
  });
  map.addLayer({
    id: 'trail-line',
    type: 'line',
    source: 'trail',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-opacity': ['case', ['==', ['get', 'dim'], 1], 0.35, 1],
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 5.5],
    },
  });
  map.addLayer({
    id: 'trail-arrows',
    type: 'symbol',
    source: 'trail',
    minzoom: 11,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 90,
      'icon-image': 'trail-arrow',
      'icon-size': 0.9,
      'icon-allow-overlap': true,
      'icon-rotation-alignment': 'map',
    },
    paint: { 'icon-opacity': ['case', ['==', ['get', 'dim'], 1], 0.3, 0.9] },
  });
  map.addLayer({
    id: 'trail-ends',
    type: 'circle',
    source: 'trail-ends',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3.5, 14, 6],
      'circle-color': ['get', 'color'],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  });
}

export function updateTrail(map: MlMap, trail: TourTrail, colorBy: ColorBy, activeId: string | null) {
  ensureTrailLayers(map);
  (map.getSource('trail') as GeoJSONSource).setData(trailLines(trail, colorBy, activeId));
  (map.getSource('trail-ends') as GeoJSONSource).setData(trailEnds(trail));
}

export function fitTrail(map: MlMap, trail: TourTrail, opts: { animate?: boolean; pitch?: number; padding?: number } = {}) {
  const b = bounds(trail);
  if (!b) return;
  const pad = opts.padding ?? 50;
  const pitch = opts.pitch ?? map.getPitch();
  // Fit flat, then tilt: fitBounds with a pitch tends to push the far end of the
  // route off screen, so zoom out a little more the more we tilt.
  const cam = map.cameraForBounds(b, { padding: { top: pad, bottom: pad, left: pad, right: pad }, maxZoom: 15, bearing: 0 });
  if (!cam || cam.zoom == null) return;
  const zoom = cam.zoom - (pitch / 60) * 0.7;
  const target = { center: cam.center, zoom, pitch, bearing: 0 };
  if (opts.animate === false) map.jumpTo(target);
  else map.easeTo({ ...target, duration: 1200 });
}

export function poiMarkerElement(poi: TrailPoi, opts: { selected?: boolean; draggable?: boolean } = {}): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'trail-poi-marker';
  stylePoiMarker(el, poi, opts);
  return el;
}

/**
 * (Re)style a POI marker in place. Sets individual properties rather than
 * cssText, which would wipe the transform MapLibre uses to position markers.
 */
export function stylePoiMarker(el: HTMLElement, poi: TrailPoi, opts: { selected?: boolean; draggable?: boolean } = {}) {
  const meta = POI_META[poi.type];
  el.setAttribute('aria-label', `${meta.label}: ${poi.name || 'Unnamed'}`);
  Object.assign(el.style, {
    width: '34px', height: '34px', borderRadius: '9999px', display: 'grid', placeItems: 'center',
    fontSize: '17px', lineHeight: '1', background: meta.color, border: '2.5px solid #fff',
    boxShadow: '0 2px 8px rgba(0,0,0,.35)', cursor: opts.draggable ? 'grab' : 'pointer', padding: '0',
    outline: opts.selected ? '3px solid #facc15' : 'none', outlineOffset: '2px',
  });
  el.textContent = meta.emoji;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function poiPopupHtml(poi: TrailPoi): string {
  const meta = POI_META[poi.type];
  const photo = poi.photoUrl
    ? `<img src="${escapeHtml(poi.photoUrl)}" alt="" style="display:block;width:100%;height:140px;object-fit:cover;border-radius:10px 10px 0 0" loading="lazy"/>`
    : '';
  const ele = poi.ele != null ? ` · ${Math.round(poi.ele).toLocaleString('en-GB')} m` : '';
  const desc = poi.description
    ? `<p style="margin:6px 0 0;font-size:13px;line-height:1.45;color:#3f4a44">${escapeHtml(poi.description)}</p>`
    : '';
  return `${photo}<div style="padding:10px 12px 12px">
    <div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${meta.color};font-weight:700">${meta.emoji} ${meta.label}${ele}</div>
    <div style="font-weight:700;font-size:15px;margin-top:2px;color:#0E1310">${escapeHtml(poi.name || 'Unnamed')}</div>${desc}</div>`;
}

export const isTouchDevice = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/**
 * MapLibre opens the compact attribution the first time credits arrive (and
 * again if the map turns compact on resize), covering our on-map controls on
 * small screens. Collapse it each time it switches into compact mode; the (i)
 * button still opens it on demand.
 */
export function collapseAttribution(map: MlMap) {
  const el = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
  if (!el) return;
  let wasCompact = el.classList.contains('maplibregl-compact');
  if (wasCompact) el.classList.remove('maplibregl-compact-show');
  const mo = new MutationObserver(() => {
    const compact = el.classList.contains('maplibregl-compact');
    if (compact && !wasCompact) el.classList.remove('maplibregl-compact-show');
    wasCompact = compact;
  });
  mo.observe(el, { attributes: true, attributeFilter: ['class'] });
  map.once('remove', () => mo.disconnect());
}
