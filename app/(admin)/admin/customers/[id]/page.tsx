import { notFound } from 'next/navigation';
import NextLink from 'next/link';
import { Badge } from '@cloudflare/kumo';
import { EnvelopeSimpleIcon, PhoneIcon, TicketIcon } from '@phosphor-icons/react/ssr';
import { getCustomerById } from '@/lib/db/queries/customers';
import { toDateInputValue } from '@/lib/db/utils';
import { CustomerActions } from '@/components/admin/customers/customer-actions';
import { BOOKING_STATUS, PAYMENT_STATUS, isClosed, dotVariant } from '@/components/admin/booking/booking-meta';
import { formatDate, formatEur } from '@/components/admin/list/format';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Props = { params: Promise<{ id: string }> };

const card = 'rounded-xl border border-kumo-line bg-kumo-base p-5';
const label = 'text-xs font-medium uppercase tracking-wide text-kumo-subtle';
const FITNESS: Record<string, string> = { BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced', EXPERT: 'Expert' };

export default async function CustomerDetailPage({ params }: Props) {
  const { id } = await params;
  const customerId = parseInt(id);
  if (!Number.isFinite(customerId)) notFound();
  const customer = await getCustomerById(customerId);
  if (!customer) notFound();

  const active = customer.bookings.filter((b) => !isClosed(b.status));
  const paid = active.reduce((s, b) => s + (parseFloat(b.paidAmountEur) || 0), 0);
  const owed = active.reduce((s, b) => s + Math.max(0, (parseFloat(b.totalEur) || 0) - (parseFloat(b.paidAmountEur) || 0)), 0);

  const details: [string, string | null][] = [
    ['Country', customer.country],
    ['Fitness level', customer.fitnessLevel ? FITNESS[customer.fitnessLevel] ?? customer.fitnessLevel : null],
    ['Emergency contact', [customer.emergencyContactName, customer.emergencyContactPhone].filter(Boolean).join(' · ') || null],
    ['Dietary requirements', customer.dietaryRequirements],
    ['Medical notes', customer.medicalNotes],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">
              {customer.firstName} {customer.lastName}
            </h1>
            {customer.marketingConsent && <Badge variant="teal">Newsletter</Badge>}
          </div>
          <p className="mt-1 text-kumo-subtle">Customer since {formatDate(toDateInputValue(customer.createdAt))}</p>
        </div>
        <CustomerActions
          bookingCount={customer.bookings.length}
          customer={{
            id: customer.id,
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email,
            phone: customer.phone ?? '',
            country: customer.country ?? '',
            fitnessLevel: customer.fitnessLevel ?? '',
            marketingConsent: Boolean(customer.marketingConsent),
            emergencyContactName: customer.emergencyContactName ?? '',
            emergencyContactPhone: customer.emergencyContactPhone ?? '',
            dietaryRequirements: customer.dietaryRequirements ?? '',
            medicalNotes: customer.medicalNotes ?? '',
            notes: customer.notes ?? '',
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={card}>
            <h2 className="mb-4 flex items-center gap-2 font-semibold text-kumo-strong">
              <TicketIcon className="size-4 text-kumo-brand" /> Bookings ({customer.bookings.length})
            </h2>
            {customer.bookings.length === 0 ? (
              <p className="text-sm text-kumo-subtle">No bookings yet.</p>
            ) : (
              <ul className="divide-y divide-kumo-line">
                {customer.bookings.map((b) => {
                  const s = BOOKING_STATUS[b.status] ?? { label: b.status, variant: 'neutral' as const };
                  const p = PAYMENT_STATUS[b.paymentStatus] ?? { label: b.paymentStatus, variant: 'neutral' as const };
                  return (
                    <li key={b.id}>
                      <NextLink href={`/admin/bookings/${b.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-kumo-tint">
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold text-kumo-link">{b.bookingReference}</p>
                          <p className="truncate text-sm text-kumo-subtle">{b.tourTitle || '—'}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant={s.variant}>{s.label}</Badge>
                          <Badge variant={dotVariant(p.variant)} appearance="dot" className="hidden sm:inline-flex">
                            {p.label}
                          </Badge>
                          <span className="w-20 text-right font-medium tabular-nums">{formatEur(b.totalEur)}</span>
                        </div>
                      </NextLink>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={card}>
            <h2 className="mb-4 font-semibold text-kumo-strong">Details</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              {details.map(([term, value]) => (
                <div key={term}>
                  <dt className={label}>{term}</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-kumo-default">{value || <span className="text-kumo-subtle">—</span>}</dd>
                </div>
              ))}
            </dl>
            {customer.notes && (
              <div className="mt-4 rounded-lg bg-kumo-recessed p-3 text-sm">
                <p className={label}>Internal notes</p>
                <p className="mt-1 whitespace-pre-wrap text-kumo-default">{customer.notes}</p>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className={card}>
            <h2 className="mb-3 font-semibold text-kumo-strong">Contact</h2>
            <div className="space-y-1.5 text-sm">
              <a href={`mailto:${customer.email}`} className="flex items-center gap-2 text-kumo-link hover:underline">
                <EnvelopeSimpleIcon className="size-4 shrink-0" /> <span className="truncate">{customer.email}</span>
              </a>
              {customer.phone && (
                <a href={`tel:${customer.phone}`} className="flex items-center gap-2 text-kumo-default hover:underline">
                  <PhoneIcon className="size-4 shrink-0 text-kumo-subtle" /> {customer.phone}
                </a>
              )}
            </div>
          </section>
          <section className={card}>
            <h2 className="mb-3 font-semibold text-kumo-strong">Money</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-kumo-subtle">Paid to date</dt>
                <dd className="font-semibold tabular-nums text-kumo-strong">{formatEur(paid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-kumo-subtle">Still owed</dt>
                <dd className={owed > 0 ? 'font-semibold tabular-nums text-kumo-warning' : 'text-kumo-subtle'}>{owed > 0 ? formatEur(owed) : 'Nothing'}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
