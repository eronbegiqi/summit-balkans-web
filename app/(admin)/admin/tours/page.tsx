import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getTours } from '@/lib/db/queries/tours';
import { ToursList, type TourRow } from '@/components/admin/tours/tours-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ToursPage() {
  const tours = await getTours();

  // Offline snapshots taken before the extra columns existed lack them; default safely.
  const rows: TourRow[] = tours.map((t) => ({
    id: t.id,
    slug: t.slug,
    title: t.title,
    country: t.country,
    durationDays: t.durationDays,
    difficulty: t.difficulty,
    priceEur: Number.parseFloat(t.pricePerPersonEur) || null,
    isFlagship: Boolean(t.isFlagship),
    published: Boolean(t.published),
    displayOrder: t.displayOrder ?? 0,
    departureCount: t.departureCount ?? 0,
    upcomingDepartureCount: t.upcomingDepartureCount ?? 0,
    bookingCount: t.bookingCount ?? 0,
    guideName: t.guideName,
    featuredImageUrl: t.featuredImageUrl ?? null,
    tourType: t.tourType ?? null,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Tours</h1>
          <p className="mt-1 text-kumo-subtle">Every tour on the site — publish, price and schedule them from here.</p>
        </div>
        <LinkButton href="/admin/tours/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New tour
        </LinkButton>
      </div>

      <ToursList rows={rows} />
    </div>
  );
}
