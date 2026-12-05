'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { BackpackIcon, PencilSimpleIcon, StackIcon } from '@phosphor-icons/react';
import { Button } from '@cloudflare/kumo';
import { deleteGearItem, toggleGearPublished } from '@/lib/actions/content';
import { DataTable, PublishCell } from '@/components/admin/list/data-table';
import { formatEur } from '@/components/admin/list/format';

export type GearRow = {
  id: number;
  name: string;
  slug: string;
  category: string;
  photoUrl: string | null;
  dayRate: number;
  units: number;
  available: number;
  rented: number;
  published: boolean;
};

const CATEGORIES = ['Shelter', 'Sleep System', 'Clothing', 'Navigation', 'Cooking', 'Lighting', 'Safety', 'Other'].map((c) => ({ value: c, label: c }));
const STATUS = [
  { value: 'live', label: 'Live' },
  { value: 'draft', label: 'Draft' },
];

export function GearList({ rows }: { rows: GearRow[] }) {
  const router = useRouter();
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      noun="items"
      searchPlaceholder="Search name or slug"
      search={(r) => [r.name, r.slug, r.category]}
      defaultSort="name"
      filters={[
        { key: 'category', label: 'Category', allLabel: 'Any category', options: CATEGORIES, test: (r, v) => r.category === v },
        { key: 'status', label: 'Status', allLabel: 'Live or draft', options: STATUS, test: (r, v) => r.published === (v === 'live') },
      ]}
      views={[
        { value: 'all', label: 'All', test: () => true },
        { value: 'out', label: 'None available', test: (r) => r.units > 0 && r.available === 0 },
        { value: 'nounits', label: 'No units', test: (r) => r.units === 0 },
      ]}
      columns={[
        {
          key: 'name',
          label: 'Item',
          sort: (r) => r.name,
          render: (r) => (
            <div className="flex items-center gap-3">
              {r.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.photoUrl} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
              ) : (
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-kumo-recessed">
                  <BackpackIcon className="size-4 text-kumo-subtle" />
                </div>
              )}
              <div className="min-w-0">
                <NextLink href={`/admin/gear/${r.id}/edit`} className="font-medium text-kumo-strong hover:underline">
                  {r.name}
                </NextLink>
                <div className="font-mono text-xs text-kumo-subtle">{r.slug}</div>
              </div>
            </div>
          ),
        },
        { key: 'category', label: 'Category', sort: (r) => r.category, render: (r) => r.category },
        { key: 'rate', label: 'Day rate', sort: (r) => r.dayRate, align: 'right', render: (r) => `${formatEur(r.dayRate)}/day` },
        { key: 'units', label: 'Units', sort: (r) => r.units, align: 'right', render: (r) => r.units },
        {
          key: 'available',
          label: 'Available',
          sort: (r) => r.available,
          align: 'right',
          render: (r) => <span className={r.units > 0 && r.available === 0 ? 'font-medium text-kumo-warning' : 'text-kumo-success'}>{r.available}</span>,
        },
        { key: 'rented', label: 'Rented', sort: (r) => r.rented, align: 'right', render: (r) => r.rented },
        { key: 'status', label: 'Status', sort: (r) => Number(r.published), render: (r) => <PublishCell published={r.published} onChange={(p) => toggleGearPublished(r.id, p)} /> },
      ]}
      actions={[
        { label: 'Edit', icon: PencilSimpleIcon, onClick: (r) => router.push(`/admin/gear/${r.id}/edit`) },
        { label: 'Units', icon: StackIcon, onClick: (r) => router.push(`/admin/gear/${r.id}/units`) },
      ]}
      onDelete={{
        blockedReason: (r) => (r.rented > 0 ? 'Some units are rented out right now.' : null),
        title: (r) => r.name,
        description: (r) => `${r.name} and its ${r.units} unit${r.units === 1 ? '' : 's'} will be deleted. Items that have been rented before can't be deleted; hide them instead.`,
        run: (r) => deleteGearItem(r.id),
      }}
      csv={{
        filename: 'gear.csv',
        header: ['Name', 'Slug', 'Category', 'Day rate EUR', 'Units', 'Available', 'Rented', 'Live'],
        row: (r) => [r.name, r.slug, r.category, r.dayRate, r.units, r.available, r.rented, r.published ? 'yes' : 'no'],
      }}
      dimmed={(r) => !r.published}
      empty={{
        icon: <BackpackIcon size={48} className="text-kumo-inactive" />,
        title: 'No gear items',
        description: 'Add rental equipment to your catalog.',
        action: (
          <Button variant="primary" onClick={() => router.push('/admin/gear/new')}>
            New item
          </Button>
        ),
      }}
    />
  );
}
