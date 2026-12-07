'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { bookings, activityLog, paymentTransactions, gearRentals, customers, departures, tours } from '@/lib/db/schema';
import { getSession } from '@/lib/auth/session';
import { BOOKING_EMAILS, buildBookingEmail, deliverEmail, type BookingEmailTemplate } from '@/lib/email/booking-emails';

async function getAdminSession() {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  return session;
}

type Booking = typeof bookings.$inferSelect;
type BookingStatus = NonNullable<Booking['status']>;
type PaymentMethod = 'BANK_TRANSFER' | 'CASH' | 'OTHER';
type Changes = Record<string, { from: unknown; to: unknown }>;

/** Statuses that hold seats on a departure. */
const HOLDS_SEATS = (status: Booking['status']) => status !== 'CANCELLED' && status !== 'REFUNDED';
const people = (b: Pick<Booking, 'numAdults' | 'numChildren'>) => (b.numAdults ?? 0) + (b.numChildren ?? 0);

async function adjustSeats(departureId: number | null | undefined, delta: number) {
  if (!departureId || !delta) return;
  await db
    .update(departures)
    .set({ bookedCount: sql`GREATEST(0, COALESCE(${departures.bookedCount}, 0) + ${delta})` })
    .where(eq(departures.id, departureId));
}

async function log(adminUserId: number | null, bookingId: number, action: string, changes: Changes = {}) {
  await db.insert(activityLog).values({ adminUserId, entityType: 'booking', entityId: bookingId, action, changes });
}

function refresh(bookingId?: number) {
  revalidatePath('/admin/bookings');
  if (bookingId) revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath('/admin/departures');
  revalidatePath('/admin/customers');
  revalidatePath('/admin/dashboard');
}

async function getBooking(bookingId: number) {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) throw new Error('Booking not found');
  return booking;
}

function generateReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let ref = 'SB-';
  for (let i = 0; i < 8; i++) ref += chars[Math.floor(Math.random() * chars.length)];
  return ref;
}

/* ─── Status ─────────────────────────────────────────────────────────────── */

export async function updateBookingStatus(bookingId: number, newStatus: BookingStatus) {
  const session = await getAdminSession();
  const booking = await getBooking(bookingId);
  if (booking.status === newStatus) return;

  await db.update(bookings).set({ status: newStatus }).where(eq(bookings.id, bookingId));

  // Cancelling frees the seats; reinstating takes them back.
  const before = HOLDS_SEATS(booking.status);
  const after = HOLDS_SEATS(newStatus);
  if (before !== after) await adjustSeats(booking.departureId, after ? people(booking) : -people(booking));

  await log(session.adminUserId, bookingId, 'status_change', { status: { from: booking.status, to: newStatus } });
  refresh(bookingId);
}

export async function cancelBooking(bookingId: number) {
  await updateBookingStatus(bookingId, 'CANCELLED');
}

/* ─── Notes ──────────────────────────────────────────────────────────────── */

export async function saveInternalNotes(bookingId: number, notes: string) {
  const session = await getAdminSession();
  await db.update(bookings).set({ internalNotes: notes }).where(eq(bookings.id, bookingId));
  await log(session.adminUserId, bookingId, 'notes_updated');
  revalidatePath(`/admin/bookings/${bookingId}`);
}

/* ─── Delete ─────────────────────────────────────────────────────────────── */

export async function deleteBooking(bookingId: number, options: { redirect?: boolean } = {}) {
  const session = await getAdminSession();
  const booking = await getBooking(bookingId);

  await Promise.all([
    db.delete(paymentTransactions).where(eq(paymentTransactions.bookingId, bookingId)),
    db.delete(gearRentals).where(eq(gearRentals.bookingId, bookingId)),
    db.delete(activityLog).where(and(eq(activityLog.entityType, 'booking'), eq(activityLog.entityId, bookingId))),
  ]);
  await db.delete(bookings).where(eq(bookings.id, bookingId));
  if (HOLDS_SEATS(booking.status)) await adjustSeats(booking.departureId, -people(booking));

  await log(session.adminUserId, bookingId, 'deleted', { deleted: { from: booking.bookingReference, to: null } });

  refresh();
  if (options.redirect !== false) redirect('/admin/bookings');
}

/* ─── Payments ───────────────────────────────────────────────────────────── */

export async function recordManualPayment(bookingId: number, amountEur: number, method: PaymentMethod, reference: string) {
  const session = await getAdminSession();
  if (!(amountEur > 0)) throw new Error('Enter an amount above zero');
  const booking = await getBooking(bookingId);

  const newPaid = Math.round((parseFloat(booking.paidAmountEur ?? '0') + amountEur) * 100) / 100;
  const total = parseFloat(booking.totalEur);
  const newPaymentStatus = newPaid >= total ? 'PAID' : newPaid > 0 ? 'DEPOSIT_PAID' : 'PENDING';

  await Promise.all([
    db
      .update(bookings)
      .set({ paidAmountEur: String(newPaid), paymentStatus: newPaymentStatus, paymentMethod: method, paymentReference: reference || undefined })
      .where(eq(bookings.id, bookingId)),
    db.insert(paymentTransactions).values({
      bookingId,
      transactionType: 'PAYMENT',
      paymentMethod: method,
      amountEur: String(amountEur),
      status: 'SUCCESS',
      externalReference: reference || undefined,
      processedById: session.adminUserId,
    }),
    log(session.adminUserId, bookingId, 'manual_payment', {
      amount: { from: null, to: amountEur },
      paid: { from: booking.paidAmountEur, to: String(newPaid) },
      method: { from: null, to: method },
    }),
  ]);

  refresh(bookingId);
}

/* ─── Create ─────────────────────────────────────────────────────────────── */

const optionalText = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((v) => v || undefined);

const bookingInput = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  phone: optionalText,
  tourId: z.number().int().positive('Choose a tour'),
  departureId: z.number().int().positive().nullable(),
  customStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  numAdults: z.number().int().min(1, 'At least one adult').max(50),
  numChildren: z.number().int().min(0).max(50),
  totalEur: z.number().min(0).max(1_000_000),
  paymentType: z.enum(['DEPOSIT', 'FULL']),
  bookingSource: z.enum(['DIRECT', 'VIATOR', 'GETYOURGUIDE', 'OTHER']),
  status: z.enum(['NEW', 'CONFIRMED']),
  notes: optionalText,
});

export type CreateBookingInput = z.input<typeof bookingInput>;
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export async function createBooking(input: CreateBookingInput): Promise<ActionResult<{ id: number }>> {
  const session = await getAdminSession();
  const parsed = bookingInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form' };
  const data = parsed.data;

  const [tour] = await db.select({ id: tours.id }).from(tours).where(eq(tours.id, data.tourId)).limit(1);
  if (!tour) return { ok: false, error: 'That tour no longer exists' };

  if (data.departureId) {
    const [dep] = await db.select().from(departures).where(eq(departures.id, data.departureId)).limit(1);
    if (!dep || dep.tourId !== data.tourId) return { ok: false, error: 'That departure is not for this tour' };
    const left = dep.capacity - (dep.bookedCount ?? 0);
    if (data.numAdults + data.numChildren > left) {
      return { ok: false, error: `Only ${Math.max(0, left)} seat${left === 1 ? '' : 's'} left on that departure` };
    }
  }

  // Find or create the customer by email.
  let [customer] = await db.select().from(customers).where(eq(customers.email, data.email)).limit(1);
  if (!customer) {
    await db.insert(customers).values({ email: data.email, firstName: data.firstName, lastName: data.lastName, phone: data.phone });
    [customer] = await db.select().from(customers).where(eq(customers.email, data.email)).limit(1);
  }

  let reference = generateReference();
  for (let i = 0; i < 5; i++) {
    const [clash] = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.bookingReference, reference)).limit(1);
    if (!clash) break;
    reference = generateReference();
  }

  const [result] = await db.insert(bookings).values({
    bookingReference: reference,
    customerId: customer.id,
    tourId: data.tourId,
    departureId: data.departureId,
    customStartDate: data.departureId ? null : data.customStartDate ? new Date(`${data.customStartDate}T00:00:00`) : null,
    numAdults: data.numAdults,
    numChildren: data.numChildren,
    basePriceEur: String(data.totalEur),
    totalEur: String(data.totalEur),
    paymentType: data.paymentType,
    depositAmountEur: String(Math.ceil(data.totalEur * 0.2)),
    paidAmountEur: '0',
    paymentStatus: 'PENDING',
    bookingSource: data.bookingSource,
    status: data.status,
    internalNotes: data.notes,
  });
  const id = Number((result as unknown as { insertId: number }).insertId);

  await adjustSeats(data.departureId, data.numAdults + data.numChildren);
  await log(session.adminUserId, id, 'created', { reference: { from: null, to: reference } });

  refresh(id);
  return { ok: true, data: { id } };
}

/* ─── Edit ───────────────────────────────────────────────────────────────── */

const detailsInput = z.object({
  numAdults: z.number().int().min(1, 'At least one adult').max(50),
  numChildren: z.number().int().min(0).max(50),
  totalEur: z.number().min(0).max(1_000_000),
  depositAmountEur: z.number().min(0).max(1_000_000),
  paymentType: z.enum(['DEPOSIT', 'FULL']),
  bookingSource: z.enum(['DIRECT', 'VIATOR', 'GETYOURGUIDE', 'OTHER']),
});

export type BookingDetailsInput = z.input<typeof detailsInput>;

export async function updateBookingDetails(bookingId: number, input: BookingDetailsInput): Promise<ActionResult> {
  const session = await getAdminSession();
  const parsed = detailsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form' };
  const data = parsed.data;
  const booking = await getBooking(bookingId);

  const seatDelta = data.numAdults + data.numChildren - people(booking);
  if (seatDelta > 0 && booking.departureId && HOLDS_SEATS(booking.status)) {
    const [dep] = await db.select().from(departures).where(eq(departures.id, booking.departureId)).limit(1);
    if (dep && seatDelta > dep.capacity - (dep.bookedCount ?? 0)) return { ok: false, error: 'Not enough seats left on this departure' };
  }

  const paid = parseFloat(booking.paidAmountEur ?? '0');
  const paymentStatus =
    booking.paymentStatus === 'REFUNDED' || booking.paymentStatus === 'PARTIALLY_REFUNDED' || booking.paymentStatus === 'FAILED'
      ? booking.paymentStatus
      : paid <= 0
        ? 'PENDING'
        : paid >= data.totalEur
          ? 'PAID'
          : 'DEPOSIT_PAID';

  await db
    .update(bookings)
    .set({
      numAdults: data.numAdults,
      numChildren: data.numChildren,
      totalEur: String(data.totalEur),
      depositAmountEur: String(data.depositAmountEur),
      paymentType: data.paymentType,
      bookingSource: data.bookingSource,
      paymentStatus,
    })
    .where(eq(bookings.id, bookingId));
  if (HOLDS_SEATS(booking.status)) await adjustSeats(booking.departureId, seatDelta);

  const changes: Changes = {};
  const compare: [string, unknown, unknown][] = [
    ['adults', booking.numAdults, data.numAdults],
    ['children', booking.numChildren, data.numChildren],
    ['total', parseFloat(booking.totalEur), data.totalEur],
    ['deposit', parseFloat(booking.depositAmountEur ?? '0'), data.depositAmountEur],
    ['paymentType', booking.paymentType, data.paymentType],
    ['source', booking.bookingSource, data.bookingSource],
  ];
  for (const [key, from, to] of compare) if (from !== to) changes[key] = { from, to };
  if (Object.keys(changes).length) await log(session.adminUserId, bookingId, 'updated', changes);

  refresh(bookingId);
  return { ok: true, data: undefined };
}

/** Attach a booking to a departure (and its tour), or detach it. Moves the seats too. */
export async function linkBookingDeparture(bookingId: number, departureId: number | null): Promise<ActionResult> {
  const session = await getAdminSession();
  const booking = await getBooking(bookingId);
  if (booking.departureId === departureId) return { ok: true, data: undefined };

  let tourId = booking.tourId;
  if (departureId) {
    const [dep] = await db.select().from(departures).where(eq(departures.id, departureId)).limit(1);
    if (!dep) return { ok: false, error: 'Departure not found' };
    if (HOLDS_SEATS(booking.status) && people(booking) > dep.capacity - (dep.bookedCount ?? 0)) {
      return { ok: false, error: 'Not enough seats left on that departure' };
    }
    tourId = dep.tourId;
  }

  await db.update(bookings).set({ departureId, tourId, customStartDate: departureId ? null : booking.customStartDate }).where(eq(bookings.id, bookingId));
  if (HOLDS_SEATS(booking.status)) {
    await adjustSeats(booking.departureId, -people(booking));
    await adjustSeats(departureId, people(booking));
  }
  await log(session.adminUserId, bookingId, 'departure_linked', { departure: { from: booking.departureId, to: departureId } });

  refresh(bookingId);
  return { ok: true, data: undefined };
}

/* ─── Emails ─────────────────────────────────────────────────────────────── */

export async function previewBookingEmail(bookingId: number, template: BookingEmailTemplate) {
  await getAdminSession();
  return buildBookingEmail(bookingId, template);
}

export async function sendBookingEmail(bookingId: number, template: BookingEmailTemplate): Promise<ActionResult<{ to: string }>> {
  const session = await getAdminSession();
  const email = await buildBookingEmail(bookingId, template);
  if (!email.ok) return { ok: false, error: email.reason };

  try {
    const messageId = await deliverEmail(email);
    await log(session.adminUserId, bookingId, 'email_sent', {
      email: { from: null, to: BOOKING_EMAILS[template] },
      to: { from: null, to: email.to },
      subject: { from: null, to: email.subject },
      ...(messageId ? { messageId: { from: null, to: messageId } } : {}),
    });
  } catch (err) {
    await log(session.adminUserId, bookingId, 'email_failed', {
      email: { from: null, to: BOOKING_EMAILS[template] },
      error: { from: null, to: err instanceof Error ? err.message : 'unknown' },
    });
    return { ok: false, error: 'The email could not be sent. Try again in a moment.' };
  }

  revalidatePath(`/admin/bookings/${bookingId}`);
  return { ok: true, data: { to: email.to } };
}

/** Confirm a new booking and email the customer in one step. */
export async function confirmAndEmail(bookingId: number): Promise<ActionResult<{ to: string }>> {
  await updateBookingStatus(bookingId, 'CONFIRMED');
  return sendBookingEmail(bookingId, 'confirmation');
}
