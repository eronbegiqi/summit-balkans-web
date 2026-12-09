'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MlMap, MapMouseEvent, MapTouchEvent, Marker } from 'maplibre-gl';
import {
  ArrowClockwiseIcon, ArrowCounterClockwiseIcon, ArrowDownIcon, ArrowsLeftRightIcon, ArrowUpIcon, CornersInIcon, CornersOutIcon,
  CubeIcon, DownloadSimpleIcon, HandGrabbingIcon, MagnetIcon, MapPinIcon, MountainsIcon, PencilSimpleIcon, PlusIcon,
  ScissorsIcon, SpinnerGapIcon, TrashIcon, UploadSimpleIcon, CrosshairIcon, GitMergeIcon, XIcon,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { ElevationProfile } from './ElevationProfile';
import { collapseAttribution, fitTrail, loadMapLibre, multiBaseStyle, poiMarkerElement, stylePoiMarker, setBaseLayer, setTerrain3D, updateTrail } from './map-core';
import { ImageUploader } from '@/components/admin/image-uploader';
import { BASE_LAYERS, type BaseLayer } from '@/lib/trails/map-style';
import { elevationsFor } from '@/lib/trails/elevation';
import { routeLeg } from '@/lib/trails/routing';
import { parseGpx, toGpx, type GpxResult } from '@/lib/trails/gpx';
import {
  cumulativeDistances, densify, formatDuration, pointAtDistance, segmentStats, simplify, simplifyTo, trailStats, uid,
} from '@/lib/trails/geo';
import {
  POI_META, POI_TYPES, SEGMENT_COLORS, type PoiType, type TourTrail, type TrailCoord, type TrailPoi, type TrailSegment, type TrailStats,
} from '@/lib/trails/types';
import { cn } from '@/lib/utils';

type Mode = 'pan' | 'draw' | 'poi';
type Panel = 'route' | 'pois' | 'stats';

type Props = {
  value: TourTrail;
  onChange: (next: TourTrail) => void;
  /** Copy computed totals into the tour's own fields. */
  onApplyStats?: (stats: { distanceKm: number; maxElevationM: number | null }) => void;
  tourDays?: number;
};

const MAX_EDITABLE_VERTICES = 1500;
const HISTORY_LIMIT = 60;

export function TrailEditor({ value, onChange, onApplyStats, tourDays }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const cursorRef = useRef<Marker | null>(null);

  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>('pan');
  const [panel, setPanel] = useState<Panel>('route');
  const [snap, setSnap] = useState(true);
  const [base, setBase] = useState<BaseLayer>('topo');
  const [is3D, setIs3D] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [activeSegId, setActiveSegId] = useState<string | null>(value.segments[0]?.id ?? null);
  const [selectedVertex, setSelectedVertex] = useState<number | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const [importPreview, setImportPreview] = useState<(GpxResult & { fileName: string }) | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [, force] = useState(0);

  // Latest values for map event handlers registered once.
  const valueRef = useRef(value);
  valueRef.current = value;
  const stateRef = useRef({ mode, snap, activeSegId, selectedVertex });
  stateRef.current = { mode, snap, activeSegId, selectedVertex };

  // ── History ──────────────────────────────────────────────────────────────
  const undoRef = useRef<TourTrail[]>([]);
  const redoRef = useRef<TourTrail[]>([]);
  const commit = useCallback((next: TourTrail) => {
    undoRef.current.push(valueRef.current);
    if (undoRef.current.length > HISTORY_LIMIT) undoRef.current.shift();
    redoRef.current = [];
    valueRef.current = next;
    onChange(next);
    force((n) => n + 1);
  }, [onChange]);
  /** Update without a history entry (async elevation fills, live drags). */
  const replace = useCallback((next: TourTrail) => { valueRef.current = next; onChange(next); }, [onChange]);
  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(valueRef.current);
    valueRef.current = prev;
    onChange(prev);
    setSelectedVertex(null);
    force((n) => n + 1);
  }, [onChange]);
  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(valueRef.current);
    valueRef.current = next;
    onChange(next);
    force((n) => n + 1);
  }, [onChange]);

  const activeSeg = value.segments.find((s) => s.id === activeSegId) ?? null;
  const activeIndex = activeSeg ? value.segments.indexOf(activeSeg) : -1;

  // Keep a valid active segment.
  useEffect(() => {
    if (!value.segments.some((s) => s.id === activeSegId)) setActiveSegId(value.segments[0]?.id ?? null);
  }, [value.segments, activeSegId]);

  // ── Segment helpers ──────────────────────────────────────────────────────
  function updateSegment(id: string, fn: (s: TrailSegment) => TrailSegment, opts: { history?: boolean } = {}) {
    const cur = valueRef.current;
    const next = { ...cur, segments: cur.segments.map((s) => (s.id === id ? fn(s) : s)) };
    (opts.history === false ? replace : commit)(next);
  }

  function addSegment(points: TrailCoord[] = []) {
    const cur = valueRef.current;
    const seg: TrailSegment = { id: uid('s'), name: `Day ${cur.segments.length + 1}`, points };
    commit({ ...cur, segments: [...cur.segments, seg] });
    setActiveSegId(seg.id);
    setSelectedVertex(null);
    return seg;
  }

  // ── Map setup ────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    let map: MlMap | null = null;
    loadMapLibre().then((ml) => {
      if (cancelled || !containerRef.current) return;
      libRef.current = ml;
      const first = valueRef.current.segments[0]?.points[0] ?? (valueRef.current.pois[0] ? [valueRef.current.pois[0].lng, valueRef.current.pois[0].lat] : null);
      map = new ml.Map({
        container: containerRef.current,
        style: multiBaseStyle('topo'),
        center: first ? [first[0], first[1]] : [19.85, 42.45], // Albanian Alps
        zoom: first ? 12 : 9,
        maxPitch: 80,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'bottom-right');
      map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');
      map.once('style.load', () => {
        if (!map) return;
        updateTrail(map, valueRef.current, 'day', stateRef.current.activeSegId);
        collapseAttribution(map);
        map.addSource('vertices', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({
          id: 'vertices',
          type: 'circle',
          source: 'vertices',
          paint: {
            // Small beads when zoomed out so dense tracks stay readable; full handles up close.
            // (A zoom expression must be the top-level interpolate, so the cases go inside it.)
            'circle-radius': ['interpolate', ['linear'], ['zoom'],
              10, ['case', ['==', ['get', 'selected'], 1], 8, ['==', ['get', 'end'], 1], 5, 1.5],
              13, ['case', ['==', ['get', 'selected'], 1], 8, ['==', ['get', 'end'], 1], 6, 3],
              15, ['case', ['==', ['get', 'selected'], 1], 9, ['==', ['get', 'end'], 1], 7, 5]],
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'],
              10, ['case', ['==', ['get', 'selected'], 1], 3, 1],
              13, ['case', ['==', ['get', 'selected'], 1], 3, 2]],
            'circle-color': ['case', ['==', ['get', 'selected'], 1], '#facc15', '#ffffff'],
            'circle-stroke-color': ['get', 'color'],
          },
        });
        fitTrail(map, valueRef.current, { animate: false, padding: 40 });
        const el = document.createElement('div');
        el.style.cssText = 'width:14px;height:14px;border-radius:50%;background:#fff;border:3px solid #e4572e;box-shadow:0 1px 4px rgba(0,0,0,.4);display:none;pointer-events:none';
        cursorRef.current = new ml.Marker({ element: el }).setLngLat([0, 0]).addTo(map);
        bindInteractions(map);
        setReady(true);
      });
    }).catch(() => toast.error('Map failed to load'));
    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Click / drag handling, registered once and reading state from refs. */
  function bindInteractions(map: MlMap) {
    let dragging: { segId: string; index: number } | null = null;

    const vertexAt = (e: MapMouseEvent | MapTouchEvent) => {
      if (!map.getLayer('vertices')) return null;
      const pad = e.type.startsWith('touch') ? 14 : 7;
      const box: [[number, number], [number, number]] = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]];
      // Several beads can sit inside the hit box on a dense track: take the closest.
      let best: number | null = null;
      let bestD = Infinity;
      for (const f of map.queryRenderedFeatures(box, { layers: ['vertices'] })) {
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
        const p = map.project([lng, lat]);
        const d = (p.x - e.point.x) ** 2 + (p.y - e.point.y) ** 2;
        if (d < bestD) { bestD = d; best = Number(f.properties?.index); }
      }
      return best;
    };

    const startDrag = (e: MapMouseEvent | MapTouchEvent) => {
      const { mode: m, activeSegId: segId } = stateRef.current;
      if (m === 'poi' || !segId) return;
      if ('points' in e && (e as MapTouchEvent).points.length > 1) return;
      const idx = vertexAt(e);
      if (idx == null) return;
      e.preventDefault();
      dragging = { segId, index: idx };
      undoRef.current.push(valueRef.current); // one history entry per drag
      redoRef.current = [];
      setSelectedVertex(idx);
      map.getCanvas().style.cursor = 'grabbing';
    };
    const moveDrag = (e: MapMouseEvent | MapTouchEvent) => {
      if (!dragging) {
        if (e.type === 'mousemove') {
          const over = stateRef.current.mode !== 'poi' && vertexAt(e) != null;
          map.getCanvas().style.cursor = over ? 'grab' : stateRef.current.mode === 'pan' ? '' : 'crosshair';
        }
        return;
      }
      const { lng, lat } = e.lngLat;
      const { segId, index } = dragging;
      const cur = valueRef.current;
      replace({
        ...cur,
        segments: cur.segments.map((s) =>
          s.id === segId ? { ...s, points: s.points.map((p, i) => (i === index ? ([lng, lat, null] as TrailCoord) : p)) } : s,
        ),
      });
    };
    const endDrag = () => {
      if (!dragging) return;
      dragging = null;
      map.getCanvas().style.cursor = '';
      force((n) => n + 1);
    };

    map.on('mousedown', startDrag);
    map.on('touchstart', startDrag);
    map.on('mousemove', moveDrag);
    map.on('touchmove', moveDrag);
    map.on('mouseup', endDrag);
    map.on('touchend', endDrag);

    map.on('click', async (e) => {
      const { mode: m, snap: useSnap } = stateRef.current;
      const vIdx = vertexAt(e);
      if (m !== 'poi' && vIdx != null) { setSelectedVertex(vIdx); return; }

      if (m === 'pan') {
        const hit = map.queryRenderedFeatures(e.point, { layers: ['trail-line'] })[0];
        if (hit?.properties?.segmentId) { setActiveSegId(String(hit.properties.segmentId)); setPanel('route'); }
        setSelectedVertex(null);
        return;
      }

      const { lng, lat } = e.lngLat;
      if (m === 'poi') {
        const cur = valueRef.current;
        const poi: TrailPoi = { id: uid('p'), type: cur.pois.length === 0 ? 'start' : 'viewpoint', name: '', lng, lat, ele: null };
        commit({ ...cur, pois: [...cur.pois, poi] });
        setSelectedPoiId(poi.id);
        setPanel('pois');
        return;
      }

      // Draw: append to the active day (creating one if needed).
      let segId = stateRef.current.activeSegId;
      let seg = valueRef.current.segments.find((s) => s.id === segId);
      if (!seg) { seg = addSegment(); segId = seg.id; }
      const last = seg.points[seg.points.length - 1];
      let leg: TrailCoord[] = [[lng, lat, null]];
      if (last && useSnap) {
        setBusy((b) => b + 1);
        const routed = await routeLeg([last[0], last[1]], [lng, lat]);
        setBusy((b) => b - 1);
        // BRouter returns a point every few metres; 4 m tolerance keeps the shape with far fewer points.
        if (routed && routed.length > 1) leg = simplify(routed, 4).slice(1);
        else toast.message('No footpath found here, drew a straight line instead');
      } else if (last) {
        // Straight legs get intermediate points so the profile follows the ground.
        leg = densify([last, [lng, lat, null]], 50).slice(1);
      }
      const id = segId!;
      const cur = valueRef.current;
      commit({ ...cur, segments: cur.segments.map((s) => (s.id === id ? { ...s, points: [...s.points, ...leg] } : s)) });
      setSelectedVertex(null);
    });
  }

  // ── Sync to map ──────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    updateTrail(map, value, 'day', activeSegId);
    const src = map.getSource('vertices') as GeoJSONSource | undefined;
    const pts = activeSeg?.points ?? [];
    const color = SEGMENT_COLORS[Math.max(0, activeIndex) % SEGMENT_COLORS.length];
    const editable = pts.length <= MAX_EDITABLE_VERTICES;
    src?.setData({
      type: 'FeatureCollection',
      features: pts
        .map((p, i) => ({ p, i }))
        .filter(({ i }) => editable || i === 0 || i === pts.length - 1 || i === selectedVertex)
        .map(({ p, i }) => ({
          type: 'Feature' as const,
          properties: { index: i, color, selected: i === selectedVertex ? 1 : 0, end: i === 0 || i === pts.length - 1 ? 1 : 0 },
          geometry: { type: 'Point' as const, coordinates: [p[0], p[1]] },
        })),
    });
  }, [ready, value, activeSegId, activeSeg, activeIndex, selectedVertex]);

  useEffect(() => { if (ready && mapRef.current) setBaseLayer(mapRef.current, base); }, [ready, base]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    setTerrain3D(map, is3D, 1.3);
    map.easeTo({ pitch: is3D ? 60 : 0, duration: 700 });
  }, [ready, is3D]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = mode === 'pan' ? '' : 'crosshair';
  }, [mode, ready]);
  useEffect(() => { requestAnimationFrame(() => mapRef.current?.resize()); }, [expanded]);

  // POI markers (draggable)
  useEffect(() => {
    const map = mapRef.current;
    const ml = libRef.current;
    if (!ready || !map || !ml) return;
    const seen = new Set<string>();
    for (const poi of value.pois) {
      seen.add(poi.id);
      const existing = markersRef.current.get(poi.id);
      if (existing) {
        existing.setLngLat([poi.lng, poi.lat]);
        stylePoiMarker(existing.getElement(), poi, { selected: poi.id === selectedPoiId, draggable: true });
        continue;
      }
      const el = poiMarkerElement(poi, { selected: poi.id === selectedPoiId, draggable: true });
      el.addEventListener('click', (ev) => { ev.stopPropagation(); setSelectedPoiId(poi.id); setPanel('pois'); });
      const marker = new ml.Marker({ element: el, draggable: true, anchor: 'center' }).setLngLat([poi.lng, poi.lat]).addTo(map);
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat();
        const cur = valueRef.current;
        commit({ ...cur, pois: cur.pois.map((p) => (p.id === poi.id ? { ...p, lng, lat, ele: null } : p)) });
      });
      markersRef.current.set(poi.id, marker);
    }
    markersRef.current.forEach((m, id) => { if (!seen.has(id)) { m.remove(); markersRef.current.delete(id); } });
  }, [ready, value.pois, selectedPoiId, commit]);

  // ── Automatic elevations: fill any point or POI that has none ────────────
  useEffect(() => {
    const missingPts = value.segments.reduce((n, s) => n + s.points.filter((p) => p[2] == null).length, 0);
    const missingPois = value.pois.filter((p) => p.ele == null).length;
    if (!missingPts && !missingPois) return;
    const t = setTimeout(async () => {
      setBusy((b) => b + 1);
      try {
        const cur = valueRef.current;
        const coords: Array<[number, number]> = [];
        cur.segments.forEach((s) => s.points.forEach((p) => { if (p[2] == null) coords.push([p[0], p[1]]); }));
        cur.pois.forEach((p) => { if (p.ele == null) coords.push([p.lng, p.lat]); });
        const eles = await elevationsFor(coords);
        const lookup = new Map<string, number | null>();
        coords.forEach((c, i) => lookup.set(`${c[0]},${c[1]}`, eles[i]));
        const latest = valueRef.current;
        replace({
          ...latest,
          segments: latest.segments.map((s) => ({
            ...s,
            points: s.points.map((p) => (p[2] == null && lookup.get(`${p[0]},${p[1]}`) != null ? [p[0], p[1], lookup.get(`${p[0]},${p[1]}`)!] : p)),
          })),
          pois: latest.pois.map((p) => (p.ele == null && lookup.get(`${p.lng},${p.lat}`) != null ? { ...p, ele: lookup.get(`${p.lng},${p.lat}`)! } : p)),
        });
      } finally {
        setBusy((b) => b - 1);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [value, replace]);

  // ── Keyboard shortcuts ───────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) return;
      if (!rootRef.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && stateRef.current.selectedVertex != null) { e.preventDefault(); deleteVertex(); }
      else if (e.key === 'Escape') { setMode('pan'); setSelectedVertex(null); setExpanded(false); }
      else if (e.key === 'd' && !mod) setMode('draw');
      else if (e.key === 'p' && !mod) setMode('poi');
      else if (e.key === 'm' && !mod) setMode('pan');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo]);

  // ── Actions ──────────────────────────────────────────────────────────────
  function deleteVertex() {
    const idx = stateRef.current.selectedVertex;
    const segId = stateRef.current.activeSegId;
    if (idx == null || !segId) return;
    updateSegment(segId, (s) => ({ ...s, points: s.points.filter((_, i) => i !== idx) }));
    setSelectedVertex(null);
  }

  function splitAtVertex() {
    if (selectedVertex == null || !activeSeg) return;
    const idx = selectedVertex;
    if (idx <= 0 || idx >= activeSeg.points.length - 1) { toast.error('Pick a point in the middle of the day to split'); return; }
    const cur = valueRef.current;
    const pos = cur.segments.indexOf(activeSeg);
    const a: TrailSegment = { ...activeSeg, points: activeSeg.points.slice(0, idx + 1) };
    const b: TrailSegment = { id: uid('s'), name: `${activeSeg.name} (part 2)`, points: activeSeg.points.slice(idx) };
    const segments = [...cur.segments];
    segments.splice(pos, 1, a, b);
    commit({ ...cur, segments });
    setActiveSegId(b.id);
    setSelectedVertex(null);
  }

  function mergeWithNext(seg: TrailSegment) {
    const cur = valueRef.current;
    const i = cur.segments.indexOf(seg);
    const next = cur.segments[i + 1];
    if (!next) return;
    const last = seg.points[seg.points.length - 1];
    const first = next.points[0];
    // A split leaves both days sharing the boundary point; don't double it.
    const rest = last && first && last[0] === first[0] && last[1] === first[1] ? next.points.slice(1) : next.points;
    const merged: TrailSegment = { ...seg, points: [...seg.points, ...rest] };
    commit({ ...cur, segments: cur.segments.filter((s) => s !== next).map((s) => (s === seg ? merged : s)) });
  }

  function moveSegment(seg: TrailSegment, dir: -1 | 1) {
    const cur = valueRef.current;
    const i = cur.segments.indexOf(seg);
    const j = i + dir;
    if (j < 0 || j >= cur.segments.length) return;
    const segments = [...cur.segments];
    [segments[i], segments[j]] = [segments[j], segments[i]];
    commit({ ...cur, segments });
  }

  function deleteSegment(seg: TrailSegment) {
    if (seg.points.length > 2 && !window.confirm(`Delete "${seg.name}" and its ${seg.points.length} points?`)) return;
    const cur = valueRef.current;
    commit({ ...cur, segments: cur.segments.filter((s) => s.id !== seg.id) });
  }

  function updatePoi(id: string, patch: Partial<TrailPoi>, history = true) {
    const cur = valueRef.current;
    const next = { ...cur, pois: cur.pois.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
    (history ? commit : replace)(next);
  }

  async function resampleAll() {
    const cur = valueRef.current;
    if (!cur.segments.length) return;
    setBusy((b) => b + 1);
    try {
      const coords = cur.segments.flatMap((s) => s.points.map((p) => [p[0], p[1]] as [number, number]));
      const eles = await elevationsFor(coords);
      let k = 0;
      commit({
        ...cur,
        segments: cur.segments.map((s) => ({ ...s, points: s.points.map((p) => { const e = eles[k++]; return [p[0], p[1], e ?? p[2]] as TrailCoord; }) })),
      });
      toast.success('Elevations updated from terrain data');
    } finally {
      setBusy((b) => b - 1);
    }
  }

  async function handleFile(file: File) {
    if (!/\.gpx$/i.test(file.name) && file.type !== 'application/gpx+xml') {
      toast.error('Please choose a .gpx file');
      return;
    }
    try {
      const result = parseGpx(await file.text());
      if (!valueRef.current.segments.length && !valueRef.current.pois.length) applyImport(result, 'replace');
      else setImportPreview({ ...result, fileName: file.name });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not read that GPX file');
    }
  }

  function applyImport(result: GpxResult, how: 'replace' | 'append') {
    const cur = valueRef.current;
    const offset = how === 'append' ? cur.segments.length : 0;
    const segments = result.segments.map((s, i) => ({ ...s, name: /^Day \d+$/.test(s.name) ? `Day ${offset + i + 1}` : s.name }));
    const next: TourTrail = how === 'replace'
      ? { version: 1, segments, pois: result.pois, manualStats: undefined }
      : { ...cur, segments: [...cur.segments, ...segments], pois: [...cur.pois, ...result.pois] };
    commit(next);
    setActiveSegId(segments[0]?.id ?? null);
    setImportPreview(null);
    setMode('pan');
    const map = mapRef.current;
    if (map) fitTrail(map, next, { padding: 50 });
    toast.success(`Imported ${segments.length} track${segments.length === 1 ? '' : 's'} and ${result.pois.length} waypoint${result.pois.length === 1 ? '' : 's'}`);
  }

  function exportGpx() {
    const blob = new Blob([toGpx(valueRef.current)], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'trail.gpx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ── Derived ──────────────────────────────────────────────────────────────
  const stats = useMemo(() => trailStats(value), [value]);
  const segStats = useMemo(() => value.segments.map((s) => segmentStats(s.points)), [value.segments]);
  const profilePoints = activeSeg?.points ?? [];
  const profileDist = useMemo(() => cumulativeDistances(profilePoints), [profilePoints]);
  const selectedPoi = value.pois.find((p) => p.id === selectedPoiId) ?? null;
  const tooDense = (activeSeg?.points.length ?? 0) > MAX_EDITABLE_VERTICES;

  const hint =
    mode === 'draw'
      ? activeSeg?.points.length
        ? `Click to extend ${activeSeg.name}${snap ? ' along footpaths' : ''} · drag points to adjust`
        : `Click the map to place the start of ${activeSeg?.name ?? 'Day 1'}`
      : mode === 'poi'
        ? 'Click the map to drop a point of interest'
        : 'Drag to pan · click a day to select it · drag white points or POIs to move them';

  const tbtn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-kumo-line bg-kumo-base px-2.5 text-[13px] font-medium text-kumo-default transition hover:bg-kumo-tint disabled:opacity-40 disabled:pointer-events-none';
  const input = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-hidden focus:ring-2 focus:ring-emerald-500';

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={cn('space-y-3 outline-none', expanded && 'fixed inset-0 z-[80] overflow-auto bg-kumo-recessed p-3 md:p-5')}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={(e) => { if (!rootRef.current?.contains(e.relatedTarget as Node)) setDragOver(false); }}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-kumo-line bg-kumo-base p-0.5" role="radiogroup" aria-label="Editing mode">
          {([
            ['pan', 'Move', HandGrabbingIcon, 'M'],
            ['draw', 'Draw route', PencilSimpleIcon, 'D'],
            ['poi', 'Add POI', MapPinIcon, 'P'],
          ] as const).map(([m, label, Icon, key]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              title={`${label} (${key})`}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition',
                mode === m ? 'bg-kumo-brand text-white shadow-sm' : 'text-kumo-subtle hover:text-kumo-default',
              )}
            >
              <Icon size={16} weight={mode === m ? 'bold' : 'regular'} />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
        {mode === 'draw' && (
          <label className={cn(tbtn, 'cursor-pointer', snap && 'border-emerald-500 bg-emerald-50 text-emerald-800')} title="Follow real footpaths (OpenStreetMap)">
            <input type="checkbox" className="sr-only" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
            <MagnetIcon size={16} /> <span className="hidden sm:inline">Snap to paths</span>
          </label>
        )}
        <div className="flex items-center gap-1">
          <button type="button" className={tbtn} onClick={undo} disabled={!undoRef.current.length} title="Undo (⌘Z)" aria-label="Undo"><ArrowCounterClockwiseIcon size={16} /></button>
          <button type="button" className={tbtn} onClick={redo} disabled={!redoRef.current.length} title="Redo (⇧⌘Z)" aria-label="Redo"><ArrowClockwiseIcon size={16} /></button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button type="button" className={tbtn} onClick={() => fileRef.current?.click()}>
            <UploadSimpleIcon size={16} /> <span>Import GPX</span>
          </button>
          <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }} />
          <button type="button" className={tbtn} onClick={exportGpx} disabled={!value.segments.length && !value.pois.length} title="Download as GPX">
            <DownloadSimpleIcon size={16} /> <span className="hidden md:inline">Export</span>
          </button>
          <button type="button" className={tbtn} onClick={() => setExpanded((x) => !x)} title={expanded ? 'Exit full screen (Esc)' : 'Full screen'} aria-label="Toggle full screen">
            {expanded ? <CornersInIcon size={16} /> : <CornersOutIcon size={16} />}
          </button>
        </div>
      </div>

      {importPreview && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="min-w-0 flex-1 text-amber-900">
            <strong>{importPreview.fileName}</strong>: {importPreview.segments.length} track{importPreview.segments.length === 1 ? '' : 's'}, {importPreview.pointCount.toLocaleString()} points, {importPreview.pois.length} waypoints. What should happen to the current route?
          </p>
          <div className="flex gap-2">
            <button type="button" className="rounded-lg bg-kumo-brand px-3 py-1.5 font-semibold text-white" onClick={() => applyImport(importPreview, 'replace')}>Replace route</button>
            <button type="button" className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium" onClick={() => applyImport(importPreview, 'append')}>Add as extra days</button>
            <button type="button" className="rounded-lg px-2 py-1.5 text-amber-800" onClick={() => setImportPreview(null)} aria-label="Cancel import"><XIcon size={16} /></button>
          </div>
        </div>
      )}

      <div className={cn('grid grid-cols-1 gap-3', 'xl:grid-cols-[minmax(0,1fr)_330px]')}>
        {/* Map */}
        <div className="space-y-3">
          <div className={cn('relative overflow-hidden rounded-xl border border-kumo-line bg-gray-100', expanded ? 'h-[calc(100vh-280px)] min-h-[360px]' : 'h-[58vh] min-h-[340px] max-h-[640px]')}>
            <div className="absolute inset-0">
            {/* maplibre sets position:relative on its container, so size it inside an absolute wrapper */}
            <div ref={containerRef} className="h-full w-full" />
          </div>
            {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-gray-500"><SpinnerGapIcon size={22} className="animate-spin" /></div>}

            {/* Map style + 3D */}
            <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
              <div className="inline-flex overflow-hidden rounded-lg bg-white/95 text-xs font-medium shadow-md">
                {(Object.keys(BASE_LAYERS) as BaseLayer[]).map((k) => (
                  <button key={k} type="button" onClick={() => setBase(k)} className={cn('px-2.5 py-1.5', base === k ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-100')}>
                    {BASE_LAYERS[k].label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setIs3D((v) => !v)} aria-pressed={is3D}
                className={cn('inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-md', is3D ? 'bg-kumo-brand text-white' : 'bg-white/95 text-gray-700')}>
                <CubeIcon size={14} /> 3D
              </button>
              <button type="button" onClick={() => mapRef.current && fitTrail(mapRef.current, valueRef.current, { padding: 40 })}
                className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-medium text-gray-700 shadow-md" title="Zoom to route">
                <CrosshairIcon size={14} /> Fit
              </button>
            </div>

            {/* Hint / busy */}
            <div className="pointer-events-none absolute inset-x-2 bottom-9 flex justify-center">
              <div className="flex items-center gap-2 rounded-full bg-gray-900/85 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur">
                {busy > 0 && <SpinnerGapIcon size={14} className="animate-spin" />}
                <span>{busy > 0 ? 'Fetching path & elevation…' : hint}</span>
              </div>
            </div>

            {/* Vertex actions */}
            {selectedVertex != null && activeSeg && activeSeg.points[selectedVertex] && (
              <div className="absolute right-2 top-2 w-52 rounded-xl bg-white p-2.5 text-xs shadow-xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-gray-900">Point {selectedVertex + 1} of {activeSeg.points.length}</span>
                  <button type="button" onClick={() => setSelectedVertex(null)} aria-label="Close"><XIcon size={14} /></button>
                </div>
                <p className="mb-2 text-gray-500">
                  {activeSeg.points[selectedVertex][2] != null ? `${Math.round(activeSeg.points[selectedVertex][2]!)} m` : 'elevation…'} ·{' '}
                  {(cumulativeDistances(activeSeg.points)[selectedVertex] / 1000).toFixed(2)} km in
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={deleteVertex} className="inline-flex items-center justify-center gap-1 rounded-md border border-red-200 px-2 py-1.5 font-medium text-red-600 hover:bg-red-50">
                    <TrashIcon size={13} /> Delete
                  </button>
                  <button type="button" onClick={splitAtVertex} className="inline-flex items-center justify-center gap-1 rounded-md border border-gray-200 px-2 py-1.5 font-medium hover:bg-gray-50">
                    <ScissorsIcon size={13} /> Split day
                  </button>
                </div>
              </div>
            )}

            {dragOver && (
              <div className="absolute inset-0 z-10 grid place-items-center border-4 border-dashed border-emerald-500 bg-emerald-500/15 text-lg font-semibold text-emerald-900">
                Drop GPX file to import
              </div>
            )}

            {!value.segments.length && !value.pois.length && ready && mode === 'pan' && (
              <div className="absolute inset-0 grid place-items-center bg-white/40 p-4 backdrop-blur-[1px]">
                <div className="max-w-sm rounded-2xl bg-white p-5 text-center shadow-xl">
                  <MountainsIcon size={32} className="mx-auto text-kumo-brand" />
                  <p className="mt-2 font-semibold text-gray-900">Add this tour&apos;s trail</p>
                  <p className="mt-1 text-sm text-gray-500">Import a GPX file from your watch or app, or draw the route point by point. Distance and elevation are calculated for you.</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg bg-kumo-brand px-3 py-2 text-sm font-semibold text-white"><UploadSimpleIcon size={16} /> Import GPX</button>
                    <button type="button" onClick={() => setMode('draw')} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium"><PencilSimpleIcon size={16} /> Draw on map</button>
                  </div>
                  <p className="mt-3 text-xs text-gray-400">Tip: you can also drag a .gpx file onto the map</p>
                </div>
              </div>
            )}
          </div>

          {/* Profile for the active day */}
          <div className="rounded-xl border border-kumo-line bg-kumo-base p-3">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-gray-900">Elevation · {activeSeg?.name ?? 'no day selected'}</span>
              {activeSeg && activeSeg.points.length > 1 && (
                <span className="text-gray-500">
                  {segStats[activeIndex]?.distanceKm.toFixed(2)} km · ↑{segStats[activeIndex]?.gainM} m · ↓{segStats[activeIndex]?.lossM} m
                </span>
              )}
            </div>
            <ElevationProfile
              track={{ points: profilePoints }}
              pois={value.pois}
              height={140}
              onHover={(d) => {
                const m = cursorRef.current;
                if (!m) return;
                if (d == null || profilePoints.length < 2) { m.getElement().style.display = 'none'; return; }
                const { coord } = pointAtDistance(profilePoints, profileDist, d);
                m.setLngLat([coord[0], coord[1]]);
                m.getElement().style.display = 'block';
              }}
              onPoiClick={(p) => { setSelectedPoiId(p.id); setPanel('pois'); }}
            />
          </div>
        </div>

        {/* Side panel */}
        <div className="flex min-w-0 flex-col rounded-xl border border-kumo-line bg-kumo-base">
          <div className="flex border-b border-kumo-line p-1" role="tablist">
            {([
              ['route', `Route · ${value.segments.length}`],
              ['pois', `POIs · ${value.pois.length}`],
              ['stats', 'Stats'],
            ] as const).map(([p, label]) => (
              <button key={p} type="button" role="tab" aria-selected={panel === p} onClick={() => setPanel(p)}
                className={cn('flex-1 rounded-md px-2 py-1.5 text-[13px] font-medium', panel === p ? 'bg-kumo-tint text-kumo-default' : 'text-kumo-subtle hover:text-kumo-default')}>
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-[640px] flex-1 overflow-y-auto p-3">
            {panel === 'route' && (
              <div className="space-y-2">
                {value.segments.length === 0 && (
                  <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-500">No route yet. Import a GPX file or pick <strong>Draw route</strong> and click on the map.</p>
                )}
                {value.segments.map((seg, i) => {
                  const st = segStats[i];
                  const active = seg.id === activeSegId;
                  return (
                    <div key={seg.id}
                      className={cn('rounded-lg border p-2.5 transition', active ? 'border-kumo-brand bg-emerald-50/40 ring-1 ring-kumo-brand' : 'border-kumo-line hover:border-gray-300')}
                      onClick={() => { if (!active) { setActiveSegId(seg.id); setSelectedVertex(null); } }}
                    >
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }} />
                        <input
                          value={seg.name}
                          onChange={(e) => updateSegment(seg.id, (s) => ({ ...s, name: e.target.value }), { history: false })}
                          onFocus={() => setActiveSegId(seg.id)}
                          className="min-w-0 flex-1 rounded-sm bg-transparent px-1 py-0.5 text-sm font-semibold text-gray-900 outline-hidden focus:bg-white focus:ring-1 focus:ring-emerald-500"
                          aria-label="Day name"
                        />
                      </div>
                      <p className="mt-1 pl-5 text-xs text-gray-500">
                        {seg.points.length > 1
                          ? `${st.distanceKm.toFixed(1)} km · ↑${st.gainM} m ↓${st.lossM} m · ${formatDuration(st.durationH)}`
                          : seg.points.length === 1 ? 'Start placed, click on to continue' : 'Empty, draw or import'}
                      </p>
                      {active && (
                        <div className="mt-2 flex flex-wrap gap-1 pl-5">
                          <MiniBtn onClick={() => { updateSegment(seg.id, (s) => ({ ...s, points: [...s.points].reverse() })); }} title="Reverse direction"><ArrowsLeftRightIcon size={13} /> Reverse</MiniBtn>
                          <MiniBtn onClick={() => moveSegment(seg, -1)} disabled={i === 0} title="Move up"><ArrowUpIcon size={13} /></MiniBtn>
                          <MiniBtn onClick={() => moveSegment(seg, 1)} disabled={i === value.segments.length - 1} title="Move down"><ArrowDownIcon size={13} /></MiniBtn>
                          <MiniBtn onClick={() => mergeWithNext(seg)} disabled={i === value.segments.length - 1} title="Join with next day"><GitMergeIcon size={13} /> Join next</MiniBtn>
                          <MiniBtn onClick={() => deleteSegment(seg)} danger title="Delete day"><TrashIcon size={13} /></MiniBtn>
                        </div>
                      )}
                      {active && tooDense && (
                        <div className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                          {seg.points.length.toLocaleString()} GPS points, too many to edit one by one.
                          <button type="button" className="ml-1 font-semibold underline" onClick={() => updateSegment(seg.id, (s) => ({ ...s, points: simplifyTo(s.points, 400) }))}>Simplify to ~400</button>
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" onClick={() => { addSegment(); setMode('draw'); }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 py-2 text-sm font-medium text-gray-600 hover:border-kumo-brand hover:text-kumo-brand">
                  <PlusIcon size={15} /> Add day
                </button>
                {tourDays != null && value.segments.length > 0 && value.segments.length !== tourDays && (
                  <p className="text-xs text-gray-500">This tour is {tourDays} days; the route has {value.segments.length} {value.segments.length === 1 ? 'section' : 'sections'}. Use <strong>Split day</strong> on a point to divide it.</p>
                )}
              </div>
            )}

            {panel === 'pois' && (
              <div className="space-y-3">
                {selectedPoi ? (
                  <PoiForm
                    poi={selectedPoi}
                    onChange={(patch, history) => updatePoi(selectedPoi.id, patch, history)}
                    onDelete={() => { const cur = valueRef.current; commit({ ...cur, pois: cur.pois.filter((p) => p.id !== selectedPoi.id) }); setSelectedPoiId(null); }}
                    onZoom={() => mapRef.current?.flyTo({ center: [selectedPoi.lng, selectedPoi.lat], zoom: 15, duration: 900 })}
                    onClose={() => setSelectedPoiId(null)}
                    inputCls={input}
                  />
                ) : (
                  <>
                    <button type="button" onClick={() => setMode('poi')}
                      className={cn('flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed py-2 text-sm font-medium', mode === 'poi' ? 'border-kumo-brand bg-emerald-50 text-kumo-brand' : 'border-gray-300 text-gray-600 hover:border-kumo-brand hover:text-kumo-brand')}>
                      <MapPinIcon size={15} /> {mode === 'poi' ? 'Click on the map to place it' : 'Add point of interest'}
                    </button>
                    {value.pois.length === 0 && <p className="text-sm text-gray-500">Mark summits, passes, lakes, water sources, huts and photo spots. Each can have a photo and a short story.</p>}
                    <ul className="space-y-1">
                      {value.pois.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => { setSelectedPoiId(p.id); mapRef.current?.easeTo({ center: [p.lng, p.lat], duration: 600 }); }}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-gray-50">
                            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm" style={{ background: POI_META[p.type].color }}>{POI_META[p.type].emoji}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-gray-900">{p.name || <em className="text-gray-400">Unnamed</em>}</span>
                              <span className="block text-xs text-gray-500">{POI_META[p.type].label}{p.ele != null ? ` · ${Math.round(p.ele)} m` : ''}{p.photoUrl ? ' · 📷' : ''}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {panel === 'stats' && (
              <StatsPanel
                stats={stats}
                manual={value.manualStats ?? {}}
                onManual={(k, v) => {
                  const cur = valueRef.current;
                  const ms = { ...(cur.manualStats ?? {}) };
                  if (v == null) delete ms[k]; else ms[k] = v;
                  replace({ ...cur, manualStats: ms });
                }}
                segments={value.segments}
                segStats={segStats}
                onResample={resampleAll}
                busy={busy > 0}
                onApply={onApplyStats ? () => { onApplyStats({ distanceKm: Math.round(stats.distanceKm * 10) / 10, maxElevationM: stats.maxEleM }); toast.success('Distance and max elevation copied to the Logistics tab'); } : undefined}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniBtn({ children, onClick, disabled, danger, title }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; title?: string }) {
  return (
    <button type="button" title={title} aria-label={title} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-medium disabled:opacity-30', danger ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-gray-200 text-gray-700 hover:bg-gray-50')}>
      {children}
    </button>
  );
}

function PoiForm({ poi, onChange, onDelete, onZoom, onClose, inputCls }: {
  poi: TrailPoi;
  onChange: (patch: Partial<TrailPoi>, history?: boolean) => void;
  onDelete: () => void;
  onZoom: () => void;
  onClose: () => void;
  inputCls: string;
}) {
  const label = 'mb-1 block text-xs font-medium text-gray-600';
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onClose} className="text-xs font-medium text-kumo-brand">← All points</button>
        <button type="button" onClick={onZoom} className="inline-flex items-center gap-1 text-xs text-gray-600"><CrosshairIcon size={13} /> Show on map</button>
      </div>
      <div>
        <span className={label}>Type</span>
        <div className="grid grid-cols-5 gap-1">
          {POI_TYPES.map((t) => (
            <button key={t} type="button" title={POI_META[t].label} aria-label={POI_META[t].label} aria-pressed={poi.type === t}
              onClick={() => onChange({ type: t as PoiType })}
              className={cn('grid h-9 place-items-center rounded-lg border text-base', poi.type === t ? 'border-transparent ring-2' : 'border-gray-200 hover:bg-gray-50')}
              style={poi.type === t ? { background: `${POI_META[t].color}22`, ['--tw-ring-color' as string]: POI_META[t].color } : undefined}>
              {POI_META[t].emoji}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-500">{POI_META[poi.type].label}</p>
      </div>
      <div>
        <label className={label} htmlFor={`poi-name-${poi.id}`}>Name</label>
        <input id={`poi-name-${poi.id}`} autoFocus={!poi.name} value={poi.name} onChange={(e) => onChange({ name: e.target.value }, false)} className={inputCls} placeholder="e.g. Valbona Pass" maxLength={120} />
      </div>
      <div>
        <label className={label} htmlFor={`poi-desc-${poi.id}`}>Story / info</label>
        <textarea id={`poi-desc-${poi.id}`} value={poi.description ?? ''} onChange={(e) => onChange({ description: e.target.value }, false)} rows={4} className={`${inputCls} resize-y`} placeholder="What makes this spot special? Water, views, history, a tip from the guide…" maxLength={2000} />
      </div>
      <div>
        <span className={label}>Photo</span>
        <ImageUploader
          value={poi.photoUrl ? { original: poi.photoUrl, large: poi.photoUrl, medium: poi.photoUrl, thumb: poi.photoUrl } : null}
          onChange={(img) => onChange({ photoUrl: img?.medium ?? img?.large ?? undefined })}
          folder="trails"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={label} htmlFor={`poi-ele-${poi.id}`}>Elevation (m)</label>
          <input id={`poi-ele-${poi.id}`} type="number" value={poi.ele != null ? Math.round(poi.ele) : ''} onChange={(e) => onChange({ ele: e.target.value === '' ? null : Number(e.target.value) }, false)} className={inputCls} placeholder="auto" />
        </div>
        <div>
          <span className={label}>Position</span>
          <p className="py-2 font-mono text-[11px] text-gray-500">{poi.lat.toFixed(5)}, {poi.lng.toFixed(5)}</p>
        </div>
      </div>
      <p className="text-xs text-gray-400">Drag the marker on the map to move it. Elevation fills in automatically.</p>
      <button type="button" onClick={onDelete} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
        <TrashIcon size={15} /> Delete point
      </button>
    </div>
  );
}

type ManualKey = 'distanceKm' | 'gainM' | 'lossM' | 'maxEleM' | 'durationH';

function StatsPanel({ stats, manual, onManual, segments, segStats, onResample, busy, onApply }: {
  stats: TrailStats & { computed: TrailStats };
  manual: Partial<Record<ManualKey, number>>;
  onManual: (k: ManualKey, v: number | null) => void;
  segments: TrailSegment[];
  segStats: TrailStats[];
  onResample: () => void;
  busy: boolean;
  onApply?: () => void;
}) {
  const rows: Array<{ k: ManualKey; label: string; unit: string; computed: number | null; dp: number }> = [
    { k: 'distanceKm', label: 'Distance', unit: 'km', computed: stats.computed.distanceKm, dp: 1 },
    { k: 'gainM', label: 'Ascent', unit: 'm', computed: stats.computed.gainM, dp: 0 },
    { k: 'lossM', label: 'Descent', unit: 'm', computed: stats.computed.lossM, dp: 0 },
    { k: 'maxEleM', label: 'Highest point', unit: 'm', computed: stats.computed.maxEleM, dp: 0 },
    { k: 'durationH', label: 'Walking time', unit: 'h', computed: stats.computed.durationH, dp: 1 },
  ];
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs text-gray-500">Calculated from the route. Type a value to override what visitors see; clear it to go back to automatic.</p>
        <div className="space-y-1.5">
          {rows.map((r) => (
            <div key={r.k} className="grid grid-cols-[1fr_110px] items-center gap-2">
              <span className="text-sm text-gray-700">
                {r.label}
                {manual[r.k] != null && <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold uppercase text-amber-800">manual</span>}
              </span>
              <div className="relative">
                <input
                  type="number"
                  step={r.dp ? 0.1 : 1}
                  min={0}
                  aria-label={`${r.label} (${r.unit})`}
                  value={manual[r.k] ?? ''}
                  placeholder={r.computed != null ? r.computed.toFixed(r.dp) : '—'}
                  onChange={(e) => onManual(r.k, e.target.value === '' ? null : Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 py-1.5 pl-2.5 pr-8 text-right text-sm outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">{r.unit}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-500">Steepest section ≈ {stats.maxGradePct}% · lowest point {stats.minEleM ?? '—'} m</p>
      </div>

      <div className="flex flex-col gap-2">
        {onApply && (
          <button type="button" onClick={onApply} className="rounded-lg bg-kumo-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={!segments.length}>
            Use distance &amp; max elevation on the tour
          </button>
        )}
        <button type="button" onClick={onResample} disabled={busy || !segments.length} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50">
          <MountainsIcon size={15} /> Re-read all elevations from terrain
        </button>
        <p className="text-[11px] text-gray-400">Use this when a GPS watch recorded noisy altitudes.</p>
      </div>

      {segments.length > 1 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">By day</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-400"><th className="py-1 font-medium">Day</th><th className="font-medium">km</th><th className="font-medium">↑ m</th><th className="font-medium">↓ m</th><th className="font-medium">Time</th></tr>
              </thead>
              <tbody>
                {segments.map((s, i) => (
                  <tr key={s.id} className="border-t border-gray-100">
                    <td className="max-w-[90px] truncate py-1 pr-1 font-medium text-gray-800">{s.name}</td>
                    <td>{segStats[i].distanceKm.toFixed(1)}</td>
                    <td>{segStats[i].gainM}</td>
                    <td>{segStats[i].lossM}</td>
                    <td>{formatDuration(segStats[i].durationH)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
