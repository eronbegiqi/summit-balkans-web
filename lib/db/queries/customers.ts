import { db } from '@/lib/db/client';
import { cachedQuery } from '@/lib/db/cache';
import { customers } from '@/lib/db/schema';
import { eq, sql } from 'drizzle-orm';

export type CustomerRowRaw = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  country: string | null;
  marketingConsent: number | boolean | null;
  fitnessLevel: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  dietaryRequirements: string | null;
  medicalNotes: string | null;
  notes: string | null;
  bookingCount: number;
  spentEur: string | null;
  lastBookingAt: unknown;
  createdAt: unknown;
};

/**
 * Every customer with booking count and amount paid worked out from their
 * bookings (the stored total_bookings / total_spent_eur columns are never updated).
 */
export async function getCustomerRows(): Promise<CustomerRowRaw[]> {
  return cachedQuery('customers:rows', async () => {
    const [rows] = await db.execute(sql`
      SELECT c.id, c.first_name AS firstName, c.last_name AS lastName, c.email, c.phone, c.country,
             c.marketing_consent AS marketingConsent, c.created_at AS createdAt,
             c.fitness_level AS fitnessLevel, c.emergency_contact_name AS emergencyContactName,
             c.emergency_contact_phone AS emergencyContactPhone, c.dietary_requirements AS dietaryRequirements,
             c.medical_notes AS medicalNotes, c.notes,
             COUNT(b.id) AS bookingCount,
             COALESCE(SUM(CASE WHEN b.status NOT IN ('CANCELLED', 'REFUNDED') THEN b.paid_amount_eur END), 0) AS spentEur,
             MAX(b.created_at) AS lastBookingAt
      FROM customers c
      LEFT JOIN bookings b ON b.customer_id = c.id
      GROUP BY c.id
      ORDER BY c.created_at DESC
    `);
    return rows as unknown as CustomerRowRaw[];
  }, []);
}

export type CustomerDetail = typeof customers.$inferSelect & {
  bookings: Array<{
    id: number;
    bookingReference: string;
    tourTitle: string;
    status: string;
    paymentStatus: string;
    totalEur: string;
    paidAmountEur: string;
    createdAt: Date;
  }>;
};

export async function getCustomerById(id: number): Promise<CustomerDetail | null> {
  return cachedQuery<CustomerDetail | null>(`customers:id:${id}`, async () => {
    const [customer] = await db.select().from(customers).where(eq(customers.id, id));
    if (!customer) return null;

    // db.execute returns [rows, fields]; take the rows.
    const [rows] = await db.execute(sql`
      SELECT b.id, b.booking_reference AS bookingReference, t.title AS tourTitle,
             b.status, b.payment_status AS paymentStatus, b.total_eur AS totalEur,
             b.paid_amount_eur AS paidAmountEur, b.created_at AS createdAt
      FROM bookings b
      LEFT JOIN tours t ON t.id = b.tour_id
      WHERE b.customer_id = ${id}
      ORDER BY b.created_at DESC
    `);

    const bookingList = (rows as unknown as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.id),
      bookingReference: String(r.bookingReference ?? ''),
      tourTitle: String(r.tourTitle ?? ''),
      status: String(r.status ?? ''),
      paymentStatus: String(r.paymentStatus ?? ''),
      totalEur: String(r.totalEur ?? '0'),
      paidAmountEur: String(r.paidAmountEur ?? '0'),
      createdAt: new Date(r.createdAt as string),
    }));

    return { ...customer, bookings: bookingList };
  }, null);
}
