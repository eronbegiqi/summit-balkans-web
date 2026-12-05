'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db/client';
import { destinations, guides, blogPosts, reviews, departures, gearItems, gearUnits, gearRentals, tours } from '@/lib/db/schema';
import { count, eq, inArray } from 'drizzle-orm';
import { getSession } from '@/lib/auth/session';

async function requireAdmin() {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  return session;
}

// ─── Destinations ────────────────────────────────────────────────────────────

export async function saveDestination(id: number | null, data: Omit<typeof destinations.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>) {
  await requireAdmin();
  if (id) {
    await db.update(destinations).set(data).where(eq(destinations.id, id));
  } else {
    await db.insert(destinations).values(data);
  }
  revalidatePath('/admin/destinations');
}

export async function toggleDestinationPublished(id: number, published: boolean) {
  await requireAdmin();
  await db.update(destinations).set({ published }).where(eq(destinations.id, id));
  revalidatePath('/admin/destinations');
}

export async function deleteDestination(id: number) {
  await requireAdmin();
  await db.delete(destinations).where(eq(destinations.id, id));
  revalidatePath('/admin/destinations');
  revalidatePath('/destinations');
}

// ─── Guides ──────────────────────────────────────────────────────────────────

export async function saveGuide(id: number | null, data: Omit<typeof guides.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>) {
  await requireAdmin();
  if (id) {
    await db.update(guides).set(data).where(eq(guides.id, id));
  } else {
    await db.insert(guides).values(data);
  }
  revalidatePath('/admin/guides');
  revalidatePath('/about');
}

export async function toggleGuidePublished(id: number, published: boolean) {
  await requireAdmin();
  await db.update(guides).set({ published }).where(eq(guides.id, id));
  revalidatePath('/admin/guides');
  revalidatePath('/about');
}

export async function deleteGuide(id: number, options: { redirect?: boolean } = {}) {
  await requireAdmin();
  // Clear the guide from tours and departures first so nothing points at a missing guide.
  await db.update(tours).set({ assignedGuideId: null }).where(eq(tours.assignedGuideId, id));
  await db.update(departures).set({ guideId: null }).where(eq(departures.guideId, id));
  await db.delete(guides).where(eq(guides.id, id));
  revalidatePath('/admin/guides');
  revalidatePath('/admin/departures');
  revalidatePath('/about');
  if (options.redirect !== false) redirect('/admin/guides');
}

// ─── Departures ──────────────────────────────────────────────────────────────

export async function saveDeparture(id: number | null, data: Omit<typeof departures.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>) {
  await requireAdmin();
  if (id) {
    await db.update(departures).set(data).where(eq(departures.id, id));
  } else {
    await db.insert(departures).values(data);
  }
  revalidatePath('/admin/departures');
}

export async function deleteDeparture(id: number) {
  await requireAdmin();
  await db.delete(departures).where(eq(departures.id, id));
  revalidatePath('/admin/departures');
  redirect('/admin/departures');
}

// ─── Blog Posts ───────────────────────────────────────────────────────────────

export async function saveBlogPost(id: number | null, data: Omit<typeof blogPosts.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>) {
  await requireAdmin();

  // Stamp publishedAt the first time a post goes live, regardless of whether
  // that happens via this form's checkbox or the separate list-page toggle —
  // without this, a post published directly here (not via toggleBlogPublished)
  // never gets a publish date, which breaks its display date and sitemap entry.
  const payload = { ...data };
  if (payload.published && !payload.publishedAt) {
    const alreadyPublishedAt = id
      ? (await db.select({ publishedAt: blogPosts.publishedAt }).from(blogPosts).where(eq(blogPosts.id, id)))[0]?.publishedAt
      : null;
    if (!alreadyPublishedAt) payload.publishedAt = new Date();
  }

  if (id) {
    await db.update(blogPosts).set(payload).where(eq(blogPosts.id, id));
    revalidatePath(`/blog/${payload.slug}`);
  } else {
    const [result] = await db.insert(blogPosts).values(payload);
    const newId = Number((result as unknown as { insertId: number }).insertId);
    revalidatePath('/admin/blog');
    revalidatePath('/blog');
    redirect(`/admin/blog/${newId}/edit`);
  }
  revalidatePath('/admin/blog');
  revalidatePath('/blog');
}

export async function toggleBlogPublished(id: number, published: boolean) {
  await requireAdmin();
  await db.update(blogPosts)
    .set({ published, ...(published ? { publishedAt: new Date() } : {}) })
    .where(eq(blogPosts.id, id));
  revalidatePath('/admin/blog');
  revalidatePath('/blog');
}

export async function deleteBlogPost(id: number) {
  await requireAdmin();
  await db.delete(blogPosts).where(eq(blogPosts.id, id));
  revalidatePath('/admin/blog');
  revalidatePath('/blog');
}

// ─── Reviews ─────────────────────────────────────────────────────────────────

export async function saveReview(id: number | null, data: Omit<typeof reviews.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>) {
  await requireAdmin();
  if (id) {
    await db.update(reviews).set(data).where(eq(reviews.id, id));
  } else {
    await db.insert(reviews).values(data);
  }
  revalidatePath('/admin/reviews');
}

export async function toggleReviewFeatured(id: number, featured: boolean) {
  await requireAdmin();
  await db.update(reviews).set({ featured }).where(eq(reviews.id, id));
  revalidatePath('/admin/reviews');
}

export async function toggleReviewPublished(id: number, published: boolean) {
  await requireAdmin();
  await db.update(reviews).set({ published }).where(eq(reviews.id, id));
  revalidatePath('/admin/reviews');
}

export async function deleteReview(id: number) {
  await requireAdmin();
  await db.delete(reviews).where(eq(reviews.id, id));
  revalidatePath('/admin/reviews');
  revalidatePath('/');
}

// ─── Gear Items ───────────────────────────────────────────────────────────────

export async function saveGearItem(id: number | null, data: Omit<typeof gearItems.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>) {
  await requireAdmin();
  if (id) {
    await db.update(gearItems).set(data).where(eq(gearItems.id, id));
  } else {
    await db.insert(gearItems).values(data);
  }
  revalidatePath('/admin/gear');
}

export async function toggleGearPublished(id: number, published: boolean) {
  await requireAdmin();
  await db.update(gearItems).set({ published }).where(eq(gearItems.id, id));
  revalidatePath('/admin/gear');
  revalidatePath('/gear');
}

/** Gear that has ever been rented can't be deleted: the rentals would lose their item. */
export async function deleteGearItem(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin();
  const units = await db.select({ id: gearUnits.id }).from(gearUnits).where(eq(gearUnits.gearItemId, id));
  const unitIds = units.map((u) => u.id);
  if (unitIds.length) {
    const [{ n }] = await db.select({ n: count() }).from(gearRentals).where(inArray(gearRentals.gearUnitId, unitIds));
    if (n > 0) return { ok: false, error: `This item has ${n} rental${n === 1 ? '' : 's'} on record. Hide it instead.` };
    await db.delete(gearUnits).where(inArray(gearUnits.id, unitIds));
  }
  await db.delete(gearItems).where(eq(gearItems.id, id));
  revalidatePath('/admin/gear');
  revalidatePath('/gear');
  return { ok: true };
}
