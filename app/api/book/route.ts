export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { render } from "@react-email/render";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { bookings, customers, departures, tours } from "@/lib/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { recordNewsletterOptIn } from "@/lib/newsletter";
import { BookingConfirmation } from "@/emails/BookingConfirmation";
import { AdminBookingAlert } from "@/emails/AdminBookingAlert";

const bookingSchema = z.object({
  // Slug of the tour the visitor is booking. Optional only so a page cached from
  // before this field existed can still submit; the departure then decides the tour.
  tourSlug: z.string().min(1).optional(),
  // The wizard sends the DB id as a string. Its offline fallback list uses ids like
  // "dep-002", which are not real departures and are rejected below.
  departureId: z.union([z.string(), z.number()]),
  departureDate: z.string(),
  returnDate: z.string(),
  guide: z.string(),
  tourName: z.string(),
  adults: z.number().min(1),
  children: z.number().min(0),
  addOns: z.array(z.string()),
  totalPrice: z.number(),
  paymentOption: z.enum(["deposit", "full"]).default("deposit"),
  paymentAmount: z.number().positive(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  dietary: z.string().optional(),
  fitness: z.string().optional(),
  emergencyName: z.string().optional(),
  emergencyPhone: z.string().optional(),
  newsletter: z.boolean().optional(),
});

function generateRef(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let ref = "SB-";
  for (let i = 0; i < 8; i++) ref += chars[Math.floor(Math.random() * chars.length)];
  return ref;
}

class BookingError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const getResend = () => new Resend(process.env.RESEND_API_KEY ?? '');
const FROM = process.env.RESEND_FROM ?? "Summit Balkans <info@summitbalkans.com>";
const ADMIN = process.env.ADMIN_EMAIL ?? "info@summitbalkans.com";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = bookingSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid data", issues: result.error.issues }, { status: 400 });
    }

    const data = result.data;
    const departureId = Number(data.departureId);
    if (!Number.isInteger(departureId) || departureId <= 0) {
      return NextResponse.json({ error: "Please pick one of the listed departure dates." }, { status: 400 });
    }
    const seats = data.adults + data.children;

    const [departure] = await db.select().from(departures).where(eq(departures.id, departureId)).limit(1);
    if (!departure || departure.status === "CANCELLED") {
      return NextResponse.json({ error: "This departure is no longer available." }, { status: 404 });
    }
    if (data.tourSlug) {
      const [tour] = await db.select({ id: tours.id }).from(tours).where(eq(tours.slug, data.tourSlug)).limit(1);
      if (!tour) return NextResponse.json({ error: "Tour not found." }, { status: 404 });
      if (tour.id !== departure.tourId) {
        return NextResponse.json({ error: "This departure does not belong to the selected tour." }, { status: 400 });
      }
    }
    if (departure.capacity - (departure.bookedCount ?? 0) < seats) {
      return NextResponse.json({ error: "Not enough spots left on this departure." }, { status: 409 });
    }

    // The price always comes from the database, never from the browser. A different
    // total means the visitor's page is out of date, so they must see the new price first.
    const [tourPrice] = await db.select({ price: tours.pricePerPersonEur }).from(tours).where(eq(tours.id, departure.tourId)).limit(1);
    const pricePerPerson = Number(departure.pricePerPersonEur ?? tourPrice?.price ?? 0);
    if (!(pricePerPerson > 0)) {
      return NextResponse.json({ error: "This departure has no price yet. Please message us on WhatsApp to book." }, { status: 409 });
    }
    const totalPrice = pricePerPerson * seats;
    if (Math.abs(totalPrice - data.totalPrice) > 0.01) {
      return NextResponse.json({ error: "The price has changed. Please refresh the page and try again." }, { status: 409 });
    }
    const depositAmount = Math.ceil(totalPrice * 0.2);
    const paymentAmount = data.paymentOption === "full" ? totalPrice : depositAmount;

    const bookingRef = generateRef();
    const fullName = `${data.firstName} ${data.lastName}`;

    // Upsert customer
    let [customer] = await db.select().from(customers).where(eq(customers.email, data.email)).limit(1);
    if (!customer) {
      await db.insert(customers).values({
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone ?? undefined,
        dietaryRequirements: data.dietary ?? undefined,
        emergencyContactName: data.emergencyName ?? undefined,
        emergencyContactPhone: data.emergencyPhone ?? undefined,
      });
      [customer] = await db.select().from(customers).where(eq(customers.email, data.email)).limit(1);
    }

    // Hold the seats and save the booking together. The seat update only succeeds
    // while enough spots remain, so two visitors can't both take the last spots.
    // A NEW booking holds seats, same rule as adjustSeats in lib/actions/bookings.ts.
    await db.transaction(async (tx) => {
      const [held] = await tx
        .update(departures)
        .set({ bookedCount: sql`COALESCE(${departures.bookedCount}, 0) + ${seats}` })
        .where(and(
          eq(departures.id, departure.id),
          sql`${departures.capacity} - COALESCE(${departures.bookedCount}, 0) >= ${seats}`,
        ));
      if (held.affectedRows !== 1) throw new BookingError("Not enough spots left on this departure.", 409);

      await tx.insert(bookings).values({
        bookingReference: bookingRef,
        customerId: customer.id,
        tourId: departure.tourId,
        departureId: departure.id,
        numAdults: data.adults,
        numChildren: data.children,
        travelersData: [{ firstName: data.firstName, lastName: data.lastName, email: data.email, phone: data.phone }],
        basePriceEur: String(totalPrice),
        totalEur: String(totalPrice),
        paymentType: data.paymentOption === "full" ? "FULL" : "DEPOSIT",
        depositAmountEur: String(depositAmount),
        paidAmountEur: "0",
        paymentStatus: "PENDING",
        paymentMethod: "BANK_TRANSFER",
        bookingSource: "DIRECT",
        status: "NEW",
        internalNotes: `Payment: ${data.paymentOption} (€${paymentAmount}) | Add-ons: ${data.addOns.join(", ")} | Guide: ${data.guide}`,
        termsAcceptedAt: new Date(),
      });
    });

    await Promise.all([
      getResend().emails.send({
        from: FROM,
        to: data.email,
        subject: `Spot reserved — ${data.tourName} · ${bookingRef}`,
        html: await render(BookingConfirmation({
          bookingRef,
          firstName: data.firstName,
          tourName: data.tourName,
          departureDate: data.departureDate,
          returnDate: data.returnDate,
          guide: data.guide,
          adults: data.adults,
          children: data.children,
          addOns: data.addOns,
          totalPrice,
          paymentOption: data.paymentOption,
          paymentAmount,
        })),
      }),
      getResend().emails.send({
        from: FROM,
        to: ADMIN,
        replyTo: data.email,
        subject: `New booking ${bookingRef} — ${fullName} · ${data.tourName} · ${data.paymentOption === "full" ? "full" : "deposit"}`,
        html: await render(AdminBookingAlert({
          bookingRef,
          firstName: fullName,
          email: data.email,
          phone: data.phone,
          tourName: data.tourName,
          departureDate: data.departureDate,
          returnDate: data.returnDate,
          guide: data.guide,
          adults: data.adults,
          children: data.children,
          addOns: data.addOns,
          totalPrice,
          paymentOption: data.paymentOption,
          paymentAmount,
          dietary: data.dietary,
          fitness: data.fitness,
          emergencyName: data.emergencyName,
          emergencyPhone: data.emergencyPhone,
        })),
      }),
    ]);

    if (data.newsletter) {
      await recordNewsletterOptIn({ email: data.email, name: fullName, source: "booking form" }).catch((e) => console.error("[api/book] newsletter", e));
    }

    return NextResponse.json({ ok: true, bookingRef });
  } catch (err) {
    if (err instanceof BookingError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[api/book]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
