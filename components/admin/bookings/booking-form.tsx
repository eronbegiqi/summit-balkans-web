'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Banner, Button, Checkbox, Input, InputArea, LayerCard, Select } from '@cloudflare/kumo';
import { createBooking, sendBookingEmail } from '@/lib/actions/bookings';
import { formatDateRange } from '@/components/admin/list/format';
import { sourceOptions } from '@/components/admin/booking/booking-meta';

export type TourChoice = { id: number; title: string; price: number };
export type DepartureChoice = { id: number; tourId: number; start: string; end: string; spotsLeft: number; price: number | null };
export type BookingPrefill = {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  adults?: number;
  notes?: string;
  date?: string;
};

const NO_DEPARTURE = 'custom';

export function BookingForm({
  tours,
  departures,
  prefill = {},
  today,
}: {
  tours: TourChoice[];
  departures: DepartureChoice[];
  prefill?: BookingPrefill;
  today: string;
}) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [error, setError] = useState('');

  const [firstName, setFirstName] = useState(prefill.firstName ?? '');
  const [lastName, setLastName] = useState(prefill.lastName ?? '');
  const [email, setEmail] = useState(prefill.email ?? '');
  const [phone, setPhone] = useState(prefill.phone ?? '');
  const [tourId, setTourId] = useState('');
  const [departure, setDeparture] = useState(NO_DEPARTURE);
  const [customDate, setCustomDate] = useState(prefill.date ?? '');
  const [adults, setAdults] = useState(String(prefill.adults ?? 2));
  const [children, setChildren] = useState('0');
  const [total, setTotal] = useState('');
  const [totalTouched, setTotalTouched] = useState(false);
  const [paymentType, setPaymentType] = useState<'DEPOSIT' | 'FULL'>('DEPOSIT');
  const [source, setSource] = useState('DIRECT');
  const [confirmNow, setConfirmNow] = useState(true);
  const [emailNow, setEmailNow] = useState(false);
  const [notes, setNotes] = useState(prefill.notes ?? '');

  const tour = tours.find((t) => String(t.id) === tourId);
  const tourDepartures = useMemo(
    () => departures.filter((d) => String(d.tourId) === tourId && d.start >= today),
    [departures, tourId, today]
  );
  const dep = tourDepartures.find((d) => String(d.id) === departure);
  const people = (parseInt(adults) || 0) + (parseInt(children) || 0);
  const unitPrice = dep?.price ?? tour?.price ?? 0;
  const suggested = unitPrice * people;
  const totalValue = totalTouched ? total : suggested ? String(suggested) : '';

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!tourId) return setError('Choose a tour');
    if (dep && people > dep.spotsLeft) return setError(`Only ${dep.spotsLeft} seats left on that departure`);
    startSave(async () => {
      const res = await createBooking({
        email,
        firstName,
        lastName,
        phone,
        tourId: Number(tourId),
        departureId: dep ? dep.id : null,
        customStartDate: dep ? null : customDate || null,
        numAdults: parseInt(adults) || 0,
        numChildren: parseInt(children) || 0,
        totalEur: parseFloat(totalValue) || 0,
        paymentType,
        bookingSource: source as 'DIRECT',
        status: confirmNow ? 'CONFIRMED' : 'NEW',
        notes,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (emailNow) {
        const sent = await sendBookingEmail(res.data.id, 'confirmation');
        if (sent.ok) toast.success(`Booking created and confirmation sent to ${sent.data.to}`);
        else toast.warning(`Booking created, but the email failed: ${sent.error}`);
      } else {
        toast.success('Booking created');
      }
      router.push(`/admin/bookings/${res.data.id}`);
    });
  }

  const tourItems = tours.map((t) => ({ value: String(t.id), label: t.title }));
  const depItems = [
    { value: NO_DEPARTURE, label: 'Private / custom date' },
    ...tourDepartures.map((d) => ({
      value: String(d.id),
      label: `${formatDateRange(d.start, d.end)} · ${d.spotsLeft} left`,
    })),
  ];

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <LayerCard className="space-y-4 p-5">
          <h2 className="font-semibold text-kumo-strong">Customer</h2>
          <p className="-mt-3 text-sm text-kumo-subtle">If this email already exists, the booking is added to that customer.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="First name" required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <Input label="Last name" required value={lastName} onChange={(e) => setLastName(e.target.value)} />
            <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </LayerCard>

        <LayerCard className="space-y-4 p-5">
          <h2 className="font-semibold text-kumo-strong">Trip</h2>
          <Select
            label="Tour"
            placeholder="Choose a tour"
            value={tourId || null}
            onValueChange={(v) => {
              setTourId(String(v ?? ''));
              setDeparture(NO_DEPARTURE);
            }}
            items={tourItems}
            className="w-full"
          >
            {tourItems.map((t) => (
              <Select.Option key={t.value} value={t.value}>
                {t.label}
              </Select.Option>
            ))}
          </Select>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Departure"
              value={departure}
              onValueChange={(v) => setDeparture(String(v ?? NO_DEPARTURE))}
              items={depItems}
              disabled={!tourId}
              description={tourId && tourDepartures.length === 0 ? 'No upcoming departures for this tour' : undefined}
              className="w-full"
            >
              {depItems.map((d) => (
                <Select.Option key={d.value} value={d.value}>
                  {d.label}
                </Select.Option>
              ))}
            </Select>
            {departure === NO_DEPARTURE && (
              <Input label="Start date" type="date" min={today} value={customDate} onChange={(e) => setCustomDate(e.target.value)} description="Leave empty if not decided yet" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Adults" type="number" min="1" max="50" required value={adults} onChange={(e) => setAdults(e.target.value)} />
            <Input label="Children" type="number" min="0" max="50" value={children} onChange={(e) => setChildren(e.target.value)} />
          </div>
          <InputArea label="Internal notes" description="Only the team sees these." rows={3} value={notes} onValueChange={setNotes} />
        </LayerCard>
      </div>

      <div className="space-y-6">
        <LayerCard className="space-y-4 p-5 lg:sticky lg:top-20">
          <h2 className="font-semibold text-kumo-strong">Price & status</h2>
          <Input
            label="Total (€)"
            type="number"
            min="0"
            step="0.01"
            required
            value={totalValue}
            onChange={(e) => {
              setTotalTouched(true);
              setTotal(e.target.value);
            }}
            description={suggested ? `Suggested: €${unitPrice.toLocaleString('en-GB')} × ${people} = €${suggested.toLocaleString('en-GB')}` : undefined}
          />
          <Select
            label="Payment plan"
            value={paymentType}
            onValueChange={(v) => setPaymentType(v as 'DEPOSIT' | 'FULL')}
            items={[
              { value: 'DEPOSIT', label: '20% deposit, balance later' },
              { value: 'FULL', label: 'Pay in full' },
            ]}
            className="w-full"
          >
            <Select.Option value="DEPOSIT">20% deposit, balance later</Select.Option>
            <Select.Option value="FULL">Pay in full</Select.Option>
          </Select>
          <Select label="Source" value={source} onValueChange={(v) => setSource(String(v))} items={sourceOptions} className="w-full">
            {sourceOptions.map((s) => (
              <Select.Option key={s.value} value={s.value}>
                {s.label}
              </Select.Option>
            ))}
          </Select>
          <div className="space-y-2 pt-1">
            <Checkbox label="Mark as confirmed" checked={confirmNow} onCheckedChange={(c) => setConfirmNow(Boolean(c))} />
            <Checkbox label="Email the confirmation to the customer" checked={emailNow} onCheckedChange={(c) => setEmailNow(Boolean(c))} />
          </div>
          {error && <Banner variant="error" description={error} />}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => router.back()} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving} className="flex-1">
              Create booking
            </Button>
          </div>
        </LayerCard>
      </div>
    </form>
  );
}
