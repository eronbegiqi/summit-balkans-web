'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { and, count, eq, ne } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { activityLog, bookings, customers } from '@/lib/db/schema';
import { getSession } from '@/lib/auth/session';

type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

async function requireAdmin() {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  return session;
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const customerInput = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  phone: text(50),
  country: text(100),
  fitnessLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT']).nullable().optional(),
  marketingConsent: z.boolean(),
  emergencyContactName: text(255),
  emergencyContactPhone: text(50),
  dietaryRequirements: text(2000),
  medicalNotes: text(2000),
  notes: text(5000),
});

export type CustomerInput = z.input<typeof customerInput>;

function refresh(id?: number) {
  revalidatePath('/admin/customers');
  if (id) revalidatePath(`/admin/customers/${id}`);
  revalidatePath('/admin/bookings');
}

async function log(adminUserId: number, entityId: number, action: string, changes: Record<string, { from: unknown; to: unknown }> = {}) {
  await db.insert(activityLog).values({ adminUserId, entityType: 'customer', entityId, action, changes });
}

export async function createCustomer(input: CustomerInput): Promise<ActionResult<{ id: number }>> {
  const session = await requireAdmin();
  const parsed = customerInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form' };
  const data = parsed.data;

  const [existing] = await db.select({ id: customers.id }).from(customers).where(eq(customers.email, data.email)).limit(1);
  if (existing) return { ok: false, error: 'A customer with this email already exists' };

  const [result] = await db.insert(customers).values({ ...data, fitnessLevel: data.fitnessLevel ?? null });
  const id = Number((result as unknown as { insertId: number }).insertId);
  await log(session.adminUserId, id, 'created');
  refresh();
  return { ok: true, data: { id } };
}

export async function updateCustomer(id: number, input: CustomerInput): Promise<ActionResult> {
  const session = await requireAdmin();
  const parsed = customerInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form' };
  const data = parsed.data;

  const [clash] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.email, data.email), ne(customers.id, id)))
    .limit(1);
  if (clash) return { ok: false, error: 'Another customer already uses this email' };

  const [before] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!before) return { ok: false, error: 'Customer not found' };

  await db.update(customers).set({ ...data, fitnessLevel: data.fitnessLevel ?? null }).where(eq(customers.id, id));

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(data) as (keyof typeof data)[]) {
    const from = before[key as keyof typeof before] ?? null;
    const to = data[key] ?? null;
    if (String(from) !== String(to)) changes[key] = { from, to };
  }
  if (Object.keys(changes).length) await log(session.adminUserId, id, 'updated', changes);

  refresh(id);
  return { ok: true, data: undefined };
}

/** Customers with bookings can't be deleted: the bookings would lose their contact. */
export async function deleteCustomer(id: number): Promise<ActionResult> {
  const session = await requireAdmin();
  const [{ n }] = await db.select({ n: count() }).from(bookings).where(eq(bookings.customerId, id));
  if (n > 0) return { ok: false, error: `This customer has ${n} booking${n === 1 ? '' : 's'}. Delete those first.` };

  const [before] = await db.select({ email: customers.email }).from(customers).where(eq(customers.id, id)).limit(1);
  if (!before) return { ok: false, error: 'Customer not found' };

  await db.delete(customers).where(eq(customers.id, id));
  await log(session.adminUserId, id, 'deleted', { email: { from: before.email, to: null } });
  refresh();
  return { ok: true, data: undefined };
}
