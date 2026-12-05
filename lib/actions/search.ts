'use server';

import { getSession } from '@/lib/auth/session';
import { getBookingRows } from '@/lib/db/queries/bookings';
import { getCustomerRows } from '@/lib/db/queries/customers';
import { getInquiryRows } from '@/lib/db/queries/inquiries';
import { getTours } from '@/lib/db/queries/tours';
import { toDateInputValue } from '@/lib/db/utils';

export type SearchHit = { id: string; kind: 'booking' | 'customer' | 'inquiry' | 'tour'; title: string; description?: string; href: string };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const has = (q: string, ...fields: (string | null | undefined)[]) => fields.some((f) => f && norm(f).includes(q));

/**
 * Search bookings, customers, inquiries and tours for the ⌘K palette.
 * Reads the same cached lists the admin pages use, so it still works offline.
 */
export async function searchAdmin(query: string): Promise<SearchHit[]> {
  if (!(await getSession())) return [];
  const q = norm(query.trim());
  if (q.length < 2) return [];

  const [bookings, customers, inquiries, tours] = await Promise.all([getBookingRows(), getCustomerRows(), getInquiryRows(), getTours()]);
  const LIMIT = 5;

  const bookingHits: SearchHit[] = bookings
    .filter((b) => has(q, b.bookingReference, `${b.firstName} ${b.lastName}`, b.email, b.phone))
    .slice(0, LIMIT)
    .map((b) => ({
      id: `b${b.id}`,
      kind: 'booking',
      title: `${b.bookingReference} · ${b.firstName} ${b.lastName}`,
      description: [b.tourTitle, toDateInputValue(b.departureStart ?? b.customStart)].filter(Boolean).join(' · '),
      href: `/admin/bookings/${b.id}`,
    }));

  const customerHits: SearchHit[] = customers
    .filter((c) => has(q, `${c.firstName} ${c.lastName}`, c.email, c.phone))
    .slice(0, LIMIT)
    .map((c) => ({
      id: `c${c.id}`,
      kind: 'customer',
      title: `${c.firstName} ${c.lastName}`,
      description: `${c.email} · ${Number(c.bookingCount)} booking${Number(c.bookingCount) === 1 ? '' : 's'}`,
      href: `/admin/customers/${c.id}`,
    }));

  const inquiryHits: SearchHit[] = inquiries
    .filter((i) => has(q, i.name, i.email, i.subject, i.phone))
    .slice(0, LIMIT)
    .map((i) => ({
      id: `i${i.id}`,
      kind: 'inquiry',
      title: i.subject ? `${i.name} — ${i.subject}` : i.name,
      description: `${i.email} · ${String(i.status ?? 'NEW').toLowerCase().replace('_', ' ')}`,
      href: `/admin/inquiries/${i.id}`,
    }));

  const tourHits: SearchHit[] = tours
    .filter((t) => has(q, t.title, t.slug, t.country))
    .slice(0, LIMIT)
    .map((t) => ({ id: `t${t.id}`, kind: 'tour', title: t.title, description: `${t.durationDays} days${t.published ? '' : ' · draft'}`, href: `/admin/tours/${t.id}/edit` }));

  return [...bookingHits, ...customerHits, ...inquiryHits, ...tourHits];
}
