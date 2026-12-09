'use client';

import { densify } from './geo';
import type { TrailCoord } from './types';
import { TERRARIUM_URL } from './map-style';

/**
 * Browser-side elevation lookup from the free AWS Terrain Tiles (Terrarium PNG
 * encoding, the same DEM the 3D map renders). No API key, no server round trip:
 * we fetch the few tiles the route crosses and read pixels from a canvas.
 */

const Z = 13; // ~15 m per pixel at Balkan latitudes
const SIZE = 256;

const tileCache = new Map<string, Promise<Uint8ClampedArray | null>>();

function loadTile(x: number, y: number): Promise<Uint8ClampedArray | null> {
  const key = `${x}/${y}`;
  let p = tileCache.get(key);
  if (!p) {
    p = (async () => {
      try {
        const url = TERRARIUM_URL.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y));
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) return null;
        const bmp = await createImageBitmap(await res.blob());
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(bmp, 0, 0);
        return ctx.getImageData(0, 0, SIZE, SIZE).data;
      } catch {
        return null;
      }
    })();
    tileCache.set(key, p);
    p.then((v) => { if (!v) tileCache.delete(key); });
  }
  return p;
}

function project(lng: number, lat: number) {
  const n = 2 ** Z;
  const x = ((lng + 180) / 360) * n;
  const latR = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n;
  return { x, y };
}

function pixel(data: Uint8ClampedArray, px: number, py: number) {
  const i = (py * SIZE + px) * 4;
  return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
}

async function sample(lng: number, lat: number): Promise<number | null> {
  const { x, y } = project(lng, lat);
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const data = await loadTile(tx, ty);
  if (!data) return null;
  // Bilinear interpolation within the tile (clamped at the edges).
  const fx = Math.min(SIZE - 1.001, Math.max(0, (x - tx) * SIZE - 0.5));
  const fy = Math.min(SIZE - 1.001, Math.max(0, (y - ty) * SIZE - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const dx = fx - x0;
  const dy = fy - y0;
  const v =
    pixel(data, x0, y0) * (1 - dx) * (1 - dy) +
    pixel(data, x0 + 1, y0) * dx * (1 - dy) +
    pixel(data, x0, y0 + 1) * (1 - dx) * dy +
    pixel(data, x0 + 1, y0 + 1) * dx * dy;
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}

/** Elevation for a list of [lng, lat] positions (null where tiles failed). */
export async function elevationsFor(coords: Array<[number, number]>): Promise<Array<number | null>> {
  return Promise.all(coords.map(([lng, lat]) => sample(lng, lat)));
}

export async function elevationAt(lng: number, lat: number): Promise<number | null> {
  return sample(lng, lat);
}

/**
 * Fill in elevations for a track. With `overwrite`, every point is re-sampled
 * from the DEM (useful when GPS altitudes are noisy); otherwise only missing ones.
 * With `densifyM`, long straight legs get intermediate points so the profile
 * follows the terrain instead of drawing a straight line over a valley.
 */
export async function fillElevations(
  points: TrailCoord[],
  opts: { overwrite?: boolean; densifyM?: number } = {},
): Promise<TrailCoord[]> {
  const pts = opts.densifyM ? densify(points, opts.densifyM) : points;
  const need = pts.map((p, i) => (opts.overwrite || p[2] == null ? i : -1)).filter((i) => i >= 0);
  const eles = await elevationsFor(need.map((i) => [pts[i][0], pts[i][1]]));
  const out = pts.map((p) => [p[0], p[1], p[2]] as TrailCoord);
  need.forEach((i, k) => {
    if (eles[k] != null) out[i][2] = eles[k];
  });
  return out;
}
