import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getGearItemsWithStats } from '@/lib/db/queries/inventory';
import { GearList } from '@/components/admin/gear/gear-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GearCatalogPage() {
  const items = await getGearItemsWithStats();
  // The query selects gi.* with raw SQL, so columns may arrive snake_cased.
  const rows = items.map((raw) => {
    const i = raw as typeof raw & Record<string, unknown>;
    return {
      id: Number(i.id),
      name: String(i.name),
      slug: String(i.slug),
      category: String(i.category ?? 'Other'),
      photoUrl: (i.photoUrl ?? i.photo_url ?? null) as string | null,
      dayRate: parseFloat(String(i.dayRateEur ?? i.day_rate_eur ?? 0)) || 0,
      units: i.totalUnitsCount,
      available: i.availableCount,
      rented: i.rentedCount,
      published: Boolean(i.published),
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Gear catalog</h1>
          <p className="mt-1 text-kumo-subtle">Rental equipment and how many units are free.</p>
        </div>
        <div className="flex gap-2">
          <LinkButton href="/admin/gear/inventory" variant="secondary">
            Inventory view
          </LinkButton>
          <LinkButton href="/admin/gear/new" variant="primary" icon={<PlusIcon weight="bold" />}>
            New item
          </LinkButton>
        </div>
      </div>
      <GearList rows={rows} />
    </div>
  );
}
