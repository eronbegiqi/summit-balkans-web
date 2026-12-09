'use client';

import type { TrailCoord } from './types';

/**
 * Snap a leg to real footpaths using the public BRouter server (OSM-based,
 * free, CORS-enabled). Returns null when routing fails, so the editor can fall
 * back to a straight line.
 */
export async function routeLeg(
  from: [number, number],
  to: [number, number],
  signal?: AbortSignal,
): Promise<TrailCoord[] | null> {
  const url =
    `https://brouter.de/brouter?lonlats=${from[0]},${from[1]}|${to[0]},${to[1]}` +
    `&profile=hiking-mountain&alternativeidx=0&format=geojson`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const json = await res.json();
    const coords: number[][] | undefined = json?.features?.[0]?.geometry?.coordinates;
    if (!coords?.length) return null;
    return coords.map((c) => [c[0], c[1], Number.isFinite(c[2]) ? c[2] : null]);
  } catch {
    return null;
  }
}
