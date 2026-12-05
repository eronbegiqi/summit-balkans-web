export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { and, eq, isNull, notInArray, or } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { activityLog, bookings, departures } from '@/lib/db/schema';
import { BOOKING_EMAILS, buildBookingEmail, deliverEmail } from '@/lib/email/booking-emails';

// Emails a balance reminder to bookings whose trip starts in exactly 37 days
// (one week before the 30-day payment deadline). Bookings paid in full are skipped.
// Each email sent (or failed) is written to the booking's history in the admin.

function targetDate(daysAhead: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d;
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const target = targetDate(37);

    const due = await db
      .select({ id: bookings.id, ref: bookings.bookingReference })
      .from(bookings)
      .leftJoin(departures, eq(bookings.departureId, departures.id))
      .where(
        and(
          notInArray(bookings.paymentStatus, ['PAID', 'REFUNDED', 'FAILED']),
          notInArray(bookings.status, ['CANCELLED', 'REFUNDED', 'COMPLETED']),
          or(
            eq(departures.startDate, target.toISOString().slice(0, 10)),
            and(isNull(bookings.departureId), eq(bookings.customStartDate, target))
          )
        )
      );

    if (due.length === 0) return NextResponse.json({ ok: true, sent: 0, message: 'No reminders due today' });

    let sent = 0;
    const failed: string[] = [];
    for (const { id, ref } of due) {
      const email = await buildBookingEmail(id, 'payment_reminder');
      if (!email.ok) continue; // nothing owed, no date, etc.
      try {
        await deliverEmail(email);
        sent++;
        await db.insert(activityLog).values({
          adminUserId: null,
          entityType: 'booking',
          entityId: id,
          action: 'email_sent',
          changes: {
            email: { from: null, to: BOOKING_EMAILS.payment_reminder },
            to: { from: null, to: email.to },
            subject: { from: null, to: email.subject },
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'unknown error';
        failed.push(`${ref}: ${message}`);
        await db.insert(activityLog).values({
          adminUserId: null,
          entityType: 'booking',
          entityId: id,
          action: 'email_failed',
          changes: { email: { from: null, to: BOOKING_EMAILS.payment_reminder }, error: { from: null, to: message } },
        });
      }
    }

    console.log(`[cron/payment-reminder] sent=${sent} failed=${failed.length} date=${target.toISOString().slice(0, 10)}`);
    return NextResponse.json({ ok: true, sent, failed: failed.length ? failed : undefined });
  } catch (err) {
    console.error('[cron/payment-reminder]', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
