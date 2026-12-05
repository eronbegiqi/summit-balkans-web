import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getDepartures } from '@/lib/db/queries/departures';
import { toDateInputValue } from '@/lib/db/utils';
import { DeparturesList, type DepartureRow } from '@/components/admin/departures/departures-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function DeparturesPage() {
  const departures = await getDepartures();
  const today = toDateInputValue(new Date());

  // Normalise to plain, serialisable rows. Dates arrive as Date (live DB) or
  // string (offline snapshot) — toDateInputValue handles both.
  const rows: DepartureRow[] = departures.map((d) => {
    const startDate = toDateInputValue(d.startDate);
    const endDate = toDateInputValue(d.endDate) || startDate;
    const booked = d.bookedCount ?? 0;
    return {
      id: d.id,
      tourId: d.tourId,
      tourTitle: d.tour?.title ?? `Tour #${d.tourId}`,
      tourSlug: d.tour?.slug ?? null,
      tourPublished: Boolean(d.tour?.published),
      startDate,
      endDate,
      capacity: d.capacity,
      booked,
      spotsLeft: Math.max(0, d.capacity - booked),
      guideId: d.guideId ?? null,
      guideName: d.guide?.name ?? null,
      status: d.status ?? 'AVAILABLE',
      expired: endDate !== '' && endDate < today,
      priceEur: d.pricePerPersonEur ?? null,
      language: d.language ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Departures</h1>
          <p className="mt-1 text-kumo-subtle">Scheduled dates for every tour, with seats and guides.</p>
        </div>
        <LinkButton href="/admin/departures/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New departure
        </LinkButton>
      </div>

      <DeparturesList rows={rows} today={today} />
    </div>
  );
}
