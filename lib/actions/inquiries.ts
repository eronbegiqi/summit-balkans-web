'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/client';
import { inquiries, activityLog } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { getSession } from '@/lib/auth/session';
import { Resend } from 'resend';
import { z } from 'zod';
import { CONTACT } from '@/lib/constants';

const getResend = () => new Resend(process.env.RESEND_API_KEY ?? '');

type InquiryStatus = typeof inquiries.$inferSelect['status'];

async function getAdminSession() {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  return session;
}

export async function updateInquiryStatus(inquiryId: number, newStatus: InquiryStatus) {
  const session = await getAdminSession();

  await db.update(inquiries)
    .set({ status: newStatus })
    .where(eq(inquiries.id, inquiryId));

  await db.insert(activityLog).values({
    adminUserId: session.adminUserId,
    entityType: 'inquiry',
    entityId: inquiryId,
    action: 'status_change',
    changes: { status: { from: null, to: newStatus } },
  });

  revalidatePath(`/admin/inquiries/${inquiryId}`);
  revalidatePath('/admin/inquiries');
}

export async function replyToInquiry(inquiryId: number, replyBody: string) {
  const session = await getAdminSession();

  const [inquiry] = await db.select().from(inquiries).where(eq(inquiries.id, inquiryId)).limit(1);
  if (!inquiry) throw new Error('Inquiry not found');

  await getResend().emails.send({
    from: process.env.RESEND_FROM ?? `Summit Balkans <${process.env.RESEND_FROM_EMAIL ?? CONTACT.email}>`,
    to: [inquiry.email],
    replyTo: CONTACT.email,
    subject: `Re: Your enquiry — Summit Balkans`,
    text: replyBody,
  });

  await db.update(inquiries).set({
    status: 'REPLIED',
    repliedAt: new Date(),
    replyNotes: replyBody,
  }).where(eq(inquiries.id, inquiryId));

  await db.insert(activityLog).values({
    adminUserId: session.adminUserId,
    entityType: 'inquiry',
    entityId: inquiryId,
    action: 'replied',
    changes: {},
  });

  revalidatePath(`/admin/inquiries/${inquiryId}`);
  revalidatePath('/admin/inquiries');
}

export async function saveInquiryNotes(inquiryId: number, notes: string) {
  await getAdminSession();
  await db.update(inquiries).set({ replyNotes: notes }).where(eq(inquiries.id, inquiryId));
  revalidatePath(`/admin/inquiries/${inquiryId}`);
}

export async function deleteInquiry(inquiryId: number) {
  await getAdminSession();

  const [existing] = await db.select().from(inquiries).where(eq(inquiries.id, inquiryId)).limit(1);
  if (!existing) throw new Error('Inquiry not found');

  await db.delete(inquiries).where(eq(inquiries.id, inquiryId));

  revalidatePath('/admin/inquiries');
  revalidatePath(`/admin/inquiries/${inquiryId}`);
}

const inquiryInput = z.object({
  type: z.enum(['CONTACT', 'PRIVATE_TRIP', 'TRIP_ALERT', 'GEAR_RENTAL', 'PRESS']),
  name: z.string().trim().min(1, 'Name is required').max(255),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  phone: z.string().trim().max(50).optional().transform((v) => v || null),
  subject: z.string().trim().max(255).optional().transform((v) => v || null),
  message: z.string().trim().max(10000).optional().transform((v) => v || null),
  groupSize: z.number().int().min(1).max(500).nullable().optional(),
  preferredDatesStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export type InquiryInput = z.input<typeof inquiryInput>;
type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Log an inquiry that came in by phone, WhatsApp or in person. */
export async function createInquiry(input: InquiryInput): Promise<ActionResult<{ id: number }>> {
  const session = await getAdminSession();
  const parsed = inquiryInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form' };
  const { preferredDatesStart, ...data } = parsed.data;

  const [result] = await db.insert(inquiries).values({
    ...data,
    groupSize: data.groupSize ?? null,
    preferredDatesStart: preferredDatesStart ? new Date(`${preferredDatesStart}T00:00:00`) : null,
    sourcePage: 'admin',
    status: 'NEW',
  });
  const id = Number((result as unknown as { insertId: number }).insertId);
  await db.insert(activityLog).values({ adminUserId: session.adminUserId, entityType: 'inquiry', entityId: id, action: 'created', changes: {} });

  revalidatePath('/admin/inquiries');
  return { ok: true, data: { id } };
}

export async function updateInquiry(inquiryId: number, input: InquiryInput): Promise<ActionResult> {
  const session = await getAdminSession();
  const parsed = inquiryInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form' };
  const { preferredDatesStart, ...data } = parsed.data;

  await db
    .update(inquiries)
    .set({
      ...data,
      groupSize: data.groupSize ?? null,
      preferredDatesStart: preferredDatesStart ? new Date(`${preferredDatesStart}T00:00:00`) : null,
    })
    .where(eq(inquiries.id, inquiryId));
  await db.insert(activityLog).values({ adminUserId: session.adminUserId, entityType: 'inquiry', entityId: inquiryId, action: 'updated', changes: {} });

  revalidatePath('/admin/inquiries');
  revalidatePath(`/admin/inquiries/${inquiryId}`);
  return { ok: true, data: undefined };
}
