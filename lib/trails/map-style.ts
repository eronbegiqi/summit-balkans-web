import type { StyleSpecification } from 'maplibre-gl';

export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export type BaseLayer = 'satellite' | 'topo' | 'streets';

export const BASE_LAYERS: Record<BaseLayer, { label: string; tiles: string[]; attribution: string; maxzoom: number }> = {
  satellite: {
    label: 'Satellite',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    maxzoom: 18,
  },
  topo: {
    label: 'Topo',
    tiles: [
      'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
      'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
      'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
    ],
    attribution: '© OpenStreetMap contributors, SRTM · © OpenTopoMap (CC-BY-SA)',
    maxzoom: 17,
  },
  streets: {
    label: 'Streets',
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    attribution: '© OpenStreetMap contributors',
    maxzoom: 19,
  },
};

/** A raster base map plus a Terrarium DEM for 3D terrain and hillshading. */
export function buildStyle(base: BaseLayer): StyleSpecification {
  const b = BASE_LAYERS[base];
  return {
    version: 8,
    sources: {
      base: { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution },
      dem: {
        type: 'raster-dem',
        tiles: [TERRARIUM_URL],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 14,
        attribution: 'Terrain © Mapzen, AWS Open Data',
      },
      hillshadeDem: {
        type: 'raster-dem',
        tiles: [TERRARIUM_URL],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 14,
      },
    },
    layers: [
      { id: 'base', type: 'raster', source: 'base' },
      {
        id: 'hillshade',
        type: 'hillshade',
        source: 'hillshadeDem',
        paint: {
          'hillshade-shadow-color': '#0E1310',
          'hillshade-exaggeration': base === 'satellite' ? 0.15 : 0.35,
        },
      },
    ],
    sky: {
      'sky-color': '#9cc3e6',
      'horizon-color': '#e8eef2',
      'fog-color': '#e8eef2',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.4,
    },
  };
}
