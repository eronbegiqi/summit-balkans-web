import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getReviews } from '@/lib/db/queries/reviews';
import { toDateInputValue } from '@/lib/db/utils';
import { ReviewsList } from '@/components/admin/reviews/reviews-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ReviewsPage() {
  const reviews = await getReviews();
  const rows = reviews.map((r) => ({
    id: r.id,
    guest: r.guestName,
    country: r.guestCountry ?? '',
    rating: r.rating,
    quote: r.quote,
    date: toDateInputValue(r.date),
    source: r.source ?? 'OTHER',
    tour: r.tour?.title ?? '',
    featured: Boolean(r.featured),
    published: Boolean(r.published),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Reviews</h1>
          <p className="mt-1 text-kumo-subtle">Guest reviews. Featured ones show on the home page.</p>
        </div>
        <LinkButton href="/admin/reviews/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New review
        </LinkButton>
      </div>
      <ReviewsList rows={rows} />
    </div>
  );
}
