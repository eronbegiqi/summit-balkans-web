'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db/client';
import { tours, tourTrails } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { getSession } from '@/lib/auth/session';
import { hasTrack, sanitizeTrail } from '@/lib/trails/geo';

type TourPayload = Omit<typeof tours.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>;

async function requireAdmin() {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  return session;
}

/**
 * Save the tour and, when `trail` is passed, its 3D-map trail. `trail: null`
 * removes the trail; leaving it `undefined` keeps whatever is stored.
 */
export async function saveTour(id: number | null, data: TourPayload, trail?: unknown) {
  await requireAdmin();

  let tourId = id;
  if (id) {
    await db.update(tours).set(data).where(eq(tours.id, id));
  } else {
    const [result] = await db.insert(tours).values(data);
    tourId = Number((result as unknown as { insertId: number }).insertId);
  }

  // The tour itself is saved by now; a trail failure is reported, not thrown,
  // so the guide doesn't lose their other edits.
  let trailError: string | null = null;
  if (tourId && trail !== undefined) {
    try {
      await saveTrail(tourId, trail);
    } catch (err) {
      console.error('[saveTour] trail save failed', err);
      trailError = 'The tour was saved, but the trail map could not be saved.';
    }
  }

  revalidatePath('/admin/tours');
  revalidatePath(`/tours/${data.slug}`);
  if (!id) redirect(`/admin/tours/${tourId}/edit`);
  revalidatePath(`/admin/tours/${id}/edit`);
  return { trailError };
}

async function saveTrail(tourId: number, input: unknown) {
  const trail = input === null ? null : sanitizeTrail(input);
  if (!trail || (!hasTrack(trail) && trail.pois.length === 0)) {
    await db.delete(tourTrails).where(eq(tourTrails.tourId, tourId));
    return;
  }
  await db
    .insert(tourTrails)
    .values({ tourId, data: trail })
    .onDuplicateKeyUpdate({ set: { data: trail } });
}

export async function toggleTourPublished(id: number, published: boolean) {
  await requireAdmin();
  await db.update(tours).set({ published }).where(eq(tours.id, id));
  revalidatePath('/admin/tours');
  revalidatePath(`/admin/tours/${id}/edit`);
}

export async function deleteTour(id: number, options: { redirect?: boolean } = {}) {
  await requireAdmin();
  await db.delete(tours).where(eq(tours.id, id));
  revalidatePath('/admin/tours');
  if (options.redirect !== false) redirect('/admin/tours');
}
