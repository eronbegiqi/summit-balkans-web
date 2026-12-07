import { db } from '@/lib/db/client';
import { cachedQuery } from '@/lib/db/cache';
import { inquiries, adminUsers } from '@/lib/db/schema';
import { eq, sql } from 'drizzle-orm';

export type InquiryDetail = typeof inquiries.$inferSelect & {
  assignedTo: typeof adminUsers.$inferSelect | null;
};

export type InquiryLookupResult = {
  inquiry: InquiryDetail | null;
  notFound: boolean;
  error: string | null;
};

export type InquiryRowRaw = {
  id: number;
  type: string;
  status: string | null;
  name: string;
  email: string;
  phone: string | null;
  subject: string | null;
  message: string | null;
  groupSize: number | null;
  preferredDatesStart: unknown;
  repliedAt: unknown;
  createdAt: unknown;
};

/** Every inquiry for the admin list (no IP address or user agent). */
export async function getInquiryRows(): Promise<InquiryRowRaw[]> {
  return cachedQuery('inquiries:rows', async () => {
    const [rows] = await db.execute(sql`
      SELECT id, type, status, name, email, phone, subject, LEFT(message, 400) AS message,
             group_size AS groupSize, preferred_dates_start AS preferredDatesStart,
             replied_at AS repliedAt, created_at AS createdAt
      FROM inquiries
      ORDER BY created_at DESC
    `);
    return rows as unknown as InquiryRowRaw[];
  }, []);
}

export async function getInquiryById(id: number): Promise<InquiryLookupResult> {
  return cachedQuery<InquiryLookupResult>(`inquiries:id:${id}`, async () => {
    const [inquiry] = await db.select().from(inquiries).where(eq(inquiries.id, id)).limit(1);
    if (!inquiry) {
      return { inquiry: null, notFound: true, error: null };
    }

    const assignedTo = inquiry.assignedToId
      ? ((await db.select().from(adminUsers).where(eq(adminUsers.id, inquiry.assignedToId)).limit(1))[0] ?? null)
      : null;

    return { inquiry: { ...inquiry, assignedTo }, notFound: false, error: null };
  }, { inquiry: null, notFound: true, error: 'Unable to load inquiry right now.' });
}

export async function getInquiryCountsByType() {
  return cachedQuery('inquiries:countsByType', async () => {
    const [rows] = await db.execute(sql`
      SELECT type, status, COUNT(*) AS count
      FROM inquiries
      GROUP BY type, status
    `);
    return rows as unknown as Array<{ type: string; status: string; count: number }>;
  }, []);
}
