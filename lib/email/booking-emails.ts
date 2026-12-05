import 'server-only';
import { createElement } from 'react';
import { render } from '@react-email/render';
import { Resend } from 'resend';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { guides } from '@/lib/db/schema';
import { getBookingById } from '@/lib/db/queries/bookings';
import { toDateInputValue } from '@/lib/db/utils';
import { CONTACT } from '@/lib/constants';
import { BookingConfirmation } from '@/emails/BookingConfirmation';
import { PaymentReminder } from '@/emails/PaymentReminder';
import { PreTripInfo, ReviewRequest } from '@/emails/BookingMessages';

export const BOOKING_EMAILS = {
  confirmation: 'Booking confirmation',
  payment_reminder: 'Balance reminder',
  pre_trip: 'Pre-trip information',
  review_request: 'Review request',
} as const;

export type BookingEmailTemplate = keyof typeof BOOKING_EMAILS;

export type BuiltEmail =
  | { ok: true; to: string; subject: string; html: string }
  | { ok: false; reason: string };

const DAY = 24 * 60 * 60 * 1000;

function longDate(iso: string) {
  if (!iso) return 'To be confirmed';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function daysFromToday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const today = new Date();
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - start) / DAY);
}

/** Build the email for a booking from its current data. Pure: sends nothing. */
export async function buildBookingEmail(bookingId: number, template: BookingEmailTemplate): Promise<BuiltEmail> {
  const booking = await getBookingById(bookingId);
  if (!booking) return { ok: false, reason: 'Booking not found.' };

  const { customer, tour, departure } = booking;
  const to = customer?.email;
  if (!to) return { ok: false, reason: 'This customer has no email address.' };

  const start = toDateInputValue(departure?.startDate ?? booking.customStartDate);
  const end = toDateInputValue(departure?.endDate ?? booking.customEndDate);
  const total = parseFloat(booking.totalEur) || 0;
  const paid = parseFloat(booking.paidAmountEur ?? '0') || 0;
  const balance = Math.max(0, total - paid);
  const adults = booking.numAdults ?? 1;
  const children = booking.numChildren ?? 0;
  const tourName = tour?.title ?? 'your tour';
  const ref = booking.bookingReference;
  const firstName = customer.firstName;

  let subject: string;
  let element: React.ReactElement;

  switch (template) {
    case 'confirmation': {
      const guide =
        departure?.guideId != null
          ? ((await db.select({ name: guides.name }).from(guides).where(eq(guides.id, departure.guideId)).limit(1))[0]?.name ?? 'To be confirmed')
          : 'To be confirmed';
      subject = `You're confirmed — ${tourName} · Ref ${ref}`;
      element = createElement(BookingConfirmation, {
        bookingRef: ref,
        firstName,
        tourName,
        departureDate: longDate(start),
        returnDate: longDate(end),
        guide,
        adults,
        children,
        addOns: [],
        totalPrice: total,
        paymentOption: booking.paymentType === 'FULL' ? 'full' : 'deposit',
        paymentAmount: booking.paymentType === 'FULL' ? total : parseFloat(booking.depositAmountEur ?? '0') || undefined,
      });
      break;
    }
    case 'payment_reminder': {
      if (balance <= 0) return { ok: false, reason: 'Nothing is owed on this booking.' };
      if (!start) return { ok: false, reason: 'Link a departure or set a start date first.' };
      const days = daysFromToday(start);
      if (days < 0) return { ok: false, reason: 'This trip has already started.' };
      // Balance is due 30 days before departure; if that has passed, ask for it within a week.
      const dueMs = Math.max(Date.parse(`${start}T00:00:00Z`) - 30 * DAY, Date.now() + 7 * DAY);
      subject = `Balance due — ${tourName} · ${ref}`;
      element = createElement(PaymentReminder, {
        bookingRef: ref,
        firstName,
        tourName,
        departureDate: longDate(start),
        dueDate: longDate(new Date(dueMs).toISOString().slice(0, 10)),
        totalPrice: total,
        paidAmount: paid,
        remainingAmount: balance,
        daysUntilDeparture: days,
      });
      break;
    }
    case 'pre_trip': {
      if (!start) return { ok: false, reason: 'Link a departure or set a start date first.' };
      subject = `Getting ready for ${tourName} · ${ref}`;
      element = createElement(PreTripInfo, {
        firstName,
        bookingRef: ref,
        tourName,
        dates: end && end !== start ? `${longDate(start)} – ${longDate(end)}` : longDate(start),
        travellers: adults + children,
        balanceEur: balance,
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.summitbalkans.com',
      });
      break;
    }
    case 'review_request': {
      subject = `How was ${tourName}?`;
      element = createElement(ReviewRequest, { firstName, tourName, reviewUrl: CONTACT.googleReviewsUrl });
      break;
    }
    default:
      return { ok: false, reason: 'Unknown email.' };
  }

  return { ok: true, to, subject, html: await render(element) };
}

const FROM = process.env.RESEND_FROM ?? `Summit Balkans <${process.env.RESEND_FROM_EMAIL ?? 'info@summitbalkans.com'}>`;

/** Send a built email through Resend. Throws if Resend rejects it. */
export async function deliverEmail(email: { to: string; subject: string; html: string }) {
  const { data, error } = await new Resend(process.env.RESEND_API_KEY ?? '').emails.send({
    from: FROM,
    to: [email.to],
    replyTo: CONTACT.email,
    subject: email.subject,
    html: email.html,
  });
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}
