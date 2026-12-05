import { getCustomerRows } from '@/lib/db/queries/customers';
import { toDateInputValue } from '@/lib/db/utils';
import { CustomersList, type CustomerRow } from '@/components/admin/customers/customers-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function CustomersPage() {
  const raw = await getCustomerRows();

  const rows: CustomerRow[] = raw.map((c) => ({
    id: Number(c.id),
    name: `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.email,
    firstName: c.firstName ?? '',
    lastName: c.lastName ?? '',
    email: c.email,
    phone: c.phone ?? '',
    country: c.country ?? '',
    fitnessLevel: c.fitnessLevel ?? '',
    marketingConsent: Boolean(Number(c.marketingConsent)),
    emergencyContactName: c.emergencyContactName ?? '',
    emergencyContactPhone: c.emergencyContactPhone ?? '',
    dietaryRequirements: c.dietaryRequirements ?? '',
    medicalNotes: c.medicalNotes ?? '',
    notes: c.notes ?? '',
    bookingCount: Number(c.bookingCount ?? 0),
    spent: parseFloat(String(c.spentEur ?? 0)) || 0,
    lastBooking: toDateInputValue(c.lastBookingAt),
    createdAt: toDateInputValue(c.createdAt),
  }));

  return (
    <div className="space-y-6">
      <CustomersList rows={rows} today={toDateInputValue(new Date())} />
    </div>
  );
}
