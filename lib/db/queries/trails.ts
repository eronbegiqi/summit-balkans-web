import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { cachedQuery } from '@/lib/db/cache';
import { tourTrails } from '@/lib/db/schema';
import { parseJsonField } from '@/lib/db/utils';
import { sanitizeTrail } from '@/lib/trails/geo';
import type { TourTrail } from '@/lib/trails/types';

/**
 * The tour's trail, or null when it has none. Also null (not an error) if the
 * `tour_trails` table hasn't been created yet, so tour pages keep rendering.
 */
export async function getTrailByTourId(tourId: number): Promise<TourTrail | null> {
  return cachedQuery<TourTrail | null>(`trails:tour:${tourId}`, async () => {
    const [row] = await db.select({ data: tourTrails.data }).from(tourTrails).where(eq(tourTrails.tourId, tourId)).limit(1);
    if (!row) return null;
    return sanitizeTrail(parseJsonField<unknown>(row.data, null));
  }, null);
}
