'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { ChatCircleTextIcon, PencilSimpleIcon, StarIcon } from '@phosphor-icons/react';
import { Button } from '@cloudflare/kumo';
import { deleteReview, toggleReviewFeatured, toggleReviewPublished } from '@/lib/actions/content';
import { DataTable, PublishCell } from '@/components/admin/list/data-table';
import { formatDate } from '@/components/admin/list/format';

export type ReviewRow = {
  id: number;
  guest: string;
  country: string;
  rating: number;
  quote: string;
  date: string;
  source: string;
  tour: string;
  featured: boolean;
  published: boolean;
};

const SOURCES: Record<string, string> = { DIRECT: 'Direct', GOOGLE: 'Google', TRIPADVISOR: 'Tripadvisor', VIATOR: 'Viator', OTHER: 'Other' };
const RATINGS = [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} star${n === 1 ? '' : 's'}` }));

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex" aria-label={`${n} out of 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <StarIcon key={i} weight={i < n ? 'fill' : 'regular'} className={i < n ? 'size-3.5 text-amber-500' : 'size-3.5 text-kumo-inactive'} />
      ))}
    </span>
  );
}

export function ReviewsList({ rows }: { rows: ReviewRow[] }) {
  const router = useRouter();
  const tours = [...new Set(rows.map((r) => r.tour).filter(Boolean))].sort().map((t) => ({ value: t, label: t }));
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      noun="reviews"
      searchPlaceholder="Search guest or text"
      search={(r) => [r.guest, r.country, r.quote, r.tour]}
      defaultSort="date"
      defaultDir="desc"
      views={[
        { value: 'all', label: 'All', test: () => true },
        { value: 'featured', label: 'Featured', test: (r) => r.featured },
        { value: 'hidden', label: 'Hidden', test: (r) => !r.published },
      ]}
      filters={[
        { key: 'rating', label: 'Rating', allLabel: 'Any rating', options: RATINGS, test: (r, v) => r.rating === Number(v) },
        { key: 'source', label: 'Source', allLabel: 'Any source', options: Object.entries(SOURCES).map(([value, label]) => ({ value, label })), test: (r, v) => r.source === v },
        ...(tours.length ? [{ key: 'tour', label: 'Tour', allLabel: 'Any tour', options: tours, test: (r: ReviewRow, v: string) => r.tour === v }] : []),
      ]}
      columns={[
        {
          key: 'guest',
          label: 'Review',
          sort: (r) => r.guest,
          render: (r) => (
            <div className="max-w-md">
              <div className="flex flex-wrap items-center gap-2">
                <NextLink href={`/admin/reviews/${r.id}/edit`} className="font-medium text-kumo-strong hover:underline">
                  {r.guest}
                </NextLink>
                {r.country && <span className="text-xs text-kumo-subtle">{r.country}</span>}
              </div>
              <p className="mt-0.5 line-clamp-2 text-sm text-kumo-subtle italic">&ldquo;{r.quote}&rdquo;</p>
            </div>
          ),
        },
        { key: 'rating', label: 'Rating', sort: (r) => r.rating, render: (r) => <Stars n={r.rating} /> },
        { key: 'tour', label: 'Tour', sort: (r) => r.tour, render: (r) => r.tour || <span className="text-kumo-subtle">—</span> },
        { key: 'source', label: 'Source', sort: (r) => r.source, render: (r) => SOURCES[r.source] ?? r.source },
        { key: 'date', label: 'Date', sort: (r) => r.date, render: (r) => <span className="whitespace-nowrap">{formatDate(r.date)}</span> },
        {
          key: 'featured',
          label: 'Featured',
          sort: (r) => Number(r.featured),
          render: (r) => <PublishCell published={r.featured} labels={['Featured', 'No']} onChange={(f) => toggleReviewFeatured(r.id, f)} />,
        },
        {
          key: 'status',
          label: 'Status',
          sort: (r) => Number(r.published),
          render: (r) => <PublishCell published={r.published} labels={['Published', 'Hidden']} onChange={(p) => toggleReviewPublished(r.id, p)} />,
        },
      ]}
      actions={[{ label: 'Edit', icon: PencilSimpleIcon, onClick: (r) => router.push(`/admin/reviews/${r.id}/edit`) }]}
      onDelete={{
        title: (r) => `Review by ${r.guest}`,
        description: () => "This review will be deleted for good. To take it off the site but keep it, switch it to Hidden.",
        run: (r) => deleteReview(r.id),
      }}
      csv={{
        filename: 'reviews.csv',
        header: ['Guest', 'Country', 'Rating', 'Date', 'Source', 'Tour', 'Featured', 'Published', 'Quote'],
        row: (r) => [r.guest, r.country, r.rating, r.date, SOURCES[r.source] ?? r.source, r.tour, r.featured ? 'yes' : 'no', r.published ? 'yes' : 'no', r.quote],
      }}
      dimmed={(r) => !r.published}
      empty={{
        icon: <ChatCircleTextIcon size={48} className="text-kumo-inactive" />,
        title: 'No reviews',
        description: 'Add what guests said about their trips.',
        action: (
          <Button variant="primary" onClick={() => router.push('/admin/reviews/new')}>
            New review
          </Button>
        ),
      }}
    />
  );
}
