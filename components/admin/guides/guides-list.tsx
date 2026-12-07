'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { PencilSimpleIcon, UsersIcon } from '@phosphor-icons/react';
import { Button } from '@cloudflare/kumo';
import { deleteGuide, toggleGuidePublished } from '@/lib/actions/content';
import { DataTable, PublishCell } from '@/components/admin/list/data-table';

export type GuideRow = {
  id: number;
  name: string;
  slug: string;
  country: string;
  photoUrl: string | null;
  years: number;
  languages: string[];
  order: number;
  published: boolean;
};

const COUNTRIES = ['Albania', 'Montenegro', 'Kosovo'].map((c) => ({ value: c, label: c }));
const STATUS = [
  { value: 'live', label: 'Live' },
  { value: 'draft', label: 'Draft' },
];

export function GuidesList({ rows }: { rows: GuideRow[] }) {
  const router = useRouter();
  const languages = [...new Set(rows.flatMap((r) => r.languages))].sort().map((l) => ({ value: l, label: l }));
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      noun="guides"
      searchPlaceholder="Search name or language"
      search={(r) => [r.name, r.slug, r.country, ...r.languages]}
      defaultSort="order"
      filters={[
        { key: 'country', label: 'Country', allLabel: 'Any country', options: COUNTRIES, test: (r, v) => r.country === v },
        ...(languages.length ? [{ key: 'lang', label: 'Language', allLabel: 'Any language', options: languages, test: (r: GuideRow, v: string) => r.languages.includes(v) }] : []),
        { key: 'status', label: 'Status', allLabel: 'Live or draft', options: STATUS, test: (r, v) => r.published === (v === 'live') },
      ]}
      columns={[
        {
          key: 'name',
          label: 'Guide',
          sort: (r) => r.name,
          render: (r) => (
            <div className="flex items-center gap-3">
              {r.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.photoUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
              ) : (
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-kumo-recessed font-semibold text-kumo-subtle">{r.name.charAt(0)}</div>
              )}
              <NextLink href={`/admin/guides/${r.id}/edit`} className="font-medium text-kumo-strong hover:underline">
                {r.name}
              </NextLink>
            </div>
          ),
        },
        { key: 'country', label: 'Country', sort: (r) => r.country, render: (r) => r.country },
        { key: 'years', label: 'Experience', sort: (r) => r.years, align: 'right', render: (r) => (r.years ? `${r.years} yrs` : '—') },
        { key: 'languages', label: 'Languages', render: (r) => <span className="text-kumo-subtle">{r.languages.join(', ') || '—'}</span> },
        { key: 'order', label: 'Order', sort: (r) => r.order, align: 'right', render: (r) => r.order },
        { key: 'status', label: 'Status', sort: (r) => Number(r.published), render: (r) => <PublishCell published={r.published} onChange={(p) => toggleGuidePublished(r.id, p)} /> },
      ]}
      actions={[{ label: 'Edit', icon: PencilSimpleIcon, onClick: (r) => router.push(`/admin/guides/${r.id}/edit`) }]}
      onDelete={{
        title: (r) => r.name,
        description: (r) => `${r.name} will be removed and unassigned from any tours and departures they lead. This can't be undone. To hide them instead, switch to Draft.`,
        run: (r) => deleteGuide(r.id, { redirect: false }),
      }}
      csv={{
        filename: 'guides.csv',
        header: ['Name', 'Slug', 'Country', 'Years', 'Languages', 'Live'],
        row: (r) => [r.name, r.slug, r.country, r.years, r.languages.join('; '), r.published ? 'yes' : 'no'],
      }}
      dimmed={(r) => !r.published}
      empty={{
        icon: <UsersIcon size={48} className="text-kumo-inactive" />,
        title: 'No guides',
        description: 'Add your team of mountain guides.',
        action: (
          <Button variant="primary" onClick={() => router.push('/admin/guides/new')}>
            New guide
          </Button>
        ),
      }}
    />
  );
}
