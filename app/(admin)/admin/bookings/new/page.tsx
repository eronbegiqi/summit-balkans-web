import { getTours } from '@/lib/db/queries/tours';
import { getDepartureOptions } from '@/lib/db/queries/bookings';
import { getInquiryById } from '@/lib/db/queries/inquiries';
import { getCustomerById } from '@/lib/db/queries/customers';
import { toDateInputValue } from '@/lib/db/utils';
import { BookingForm, type BookingPrefill } from '@/components/admin/bookings/booking-form';

export const dynamic = 'force-dynamic';

const num = (v: unknown) => {
  const n = parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ fromInquiry?: string; customer?: string }> }) {
  const { fromInquiry, customer: customerParam } = await searchParams;
  const [tours, departures, inquiryResult, customer] = await Promise.all([
    getTours(),
    getDepartureOptions(),
    fromInquiry && /^\d+$/.test(fromInquiry) ? getInquiryById(Number(fromInquiry)) : Promise.resolve(null),
    customerParam && /^\d+$/.test(customerParam) ? getCustomerById(Number(customerParam)) : Promise.resolve(null),
  ]);
  const today = toDateInputValue(new Date());

  let prefill: BookingPrefill = {};
  const inquiry = inquiryResult?.inquiry;
  if (customer) {
    prefill = { firstName: customer.firstName, lastName: customer.lastName, email: customer.email, phone: customer.phone ?? '' };
  } else if (inquiry) {
    const [firstName, ...rest] = inquiry.name.trim().split(/\s+/);
    prefill = {
      firstName,
      lastName: rest.join(' '),
      email: inquiry.email,
      phone: inquiry.phone ?? '',
      adults: inquiry.groupSize ?? 2,
      date: toDateInputValue(inquiry.preferredDatesStart),
      notes: `From inquiry #${inquiry.id}${inquiry.subject ? ` — ${inquiry.subject}` : ''}`,
    };
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">New booking</h1>
        <p className="mt-1 text-kumo-subtle">
          {customer ? `For ${customer.firstName} ${customer.lastName}.` : inquiry ? `Filled in from ${inquiry.name}'s inquiry. Pick the tour and check the price.` : 'Add a booking taken by phone, email or a partner.'}
        </p>
      </div>
      <BookingForm
        today={today}
        prefill={prefill}
        tours={tours.map((t) => ({ id: t.id, title: t.title, price: num(t.pricePerPersonEur) ?? 0 }))}
        departures={departures.map((d) => {
          const start = toDateInputValue(d.startDate);
          return {
            id: Number(d.id),
            tourId: Number(d.tourId),
            start,
            end: toDateInputValue(d.endDate) || start,
            spotsLeft: Math.max(0, Number(d.capacity) - Number(d.bookedCount)),
            price: num(d.pricePerPersonEur),
          };
        })}
      />
    </div>
  );
}
