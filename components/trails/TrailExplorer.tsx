'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap, Marker, Popup } from 'maplibre-gl';
import {
  Box, Download, Footprints, Layers, Maximize2, Minimize2, Mountain, Pause, Play, RotateCcw, TrendingDown, TrendingUp, Timer, MoveHorizontal,
} from 'lucide-react';
import { ElevationProfile, type ProfileTrack } from './ElevationProfile';
import {
  collapseAttribution, fitTrail, isTouchDevice, loadMapLibre, multiBaseStyle, poiMarkerElement, poiPopupHtml, setBaseLayer, setTerrain3D, updateTrail, type ColorBy,
} from './map-core';
import { BASE_LAYERS, type BaseLayer } from '@/lib/trails/map-style';
import {
  bearing, cumulativeDistances, effortLevel, formatDuration, GRADE_LEGEND, pointAtDistance, segmentStats, trailStats,
} from '@/lib/trails/geo';
import { toGpx } from '@/lib/trails/gpx';
import { POI_META, SEGMENT_COLORS, type TourTrail, type TrailCoord, type TrailPoi } from '@/lib/trails/types';

type Props = {
  trail: TourTrail;
  title: string;
  slug: string;
  days?: number;
};

/**
 * Public 3D trail explorer: terrain map, day-by-day route, steepness colouring,
 * points of interest with photos, a linked elevation profile and a fly-through.
 */
export function TrailExplorer({ trail, title, slug, days }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  const cursorMarkerRef = useRef<Marker | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const poiMarkersRef = useRef<Marker[]>([]);
  const flyRef = useRef<{ raf: number; stop: () => void } | null>(null);

  const multiDay = trail.segments.length > 1;
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [base, setBase] = useState<BaseLayer>('satellite');
  const [is3D, setIs3D] = useState(true);
  const [colorBy, setColorBy] = useState<ColorBy>(multiDay ? 'day' : 'grade');
  const [activeSeg, setActiveSeg] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [flying, setFlying] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);

  const shown: TourTrail = useMemo(
    () => (activeSeg ? { ...trail, segments: trail.segments.filter((s) => s.id === activeSeg) } : trail),
    [trail, activeSeg],
  );

  // Profile: the selected day, or all days joined with dividers.
  const profile: ProfileTrack & { dist: number[] } = useMemo(() => {
    const segs = shown.segments.filter((s) => s.points.length > 1);
    const points: TrailCoord[] = [];
    const breaks: ProfileTrack['breaks'] = [];
    let offset = 0;
    segs.forEach((s, i) => {
      if (i > 0) breaks.push({ at: offset, label: `D${trail.segments.indexOf(s) + 1}` });
      points.push(...s.points);
      offset = cumulativeDistances(points).at(-1) ?? 0;
    });
    return { points, breaks: multiDay && !activeSeg ? breaks : [], dist: cumulativeDistances(points) };
  }, [shown, trail.segments, multiDay, activeSeg]);

  const stats = useMemo(() => {
    if (activeSeg) {
      const seg = trail.segments.find((s) => s.id === activeSeg);
      return seg ? segmentStats(seg.points) : trailStats(trail);
    }
    return trailStats(trail);
  }, [trail, activeSeg]);
  const effort = effortLevel(stats, activeSeg ? 1 : days ?? trail.segments.length);

  // ── Lazy mount: only load the map library when the section nears the viewport.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !containerRef.current) return;
    let cancelled = false;
    let map: MlMap | null = null;
    loadMapLibre()
      .then((ml) => {
        if (cancelled || !containerRef.current) return;
        libRef.current = ml;
        map = new ml.Map({
          container: containerRef.current,
          style: multiBaseStyle('satellite'),
          center: trail.segments[0]?.points[0] ? [trail.segments[0].points[0][0], trail.segments[0].points[0][1]] : [19.8, 42.45],
          zoom: 10,
          pitch: 45,
          maxPitch: 80,
          attributionControl: { compact: true },
          cooperativeGestures: isTouchDevice(),
        });
        mapRef.current = map;
        map.addControl(new ml.NavigationControl({ visualizePitch: true, showZoom: !isTouchDevice() }), 'bottom-right');
        map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');
        map.on('error', (e) => console.warn('[TrailExplorer]', e.error?.message));
        map.once('style.load', () => {
          if (!map) return;
          setTerrain3D(map, true);
          collapseAttribution(map);
          updateTrail(map, trail, multiDay ? 'day' : 'grade', null);
          fitTrail(map, trail, { animate: false, pitch: 45, padding: 40 });
          const el = document.createElement('div');
          el.style.cssText = 'width:16px;height:16px;border-radius:50%;background:#fff;border:4px solid #e4572e;box-shadow:0 0 0 4px rgba(228,87,46,.3),0 2px 6px rgba(0,0,0,.4);display:none';
          cursorMarkerRef.current = new ml.Marker({ element: el }).setLngLat([0, 0]).addTo(map);
          // Clicking the route selects that day.
          map.on('click', 'trail-line', (e) => {
            const id = e.features?.[0]?.properties?.segmentId as string | undefined;
            if (id && trail.segments.length > 1) setActiveSeg((cur) => (cur === id ? null : id));
          });
          map.on('mouseenter', 'trail-line', () => { map!.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', 'trail-line', () => { map!.getCanvas().style.cursor = ''; });
          setReady(true);
        });
      })
      .catch((err) => { console.error(err); setFailed(true); });
    return () => {
      cancelled = true;
      flyRef.current?.stop();
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // The map is created once; later prop/state changes are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // ── Sync state → map
  useEffect(() => { if (ready && mapRef.current) setBaseLayer(mapRef.current, base); }, [ready, base]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    setTerrain3D(map, is3D);
    map.easeTo({ pitch: is3D ? 45 : 0, duration: 800 });
  }, [ready, is3D]);
  useEffect(() => { if (ready && mapRef.current) updateTrail(mapRef.current, trail, colorBy, activeSeg); }, [ready, trail, colorBy, activeSeg]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    fitTrail(map, shown, { padding: fullscreen ? 80 : 40 });
    // Re-fit only when the selected day changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, activeSeg]);

  // POI markers
  useEffect(() => {
    const map = mapRef.current;
    const ml = libRef.current;
    if (!ready || !map || !ml) return;
    poiMarkersRef.current.forEach((m) => m.remove());
    poiMarkersRef.current = trail.pois.map((poi) => {
      const el = poiMarkerElement(poi);
      el.addEventListener('click', (ev) => { ev.stopPropagation(); openPoi(poi, false); });
      return new ml.Marker({ element: el, anchor: 'center' }).setLngLat([poi.lng, poi.lat]).addTo(map);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, trail.pois]);

  const openPoi = useCallback((poi: TrailPoi, fly: boolean) => {
    const map = mapRef.current;
    const ml = libRef.current;
    if (!map || !ml) return;
    popupRef.current?.remove();
    popupRef.current = new ml.Popup({ offset: 22, maxWidth: '280px', className: 'trail-popup', closeButton: true })
      .setLngLat([poi.lng, poi.lat])
      .setHTML(poiPopupHtml(poi))
      .addTo(map);
    if (fly) map.flyTo({ center: [poi.lng, poi.lat], zoom: Math.max(map.getZoom(), 14), pitch: is3D ? 62 : 0, duration: 1600, essential: true });
  }, [is3D]);

  // Profile hover → map cursor
  const showCursor = useCallback((d: number | null) => {
    const marker = cursorMarkerRef.current;
    if (!marker) return;
    const el = marker.getElement();
    if (d == null || profile.points.length < 2) { el.style.display = 'none'; return; }
    const { coord } = pointAtDistance(profile.points, profile.dist, d);
    marker.setLngLat([coord[0], coord[1]]);
    el.style.display = 'block';
  }, [profile]);

  useEffect(() => { if (!flying) showCursor(cursor); }, [cursor, flying, showCursor]);

  // Fullscreen: resize the map, relax touch gestures, lock page scroll.
  useEffect(() => {
    const map = mapRef.current;
    document.documentElement.style.overflow = fullscreen ? 'hidden' : '';
    if (map) {
      requestAnimationFrame(() => map.resize());
      const coop = (map as unknown as { cooperativeGestures?: { enable(): void; disable(): void } }).cooperativeGestures;
      if (coop && isTouchDevice()) (fullscreen ? coop.disable() : coop.enable());
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false); };
    if (fullscreen) window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = ''; };
  }, [fullscreen]);

  // ── Fly-through
  const stopFly = useCallback(() => { flyRef.current?.stop(); }, []);
  function startFly() {
    const map = mapRef.current;
    if (!map || profile.points.length < 2) return;
    popupRef.current?.remove();
    const total = profile.dist.at(-1)!;
    const durationMs = Math.min(90_000, Math.max(20_000, (total / 1000) * 1800));
    const t0 = performance.now();
    let camBearing = bearing(profile.points[0], pointAtDistance(profile.points, profile.dist, Math.min(total, 600)).coord);
    let camAlt: number | null = null;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(flyRef.current?.raf ?? 0);
      flyRef.current = null;
      setFlying(false);
      setCursor(null);
      cursorMarkerRef.current && (cursorMarkerRef.current.getElement().style.display = 'none');
      map.off('mousedown', stop); map.off('touchstart', stop); map.off('wheel', stop);
    };
    map.on('mousedown', stop); map.on('touchstart', stop); map.on('wheel', stop);
    setFlying(true);
    if (!is3D) setIs3D(true);
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / durationMs);
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const d = ease * total;
      const here = pointAtDistance(profile.points, profile.dist, d).coord;
      const ahead = pointAtDistance(profile.points, profile.dist, Math.min(total, d + 600)).coord;
      const target = bearing(here, ahead);
      let delta = ((target - camBearing + 540) % 360) - 180;
      if (Math.abs(delta) < 0.01) delta = 0;
      camBearing = (camBearing + delta * 0.04 + 360) % 360;
      // Chase camera: ~1.6 km behind the hiker and always well above the ground
      // between, so it never ends up inside a mountain in a narrow valley.
      const back = ((camBearing + 180) * Math.PI) / 180;
      const dLat = (1600 * Math.cos(back)) / 111_320;
      const dLng = (1600 * Math.sin(back)) / (111_320 * Math.cos((here[1] * Math.PI) / 180));
      const camPos: [number, number] = [here[0] + dLng, here[1] + dLat];
      const exag = map.getTerrain()?.exaggeration ?? 1;
      const groundHere = map.queryTerrainElevation([here[0], here[1]]) ?? (here[2] ?? 0) * exag;
      const groundCam = map.queryTerrainElevation(camPos) ?? groundHere;
      const wantAlt = Math.max(groundCam, groundHere) + 700;
      camAlt = camAlt == null ? wantAlt : camAlt + (wantAlt - camAlt) * 0.05;
      const ml = libRef.current!;
      map.jumpTo(map.calculateCameraOptionsFromTo(new ml.LngLat(camPos[0], camPos[1]), Math.max(camAlt, wantAlt - 150), new ml.LngLat(here[0], here[1]), groundHere));
      const marker = cursorMarkerRef.current;
      if (marker) { marker.setLngLat([here[0], here[1]]); marker.getElement().style.display = 'block'; }
      if (++frame % 4 === 0) setCursor(d);
      if (t < 1) flyRef.current!.raf = requestAnimationFrame(tick);
      else { stop(); fitTrail(map, shown, { pitch: 45 }); }
    };
    flyRef.current = { raf: requestAnimationFrame(tick), stop };
  }

  function downloadGpx() {
    const blob = new Blob([toGpx(trail, title)], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.gpx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const btn = 'grid h-9 w-9 place-items-center rounded-lg bg-white/95 text-ink shadow-md backdrop-blur transition hover:bg-white disabled:opacity-50';
  const segStats = useMemo(() => trail.segments.map((s) => segmentStats(s.points)), [trail.segments]);

  return (
    <section ref={sectionRef} id="trail-map" className="scroll-mt-28">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">Interactive 3D map</p>
          <h2 className="mt-2 font-fraunces text-2xl font-bold tracking-tight md:text-3xl">Explore the trail</h2>
        </div>
        <button
          type="button"
          onClick={downloadGpx}
          className="inline-flex items-center gap-1.5 rounded-lg border-2 border-divider px-3 py-2 text-sm font-medium text-ink transition-colors hover:border-ink"
        >
          <Download className="h-4 w-4" strokeWidth={1.75} /> GPX
        </button>
      </div>

      {/* Day chips */}
      {multiDay && (
        <div className="-mx-6 mb-4 flex gap-2 overflow-x-auto px-6 pb-1 md:mx-0 md:flex-wrap md:px-0 [scrollbar-width:none]">
          <Chip active={!activeSeg} onClick={() => setActiveSeg(null)}>Whole route</Chip>
          {trail.segments.map((s, i) => (
            <Chip key={s.id} active={activeSeg === s.id} onClick={() => setActiveSeg(activeSeg === s.id ? null : s.id)} color={SEGMENT_COLORS[i % SEGMENT_COLORS.length]}>
              {s.name} <span className="opacity-60">· {segStats[i].distanceKm.toFixed(1)} km</span>
            </Chip>
          ))}
        </div>
      )}

      <div
        className={
          fullscreen
            ? 'fixed inset-0 z-[70] flex flex-col bg-ink'
            : 'overflow-hidden rounded-2xl border-2 border-divider bg-ink'
        }
      >
        <div className={`relative ${fullscreen ? 'flex-1' : 'h-[420px] md:h-[560px]'}`}>
          <div className="absolute inset-0">
            {/* maplibre sets position:relative on its container, so size it inside an absolute wrapper */}
            <div ref={containerRef} className="h-full w-full" />
          </div>
          {!ready && (
            <div className="absolute inset-0 grid place-items-center bg-ink text-sm text-white/60">
              {failed ? 'The 3D map could not load on this device.' : (
                <span className="flex items-center gap-2"><Mountain className="h-5 w-5 animate-pulse" /> Loading 3D terrain…</span>
              )}
            </div>
          )}

          {/* Top-left: title chip when fullscreen */}
          {fullscreen && (
            <div className="absolute left-3 top-3 max-w-[60%] truncate rounded-lg bg-ink/80 px-3 py-2 text-sm font-semibold text-white backdrop-blur">
              {title}
            </div>
          )}

          {/* Controls */}
          <div className="absolute right-3 top-3 flex flex-col gap-2">
            <button type="button" className={btn} onClick={() => setFullscreen((f) => !f)} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'} title={fullscreen ? 'Exit full screen' : 'Full screen'}>
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <div className="relative">
              <button type="button" className={btn} onClick={() => setLayersOpen((o) => !o)} aria-label="Map style" aria-expanded={layersOpen} title="Map style">
                <Layers className="h-4 w-4" />
              </button>
              {layersOpen && (
                <div className="absolute right-11 top-0 w-44 rounded-xl bg-white p-2 text-sm shadow-xl">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink/45">Base map</p>
                  {(Object.keys(BASE_LAYERS) as BaseLayer[]).map((k) => (
                    <button key={k} type="button" onClick={() => { setBase(k); setLayersOpen(false); }}
                      className={`block w-full rounded-lg px-2 py-1.5 text-left ${base === k ? 'bg-brand/10 font-semibold text-brand' : 'hover:bg-bone'}`}>
                      {BASE_LAYERS[k].label}
                    </button>
                  ))}
                  <p className="mt-2 px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink/45">Colour route by</p>
                  {(['day', 'grade'] as ColorBy[]).map((k) => (
                    <button key={k} type="button" onClick={() => { setColorBy(k); setLayersOpen(false); }}
                      className={`block w-full rounded-lg px-2 py-1.5 text-left ${colorBy === k ? 'bg-brand/10 font-semibold text-brand' : 'hover:bg-bone'}`}>
                      {k === 'day' ? (multiDay ? 'Day' : 'Single colour') : 'Steepness'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" className={`${btn} ${is3D ? '!bg-brand !text-white' : ''}`} onClick={() => setIs3D((v) => !v)} aria-pressed={is3D} aria-label="3D terrain" title="3D terrain">
              <Box className="h-4 w-4" />
            </button>
            <button type="button" className={btn} onClick={() => { stopFly(); mapRef.current && fitTrail(mapRef.current, shown, { pitch: is3D ? 45 : 0 }); }} aria-label="Reset view" title="Reset view">
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {/* Fly-through */}
          {ready && (
            <button
              type="button"
              onClick={() => (flying ? stopFly() : startFly())}
              className="absolute bottom-10 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-terra px-4 py-2.5 text-sm font-semibold text-white shadow-xl transition hover:brightness-110"
            >
              {flying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {flying ? 'Stop' : activeSeg ? 'Fly this day' : 'Fly the trail'}
            </button>
          )}

          {/* Steepness legend */}
          {colorBy === 'grade' && ready && (
            <div className="absolute left-3 top-3 rounded-lg bg-white/95 px-2.5 py-2 text-[10px] shadow-md" style={fullscreen ? { top: 56 } : undefined}>
              <p className="mb-1 font-semibold uppercase tracking-wider text-ink/50">Steepness</p>
              <div className="flex gap-1.5">
                {GRADE_LEGEND.map((g) => (
                  <span key={g.label} className="flex flex-col items-center gap-0.5">
                    <span className="h-1.5 w-6 rounded-full" style={{ background: g.color }} />
                    <span className="text-ink/60">{g.label}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Stats + profile */}
        <div className={`bg-ink px-4 pb-4 pt-3 text-white md:px-6 ${fullscreen ? 'max-h-[45vh] overflow-y-auto' : ''}`}>
          <div className="grid grid-cols-3 gap-x-4 gap-y-3 py-2 sm:grid-cols-6">
            <StatItem icon={<MoveHorizontal className="h-3.5 w-3.5" />} label="Distance" value={`${stats.distanceKm.toFixed(1)} km`} />
            <StatItem icon={<TrendingUp className="h-3.5 w-3.5" />} label="Ascent" value={`${Math.round(stats.gainM).toLocaleString('en-GB')} m`} />
            <StatItem icon={<TrendingDown className="h-3.5 w-3.5" />} label="Descent" value={`${Math.round(stats.lossM).toLocaleString('en-GB')} m`} />
            <StatItem icon={<Mountain className="h-3.5 w-3.5" />} label="Highest" value={stats.maxEleM != null ? `${stats.maxEleM.toLocaleString('en-GB')} m` : '—'} />
            <StatItem icon={<Timer className="h-3.5 w-3.5" />} label={activeSeg || !multiDay ? 'Walking' : 'Walking total'} value={formatDuration(stats.durationH)} />
            <StatItem
              icon={<Footprints className="h-3.5 w-3.5" />}
              label={activeSeg ? 'Day effort' : 'Daily effort'}
              value={
                <span className="flex items-center gap-1.5">
                  <span className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span key={n} className="h-3 w-1.5 rounded-sm" style={{ background: n <= effort.level ? ['', '#22c55e', '#a3e635', '#facc15', '#fb923c', '#ef4444'][effort.level] : 'rgba(255,255,255,.18)' }} />
                    ))}
                  </span>
                  {effort.label}
                </span>
              }
            />
          </div>
          <ElevationProfile
            track={profile}
            pois={trail.pois}
            cursor={cursor}
            onHover={(d) => { if (!flying) setCursor(d); }}
            onPoiClick={(p) => openPoi(p, true)}
            height={fullscreen ? 140 : 160}
            dark
            className="mt-2"
          />
          {stats.maxGradePct > 0 && (
            <p className="mt-1 text-[11px] text-white/45">
              Steepest section ≈ {stats.maxGradePct}% · times are moving time (DIN 33466), breaks not included
            </p>
          )}
        </div>
      </div>

      {/* Points of interest */}
      {trail.pois.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-3 font-fraunces text-lg font-bold">Along the way</h3>
          <div className="-mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 md:mx-0 md:px-0 [scrollbar-width:thin]">
            {trail.pois.map((poi) => {
              const meta = POI_META[poi.type];
              return (
                <button
                  key={poi.id}
                  type="button"
                  onClick={() => { sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); openPoi(poi, true); }}
                  className="group w-[220px] shrink-0 snap-start overflow-hidden rounded-xl border-2 border-divider bg-white text-left transition hover:-translate-y-0.5 hover:border-ink"
                >
                  {poi.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={poi.photoUrl} alt={poi.name} loading="lazy" className="h-28 w-full object-cover" />
                  ) : (
                    <div className="grid h-28 w-full place-items-center text-4xl" style={{ background: `${meta.color}18` }}>{meta.emoji}</div>
                  )}
                  <div className="p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: meta.color }}>
                      {meta.label}{poi.ele != null ? ` · ${Math.round(poi.ele).toLocaleString('en-GB')} m` : ''}
                    </p>
                    <p className="mt-0.5 line-clamp-1 font-semibold text-ink">{poi.name || 'Unnamed'}</p>
                    {poi.description && <p className="mt-1 line-clamp-2 text-xs text-ink/60">{poi.description}</p>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function Chip({ active, onClick, color, children }: { active: boolean; onClick: () => void; color?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition ${
        active ? 'border-ink bg-ink text-white' : 'border-divider bg-white text-ink hover:border-ink/40'
      }`}
    >
      {color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}

function StatItem({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-white/45">{icon}{label}</div>
      <div className="mt-0.5 truncate text-sm font-semibold">{value}</div>
    </div>
  );
}
