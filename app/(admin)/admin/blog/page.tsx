import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getBlogPosts } from '@/lib/db/queries/blog';
import { toDateInputValue } from '@/lib/db/utils';
import { BlogList } from '@/components/admin/blog/blog-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function BlogPage() {
  const posts = await getBlogPosts(false);
  const rows = posts.map((p) => ({
    id: p.id,
    title: p.title,
    slug: p.slug,
    category: p.category ?? '',
    author: p.author?.name ?? '',
    date: toDateInputValue(p.publishedAt),
    published: Boolean(p.published),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Blog</h1>
          <p className="mt-1 text-kumo-subtle">Articles and stories on the public site.</p>
        </div>
        <LinkButton href="/admin/blog/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New post
        </LinkButton>
      </div>
      <BlogList rows={rows} />
    </div>
  );
}
