import { notFound } from 'next/navigation';
import NextLink from 'next/link';
import { Badge } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  CalendarDotsIcon,
  ClockCounterClockwiseIcon,
  EnvelopeSimpleIcon,
  PhoneIcon,
  UserIcon,
  WhatsappLogoIcon,
} from '@phosphor-icons/react/ssr';
import { getBookingById, getBookingTimeline, getDepartureOptions, type TimelineEntry } from '@/lib/db/queries/bookings';
import { parseJsonField, toDateInputValue } from '@/lib/db/utils';
import { BookingActions } from '@/components/admin/booking/booking-actions';
import { DeparturePicker, type DepartureChoice } from '@/components/admin/booking/departure-picker';
import { NotesEditor } from '@/components/admin/booking/notes-editor';
import { BOOKING_SOURCE, BOOKING_STATUS, PAYMENT_STATUS, dotVariant } from '@/components/admin/booking/booking-meta';
import { formatDate, formatDateRange, formatEur } from '@/components/admin/list/format';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Props = { params: Promise<{ id: string }> };

const card = 'rounded-xl border border-kumo-line bg-kumo-base p-5';
const label = 'text-xs font-medium uppercase tracking-wide text-kumo-subtle';

export default async function BookingDetailPage({ params }: Props) {
  const { id } = await params;
  const bookingId = parseInt(id);
  if (!Number.isFinite(bookingId)) notFound();

  const [booking, timeline, departureOptions] = await Promise.all([
    getBookingById(bookingId),
    getBookingTimeline(bookingId),
    getDepartureOptions(),
  ]);
  if (!booking) notFound();

  const { customer, tour, departure, gearRentals, paymentTransactions } = booking;
  const total = parseFloat(booking.totalEur) || 0;
  const paid = parseFloat(booking.paidAmountEur ?? '0') || 0;
  const deposit = parseFloat(booking.depositAmountEur ?? '0') || 0;
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  const status = booking.status ?? 'NEW';
  const payment = PAYMENT_STATUS[booking.paymentStatus ?? 'PENDING'] ?? { label: booking.paymentStatus, variant: 'neutral' as const };
  const statusMeta = BOOKING_STATUS[status] ?? { label: status, variant: 'neutral' as const };
  const people = (booking.numAdults ?? 1) + (booking.numChildren ?? 0);

  const start = toDateInputValue(departure?.startDate ?? booking.customStartDate);
  const end = toDateInputValue(departure?.endDate ?? booking.customEndDate) || start;
  const today = toDateInputValue(new Date());
  const daysToStart = start ? Math.round((Date.parse(`${start}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;

  const choices: DepartureChoice[] = departureOptions.map((d) => {
    const s = toDateInputValue(d.startDate);
    return {
      id: Number(d.id),
      tourId: Number(d.tourId),
      tourTitle: d.tourTitle,
      start: s,
      end: toDateInputValue(d.endDate) || s,
      spotsLeft: Math.max(0, Number(d.capacity) - Number(d.bookedCount)),
    };
  });
  if (departure && !choices.some((c) => c.id === departure.id)) {
    choices.unshift({ id: departure.id, tourId: departure.tourId, tourTitle: tour?.title ?? '', start, end, spotsLeft: 0 });
  }

  const travelers = parseJsonField<Array<{ firstName: string; lastName: string; email?: string; phone?: string; dietary?: string; fitnessLevel?: string }>>(
    booking.travelersData,
    []
  );
  const phoneDigits = customer.phone?.replace(/[^\d]/g, '');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-kumo-strong">{booking.bookingReference}</h1>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            <Badge variant={dotVariant(payment.variant)} appearance="dot">
              {payment.label}
            </Badge>
          </div>
          <p className="mt-1 text-kumo-subtle">
            {customer.firstName} {customer.lastName} · {tour?.title ?? 'Tour'} · booked {formatDate(toDateInputValue(booking.createdAt))}
          </p>
        </div>
        <BookingActions
          booking={{
            id: booking.id,
            ref: booking.bookingReference,
            status,
            adults: booking.numAdults ?? 1,
            children: booking.numChildren ?? 0,
            total,
            deposit,
            balance,
            paymentType: booking.paymentType === 'FULL' ? 'FULL' : 'DEPOSIT',
            source: booking.bookingSource ?? 'DIRECT',
            daysToStart,
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Trip */}
          <section className={card}>
            <h2 className="mb-4 flex items-center gap-2 font-semibold text-kumo-strong">
              <CalendarDotsIcon className="size-4 text-kumo-brand" /> Trip
            </h2>
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div className="col-span-2">
                <dt className={label}>Tour</dt>
                <dd className="mt-1 font-medium text-kumo-strong">{tour?.title ?? '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className={label}>Dates</dt>
                <dd className="mt-1 text-kumo-default">
                  {start ? formatDateRange(start, end) : <span className="italic text-kumo-subtle">Not set</span>}
                  {daysToStart !== null && daysToStart >= 0 && <span className="ml-1 text-kumo-subtle">· in {daysToStart} days</span>}
                </dd>
              </div>
              <div>
                <dt className={label}>Travellers</dt>
                <dd className="mt-1 text-kumo-default">
                  {booking.numAdults} adult{booking.numAdults !== 1 ? 's' : ''}
                  {booking.numChildren ? `, ${booking.numChildren} child${booking.numChildren !== 1 ? 'ren' : ''}` : ''}
                </dd>
              </div>
              <div>
                <dt className={label}>Source</dt>
                <dd className="mt-1 text-kumo-default">{BOOKING_SOURCE[booking.bookingSource ?? 'DIRECT'] ?? booking.bookingSource}</dd>
              </div>
              <div className="col-span-2">
                <dt className={label}>Payment plan</dt>
                <dd className="mt-1 text-kumo-default">{booking.paymentType === 'FULL' ? 'Paid in full' : 'Deposit, then balance'}</dd>
              </div>
            </dl>
            <div className="mt-5 border-t border-kumo-line pt-4">
              <DeparturePicker bookingId={booking.id} tourId={booking.tourId} currentId={booking.departureId ?? null} people={people} options={choices} />
              {!booking.departureId && (
                <p className="mt-2 text-sm text-kumo-warning">Not linked to a departure, so its seats aren’t counted. Pick the date above.</p>
              )}
            </div>
          </section>

          {/* Travellers */}
          {travelers.length > 0 && (
            <section className={card}>
              <h2 className="mb-4 font-semibold text-kumo-strong">Travellers ({travelers.length})</h2>
              <ul className="divide-y divide-kumo-line">
                {travelers.map((t, i) => (
                  <li key={i} className="py-2.5 text-sm first:pt-0 last:pb-0">
                    <p className="font-medium text-kumo-strong">
                      {t.firstName} {t.lastName}
                    </p>
                    <p className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-kumo-subtle">
                      {t.email && <span>{t.email}</span>}
                      {t.phone && <span>{t.phone}</span>}
                      {t.dietary && <span>Dietary: {t.dietary}</span>}
                      {t.fitnessLevel && <span>Fitness: {t.fitnessLevel}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Gear */}
          {gearRentals.length > 0 && (
            <section className={card}>
              <h2 className="mb-4 font-semibold text-kumo-strong">Gear rentals</h2>
              <ul className="divide-y divide-kumo-line">
                {gearRentals.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2.5 text-sm first:pt-0 last:pb-0">
                    <div>
                      <p className="font-medium text-kumo-strong">{r.gearUnit.gearItem?.name}</p>
                      <p className="text-xs text-kumo-subtle">
                        Unit {r.gearUnit.unitCode} · {r.totalDays} days
                      </p>
                    </div>
                    <span className="font-medium tabular-nums">{formatEur(r.totalEur)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Timeline */}
          <section className={card}>
            <h2 className="mb-4 flex items-center gap-2 font-semibold text-kumo-strong">
              <ClockCounterClockwiseIcon className="size-4 text-kumo-brand" /> History
            </h2>
            {timeline.length === 0 ? (
              <p className="text-sm text-kumo-subtle">Nothing recorded yet. Status changes, emails and payments will show here.</p>
            ) : (
              <ol className="relative space-y-4 border-l border-kumo-line pl-5">
                {timeline.map((e) => {
                  const { text, tone } = describe(e);
                  return (
                    <li key={e.id} className="relative">
                      <span
                        className={`absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-kumo-base ${
                          tone === 'brand' ? 'bg-kumo-brand' : tone === 'danger' ? 'bg-kumo-danger' : tone === 'info' ? 'bg-kumo-info' : 'bg-kumo-inactive'
                        }`}
                      />
                      <p className="text-sm text-kumo-default">{text}</p>
                      <p className="text-xs text-kumo-subtle">
                        {formatTimestamp(e.createdAt)} · {e.adminName ?? 'Automatic'}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <section className={card}>
            <h2 className="mb-3 flex items-center gap-2 font-semibold text-kumo-strong">
              <UserIcon className="size-4 text-kumo-brand" /> Customer
            </h2>
            <NextLink href={`/admin/customers/${customer.id}`} className="font-medium text-kumo-strong hover:underline">
              {customer.firstName} {customer.lastName}
            </NextLink>
            <div className="mt-2 space-y-1.5 text-sm">
              <a href={`mailto:${customer.email}`} className="flex items-center gap-2 text-kumo-link hover:underline">
                <EnvelopeSimpleIcon className="size-4 shrink-0" /> <span className="truncate">{customer.email}</span>
              </a>
              {customer.phone && (
                <a href={`tel:${customer.phone}`} className="flex items-center gap-2 text-kumo-default hover:underline">
                  <PhoneIcon className="size-4 shrink-0 text-kumo-subtle" /> {customer.phone}
                </a>
              )}
              {phoneDigits && phoneDigits.length >= 8 && (
                <a href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-kumo-default hover:underline">
                  <WhatsappLogoIcon className="size-4 shrink-0 text-kumo-subtle" /> WhatsApp <ArrowSquareOutIcon className="size-3 text-kumo-subtle" />
                </a>
              )}
              {customer.country && <p className="text-kumo-subtle">{customer.country}</p>}
            </div>
            {customer.emergencyContactName && (
              <div className="mt-3 rounded-lg bg-kumo-recessed px-3 py-2 text-sm">
                <p className={label}>Emergency contact</p>
                <p className="mt-0.5 text-kumo-default">{customer.emergencyContactName}</p>
                {customer.emergencyContactPhone && <p className="text-kumo-subtle">{customer.emergencyContactPhone}</p>}
              </div>
            )}
          </section>

          <section className={card}>
            <h2 className="mb-3 font-semibold text-kumo-strong">Payment</h2>
            <dl className="space-y-2 text-sm">
              <Row term="Total" value={formatEur(total)} strong />
              {booking.paymentType !== 'FULL' && deposit > 0 && <Row term="Deposit" value={formatEur(deposit)} />}
              <Row term="Paid" value={formatEur(paid)} className="text-kumo-success" />
              <div className="border-t border-kumo-line pt-2">
                <Row term="Still owed" value={balance > 0 ? formatEur(balance) : 'Nothing'} className={balance > 0 ? 'font-semibold text-kumo-warning' : 'text-kumo-subtle'} />
              </div>
            </dl>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-kumo-tint">
              <div className="h-full rounded-full bg-kumo-brand" style={{ width: `${total ? Math.min(100, (paid / total) * 100) : 0}%` }} />
            </div>
            {paymentTransactions.length > 0 && (
              <ul className="mt-4 divide-y divide-kumo-line border-t border-kumo-line text-sm">
                {paymentTransactions.map((tx) => (
                  <li key={tx.id} className="flex items-center justify-between py-2">
                    <div className="min-w-0">
                      <p className="text-kumo-default">
                        {tx.transactionType === 'PAYMENT' ? 'Payment' : 'Refund'} · {methodLabel(tx.paymentMethod)}
                      </p>
                      <p className="truncate text-xs text-kumo-subtle">
                        {formatDate(toDateInputValue(tx.createdAt))}
                        {tx.externalReference ? ` · ${tx.externalReference}` : ''}
                        {tx.status !== 'SUCCESS' ? ` · ${tx.status.toLowerCase()}` : ''}
                      </p>
                    </div>
                    <span className="font-medium tabular-nums">{formatEur(tx.amountEur)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={card}>
            <h2 className="mb-3 font-semibold text-kumo-strong">Internal notes</h2>
            <NotesEditor bookingId={booking.id} initialNotes={booking.internalNotes} />
          </section>
        </div>
      </div>
    </div>
  );
}

function Row({ term, value, strong, className = '' }: { term: string; value: string; strong?: boolean; className?: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-kumo-subtle">{term}</dt>
      <dd className={`tabular-nums ${strong ? 'font-semibold text-kumo-strong' : ''} ${className}`}>{value}</dd>
    </div>
  );
}

function methodLabel(m: string) {
  return { NLB: 'Card (NLB)', STRIPE: 'Card (Stripe)', BANK_TRANSFER: 'Bank transfer', CASH: 'Cash', OTHER: 'Other' }[m] ?? m;
}

function formatTimestamp(value: unknown) {
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Belgrade' });
}

const statusLabel = (s: unknown) => BOOKING_STATUS[String(s)]?.label ?? String(s ?? '—');

function describe(e: TimelineEntry): { text: string; tone: 'brand' | 'danger' | 'info' | 'neutral' } {
  const c = e.changes ?? {};
  const to = (k: string) => c[k]?.to;
  switch (e.action) {
    case 'created':
    case 'created_from_inquiry':
      return { text: 'Booking created', tone: 'brand' };
    case 'status_change':
      return {
        text: `Status changed from ${statusLabel(c.status?.from)} to ${statusLabel(c.status?.to)}`,
        tone: c.status?.to === 'CANCELLED' ? 'danger' : 'brand',
      };
    case 'manual_payment':
      return { text: `Recorded ${formatEur(to('amount') as number)} payment (${methodLabel(String(to('method') ?? 'OTHER'))})`, tone: 'brand' };
    case 'email_sent':
      return { text: `Sent “${to('email') ?? 'email'}” to ${to('to') ?? 'the customer'}`, tone: 'info' };
    case 'email_failed':
      return { text: `“${to('email') ?? 'Email'}” failed to send`, tone: 'danger' };
    case 'notes_updated':
      return { text: 'Internal notes updated', tone: 'neutral' };
    case 'departure_linked':
      return { text: to('departure') ? 'Linked to a departure' : 'Unlinked from its departure', tone: 'neutral' };
    case 'updated': {
      const parts = Object.entries(c).map(([k, v]) => `${k} ${String(v.from ?? '—')} → ${String(v.to ?? '—')}`);
      return { text: `Details changed: ${parts.join(', ')}`, tone: 'neutral' };
    }
    default:
      return { text: e.action.replace(/_/g, ' '), tone: 'neutral' };
  }
}
