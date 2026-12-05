import { db } from '@/lib/db/client';
import { cachedQuery } from '@/lib/db/cache';
import { bookings, customers, tours, departures, gearRentals, gearUnits, gearItems, paymentTransactions } from '@/lib/db/schema';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';

export type BookingListItem = {
  id: number;
  bookingReference: string;
  customerName: string;
  customerEmail: string;
  tourTitle: string;
  departureDate: string | null;
  totalEur: string;
  paymentStatus: string;
  status: string;
  bookingSource: string;
  createdAt: Date;
};

export type BookingDetail = typeof bookings.$inferSelect & {
  customer: typeof customers.$inferSelect;
  tour: typeof tours.$inferSelect;
  departure: typeof departures.$inferSelect | null;
  gearRentals: Array<typeof gearRentals.$inferSelect & {
    gearUnit: typeof gearUnits.$inferSelect & {
      gearItem: typeof gearItems.$inferSelect;
    };
  }>;
  paymentTransactions: Array<typeof paymentTransactions.$inferSelect>;
};

export type BookingFilters = {
  status?: string;
  paymentStatus?: string;
  search?: string;
  page?: number;
  pageSize?: number;
};

export async function getBookings(filters: BookingFilters = {}) {
  const { status, paymentStatus, search, page = 1, pageSize = 25 } = filters;
  const offset = (page - 1) * pageSize;

  return cachedQuery(`bookings:list:${JSON.stringify({ status, paymentStatus, search, page, pageSize })}`, async () => {
    const [rows] = await db.execute(sql`
      SELECT
        b.id,
        b.booking_reference   AS bookingReference,
        CONCAT(c.first_name, ' ', c.last_name) AS customerName,
        c.email               AS customerEmail,
        t.title               AS tourTitle,
        d.start_date          AS departureDate,
        b.total_eur           AS totalEur,
        b.payment_status      AS paymentStatus,
        b.status,
        b.booking_source      AS bookingSource,
        b.created_at          AS createdAt
      FROM bookings b
      JOIN customers c ON c.id = b.customer_id
      JOIN tours t ON t.id = b.tour_id
      LEFT JOIN departures d ON d.id = b.departure_id
      WHERE 1=1
        ${status ? sql`AND b.status = ${status}` : sql``}
        ${paymentStatus ? sql`AND b.payment_status = ${paymentStatus}` : sql``}
        ${search ? sql`AND (b.booking_reference LIKE ${`%${search}%`} OR c.email LIKE ${`%${search}%`} OR CONCAT(c.first_name, ' ', c.last_name) LIKE ${`%${search}%`})` : sql``}
      ORDER BY b.created_at DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `);

    const [countRows] = await db.execute(sql`
      SELECT COUNT(*) AS total
      FROM bookings b
      JOIN customers c ON c.id = b.customer_id
      WHERE 1=1
        ${status ? sql`AND b.status = ${status}` : sql``}
        ${paymentStatus ? sql`AND b.payment_status = ${paymentStatus}` : sql``}
        ${search ? sql`AND (b.booking_reference LIKE ${`%${search}%`} OR c.email LIKE ${`%${search}%`})` : sql``}
    `);

    const items = rows as unknown as BookingListItem[];
    const total = Number((countRows as unknown as Array<{ total: number }>)[0]?.total ?? 0);

    return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }, { items: [] as BookingListItem[], total: 0, page, pageSize, totalPages: 0 });
}

export async function getBookingById(id: number): Promise<BookingDetail | null> {
  return cachedQuery<BookingDetail | null>(`bookings:id:${id}`, async () => {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
  if (!booking) return null;

  const [customer] = await db.select().from(customers).where(eq(customers.id, booking.customerId)).limit(1);
  const [tour] = await db.select().from(tours).where(eq(tours.id, booking.tourId)).limit(1);
  const departure = booking.departureId
    ? ((await db.select().from(departures).where(eq(departures.id, booking.departureId)).limit(1))[0] ?? null)
    : null;

  const rentals = await db.select().from(gearRentals).where(eq(gearRentals.bookingId, id));
  const gearRentalsWithUnits = await Promise.all(
    rentals.map(async (rental) => {
      const [unit] = await db.select().from(gearUnits).where(eq(gearUnits.id, rental.gearUnitId)).limit(1);
      const [item] = await db.select().from(gearItems).where(eq(gearItems.id, unit.gearItemId)).limit(1);
      return { ...rental, gearUnit: { ...unit, gearItem: item } };
    })
  );

  const txList = await db.select().from(paymentTransactions).where(eq(paymentTransactions.bookingId, id));

  // mysql2 prepared statements may return JSON columns as raw strings — parse them.
  const parseJson = <T>(val: unknown): T | null => {
    if (val == null) return null;
    if (typeof val === 'string') { try { return JSON.parse(val) as T; } catch { return null; } }
    return val as T;
  };

  return {
    ...booking,
    travelersData: parseJson(booking.travelersData),
    paymentData: parseJson(booking.paymentData),
    customer,
    tour,
    departure,
    gearRentals: gearRentalsWithUnits,
    paymentTransactions: txList,
  } as unknown as BookingDetail;
  }, null);
}

export async function getNewBookingCount(): Promise<number> {
  return cachedQuery('bookings:newCount', async () => {
    const [row] = await db
      .select({ count: sql<number>`count(*)` })
      .from(bookings)
      .where(eq(bookings.status, 'NEW'));
    return Number(row?.count ?? 0);
  }, 0);
}

// ─── Admin list (client-side search/sort/filter) ─────────────────────────────

export type BookingRowRaw = {
  id: number;
  bookingReference: string;
  customerId: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  tourId: number;
  tourTitle: string;
  departureId: number | null;
  departureStart: unknown;
  departureEnd: unknown;
  customStart: unknown;
  numAdults: number | null;
  numChildren: number | null;
  totalEur: string;
  paidAmountEur: string | null;
  depositAmountEur: string | null;
  paymentStatus: string | null;
  status: string | null;
  bookingSource: string | null;
  createdAt: unknown;
};

/** Every booking with customer, tour and departure, for the admin list. */
export async function getBookingRows(): Promise<BookingRowRaw[]> {
  return cachedQuery('bookings:rows', async () => {
    const [rows] = await db.execute(sql`
      SELECT
        b.id, b.booking_reference AS bookingReference, b.customer_id AS customerId,
        c.first_name AS firstName, c.last_name AS lastName, c.email, c.phone,
        b.tour_id AS tourId, t.title AS tourTitle,
        b.departure_id AS departureId, d.start_date AS departureStart, d.end_date AS departureEnd,
        b.custom_start_date AS customStart,
        b.num_adults AS numAdults, b.num_children AS numChildren,
        b.total_eur AS totalEur, b.paid_amount_eur AS paidAmountEur, b.deposit_amount_eur AS depositAmountEur,
        b.payment_status AS paymentStatus, b.status, b.booking_source AS bookingSource,
        b.created_at AS createdAt
      FROM bookings b
      JOIN customers c ON c.id = b.customer_id
      LEFT JOIN tours t ON t.id = b.tour_id
      LEFT JOIN departures d ON d.id = b.departure_id
      ORDER BY b.created_at DESC
    `);
    return rows as unknown as BookingRowRaw[];
  }, []);
}

export type TimelineEntry = {
  id: number;
  action: string;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  adminName: string | null;
  createdAt: unknown;
};

/** Activity log for one booking (status changes, emails, payments, edits), newest first. */
export async function getBookingTimeline(bookingId: number): Promise<TimelineEntry[]> {
  return cachedQuery(`bookings:timeline:${bookingId}`, async () => {
    const [rows] = await db.execute(sql`
      SELECT a.id, a.action, a.changes, u.name AS adminName, a.created_at AS createdAt
      FROM activity_log a
      LEFT JOIN admin_users u ON u.id = a.admin_user_id
      WHERE a.entity_type = 'booking' AND a.entity_id = ${bookingId}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 200
    `);
    return (rows as unknown as Array<TimelineEntry & { changes: unknown }>).map((r) => ({
      ...r,
      changes: typeof r.changes === 'string' ? safeParse(r.changes) : (r.changes as TimelineEntry['changes']),
    }));
  }, []);
}

function safeParse(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export type DepartureOption = {
  id: number;
  tourId: number;
  tourTitle: string;
  startDate: unknown;
  endDate: unknown;
  capacity: number;
  bookedCount: number;
  pricePerPersonEur: string | null;
  tourPriceEur: string | null;
  status: string;
};

/** Departures from 60 days ago onwards, for linking and creating bookings. */
export async function getDepartureOptions(): Promise<DepartureOption[]> {
  return cachedQuery('bookings:departureOptions', async () => {
    const [rows] = await db.execute(sql`
      SELECT d.id, d.tour_id AS tourId, t.title AS tourTitle, d.start_date AS startDate, d.end_date AS endDate,
             d.capacity, COALESCE(d.booked_count, 0) AS bookedCount, d.price_per_person_eur AS pricePerPersonEur,
             t.price_per_person_eur AS tourPriceEur, d.status
      FROM departures d
      JOIN tours t ON t.id = d.tour_id
      WHERE d.start_date >= DATE_SUB(CURDATE(), INTERVAL 60 DAY)
      ORDER BY d.start_date ASC
    `);
    return rows as unknown as DepartureOption[];
  }, []);
}
