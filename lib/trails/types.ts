/**
 * Trail data for a tour's interactive 3D map.
 *
 * Stored as one JSON document per tour in `tour_trails.data`. A trail is a list
 * of segments (usually one per day/stage) plus points of interest. Coordinates
 * are [lng, lat, ele] — GeoJSON order — with ele in metres or null when unknown.
 */

export type TrailCoord = [lng: number, lat: number, ele: number | null];

export type TrailSegment = {
  id: string;
  /** e.g. "Day 1 · Theth → Valbona" */
  name: string;
  points: TrailCoord[];
};

export const POI_TYPES = [
  'start',
  'finish',
  'summit',
  'pass',
  'viewpoint',
  'lake',
  'waterfall',
  'water',
  'hut',
  'village',
  'camp',
  'photo',
  'border',
  'warning',
  'info',
] as const;

export type PoiType = (typeof POI_TYPES)[number];

export type TrailPoi = {
  id: string;
  type: PoiType;
  name: string;
  description?: string;
  photoUrl?: string;
  lng: number;
  lat: number;
  ele?: number | null;
};

/** Headline numbers. `auto` = computed from the track; otherwise the guide typed them in. */
export type TrailStats = {
  distanceKm: number;
  gainM: number;
  lossM: number;
  minEleM: number | null;
  maxEleM: number | null;
  /** Estimated moving time in hours (DIN 33466 hiking-time formula). */
  durationH: number;
  /** Steepest sustained grade along the route, in percent. */
  maxGradePct: number;
};

export type TourTrail = {
  version: 1;
  segments: TrailSegment[];
  pois: TrailPoi[];
  /** Manual overrides typed by the guide; any field left out is computed. */
  manualStats?: Partial<Record<'distanceKm' | 'gainM' | 'lossM' | 'maxEleM' | 'durationH', number>>;
};

export const EMPTY_TRAIL: TourTrail = { version: 1, segments: [], pois: [] };

export const POI_META: Record<PoiType, { label: string; emoji: string; color: string }> = {
  start: { label: 'Start', emoji: '🚩', color: '#2e8a57' },
  finish: { label: 'Finish', emoji: '🏁', color: '#0E1310' },
  summit: { label: 'Summit', emoji: '⛰️', color: '#B45D3C' },
  pass: { label: 'Mountain pass', emoji: '🧗', color: '#a16207' },
  viewpoint: { label: 'Viewpoint', emoji: '👀', color: '#7c3aed' },
  lake: { label: 'Lake', emoji: '💧', color: '#0284c7' },
  waterfall: { label: 'Waterfall', emoji: '🌊', color: '#0891b2' },
  water: { label: 'Water source', emoji: '🚰', color: '#0ea5e9' },
  hut: { label: 'Hut / guesthouse', emoji: '🏠', color: '#3B4A2E' },
  village: { label: 'Village', emoji: '🏘️', color: '#57534e' },
  camp: { label: 'Camp', emoji: '⛺', color: '#65a30d' },
  photo: { label: 'Photo spot', emoji: '📸', color: '#db2777' },
  border: { label: 'Border crossing', emoji: '🛂', color: '#475569' },
  warning: { label: 'Caution', emoji: '⚠️', color: '#dc2626' },
  info: { label: 'Info', emoji: 'ℹ️', color: '#2563eb' },
};

/** Colours for successive segments/days. */
export const SEGMENT_COLORS = ['#e4572e', '#2e8a57', '#2563eb', '#a16207', '#7c3aed', '#db2777', '#0891b2', '#65a30d'];
