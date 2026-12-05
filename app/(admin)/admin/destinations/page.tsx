import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getDestinations } from '@/lib/db/queries/destinations';
import { DestinationsList } from '@/components/admin/destinations/destinations-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function DestinationsPage() {
  const destinations = await getDestinations();
  const rows = destinations.map((d) => ({
    id: d.id,
    name: d.name,
    slug: d.slug,
    country: d.country,
    type: d.destinationType ?? 'TRAIL_STOP',
    order: d.displayOrder ?? 0,
    published: Boolean(d.published),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Destinations</h1>
          <p className="mt-1 text-kumo-subtle">Countries, towns and trail stops on the public site.</p>
        </div>
        <LinkButton href="/admin/destinations/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New destination
        </LinkButton>
      </div>
      <DestinationsList rows={rows} />
    </div>
  );
}
