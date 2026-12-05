import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getBookingRows } from '@/lib/db/queries/bookings';
import { toDateInputValue } from '@/lib/db/utils';
import { BookingsList, type BookingRow } from '@/components/admin/bookings/bookings-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
};

export default async function BookingsPage() {
  const raw = await getBookingRows();
  const today = toDateInputValue(new Date());

  const rows: BookingRow[] = raw.map((b) => {
    const start = toDateInputValue(b.departureStart ?? b.customStart);
    const total = num(b.totalEur);
    const paid = num(b.paidAmountEur);
    return {
      id: Number(b.id),
      ref: b.bookingReference,
      customerId: Number(b.customerId),
      name: `${b.firstName ?? ''} ${b.lastName ?? ''}`.trim() || b.email,
      email: b.email,
      phone: b.phone,
      tourId: Number(b.tourId),
      tourTitle: b.tourTitle ?? `Tour #${b.tourId}`,
      departureId: b.departureId ? Number(b.departureId) : null,
      start,
      end: toDateInputValue(b.departureEnd) || start,
      adults: Number(b.numAdults ?? 1),
      children: Number(b.numChildren ?? 0),
      total,
      paid,
      balance: Math.max(0, Math.round((total - paid) * 100) / 100),
      paymentStatus: b.paymentStatus ?? 'PENDING',
      status: b.status ?? 'NEW',
      source: b.bookingSource ?? 'DIRECT',
      createdAt: toDateInputValue(b.createdAt),
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Bookings</h1>
          <p className="mt-1 text-kumo-subtle">Confirm, chase payments and email customers from one place.</p>
        </div>
        <LinkButton href="/admin/bookings/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New booking
        </LinkButton>
      </div>

      <BookingsList rows={rows} today={today} />
    </div>
  );
}
