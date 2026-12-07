'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowSquareOutIcon, GlobeHemisphereWestIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { Button } from '@cloudflare/kumo';
import { deleteDestination, toggleDestinationPublished } from '@/lib/actions/content';
import { DataTable, PublishCell } from '@/components/admin/list/data-table';

export type DestinationRow = { id: number; name: string; slug: string; country: string; type: string; order: number; published: boolean };

const TYPES: Record<string, string> = { COUNTRY: 'Country', CITY: 'City', TRAIL_STOP: 'Trail stop' };
const COUNTRIES = ['Albania', 'Montenegro', 'Kosovo'].map((c) => ({ value: c, label: c }));
const STATUS = [
  { value: 'live', label: 'Live' },
  { value: 'draft', label: 'Draft' },
];

export function DestinationsList({ rows }: { rows: DestinationRow[] }) {
  const router = useRouter();
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      noun="destinations"
      searchPlaceholder="Search name or slug"
      search={(r) => [r.name, r.slug, r.country]}
      defaultSort="name"
      filters={[
        { key: 'country', label: 'Country', allLabel: 'Any country', options: COUNTRIES, test: (r, v) => r.country === v },
        { key: 'type', label: 'Type', allLabel: 'Any type', options: Object.entries(TYPES).map(([value, label]) => ({ value, label })), test: (r, v) => r.type === v },
        { key: 'status', label: 'Status', allLabel: 'Live or draft', options: STATUS, test: (r, v) => r.published === (v === 'live') },
      ]}
      columns={[
        {
          key: 'name',
          label: 'Name',
          sort: (r) => r.name,
          render: (r) => (
            <>
              <NextLink href={`/admin/destinations/${r.id}/edit`} className="font-medium text-kumo-strong hover:underline">
                {r.name}
              </NextLink>
              <div className="font-mono text-xs text-kumo-subtle">{r.slug}</div>
            </>
          ),
        },
        { key: 'country', label: 'Country', sort: (r) => r.country, render: (r) => r.country },
        { key: 'type', label: 'Type', sort: (r) => TYPES[r.type], render: (r) => TYPES[r.type] ?? r.type },
        { key: 'order', label: 'Order', sort: (r) => r.order, align: 'right', render: (r) => r.order },
        { key: 'status', label: 'Status', sort: (r) => Number(r.published), render: (r) => <PublishCell published={r.published} onChange={(p) => toggleDestinationPublished(r.id, p)} /> },
      ]}
      actions={[
        { label: 'Edit', icon: PencilSimpleIcon, onClick: (r) => router.push(`/admin/destinations/${r.id}/edit`) },
        { label: 'View on site', icon: ArrowSquareOutIcon, disabled: (r) => !r.published, onClick: (r) => window.open(`/destinations/${r.slug}`, '_blank', 'noopener') },
      ]}
      onDelete={{
        title: (r) => r.name,
        description: (r) => `${r.name} will be removed from the site. This can't be undone. To hide it instead, switch it to Draft.`,
        run: (r) => deleteDestination(r.id),
      }}
      csv={{ filename: 'destinations.csv', header: ['Name', 'Slug', 'Country', 'Type', 'Order', 'Live'], row: (r) => [r.name, r.slug, r.country, TYPES[r.type], r.order, r.published ? 'yes' : 'no'] }}
      dimmed={(r) => !r.published}
      empty={{
        icon: <GlobeHemisphereWestIcon size={48} className="text-kumo-inactive" />,
        title: 'No destinations',
        description: 'Add the places shown on the public site.',
        action: (
          <Button variant="primary" onClick={() => router.push('/admin/destinations/new')}>
            New destination
          </Button>
        ),
      }}
    />
  );
}
