'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowSquareOutIcon, FileTextIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { Button } from '@cloudflare/kumo';
import { deleteBlogPost, toggleBlogPublished } from '@/lib/actions/content';
import { DataTable, PublishCell } from '@/components/admin/list/data-table';
import { formatDate } from '@/components/admin/list/format';

export type BlogRow = { id: number; title: string; slug: string; category: string; author: string; date: string; published: boolean };

export const BLOG_CATEGORIES: Record<string, string> = {
  TRAVEL_TIPS: 'Travel tips',
  DESTINATION_GUIDE: 'Destination guide',
  EQUIPMENT: 'Equipment',
  STORIES: 'Stories',
  NEWS: 'News',
};
const STATUS = [
  { value: 'live', label: 'Published' },
  { value: 'draft', label: 'Draft' },
];

export function BlogList({ rows }: { rows: BlogRow[] }) {
  const router = useRouter();
  const authors = [...new Set(rows.map((r) => r.author).filter(Boolean))].sort().map((a) => ({ value: a, label: a }));
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      noun="posts"
      searchPlaceholder="Search title or slug"
      search={(r) => [r.title, r.slug, r.author]}
      defaultSort="date"
      defaultDir="desc"
      filters={[
        { key: 'category', label: 'Category', allLabel: 'Any category', options: Object.entries(BLOG_CATEGORIES).map(([value, label]) => ({ value, label })), test: (r, v) => r.category === v },
        ...(authors.length > 1 ? [{ key: 'author', label: 'Author', allLabel: 'Any author', options: authors, test: (r: BlogRow, v: string) => r.author === v }] : []),
        { key: 'status', label: 'Status', allLabel: 'Published or draft', options: STATUS, test: (r, v) => r.published === (v === 'live') },
      ]}
      columns={[
        {
          key: 'title',
          label: 'Title',
          sort: (r) => r.title,
          render: (r) => (
            <div className="max-w-md">
              <NextLink href={`/admin/blog/${r.id}/edit`} className="font-medium text-kumo-strong hover:underline">
                {r.title}
              </NextLink>
              <div className="truncate font-mono text-xs text-kumo-subtle">/blog/{r.slug}</div>
            </div>
          ),
        },
        { key: 'category', label: 'Category', sort: (r) => BLOG_CATEGORIES[r.category] ?? r.category, render: (r) => BLOG_CATEGORIES[r.category] ?? r.category },
        { key: 'author', label: 'Author', sort: (r) => r.author, render: (r) => r.author || <span className="text-kumo-subtle">—</span> },
        { key: 'date', label: 'Published', sort: (r) => r.date, render: (r) => <span className="whitespace-nowrap">{r.date ? formatDate(r.date) : '—'}</span> },
        {
          key: 'status',
          label: 'Status',
          sort: (r) => Number(r.published),
          render: (r) => <PublishCell published={r.published} labels={['Published', 'Draft']} onChange={(p) => toggleBlogPublished(r.id, p)} />,
        },
      ]}
      actions={[
        { label: 'Edit', icon: PencilSimpleIcon, onClick: (r) => router.push(`/admin/blog/${r.id}/edit`) },
        { label: 'View on site', icon: ArrowSquareOutIcon, disabled: (r) => !r.published, onClick: (r) => window.open(`/blog/${r.slug}`, '_blank', 'noopener') },
      ]}
      onDelete={{
        title: (r) => r.title,
        description: () => "This post will be deleted for good. To take it off the site but keep it, switch it to Draft.",
        run: (r) => deleteBlogPost(r.id),
      }}
      csv={{
        filename: 'blog-posts.csv',
        header: ['Title', 'Slug', 'Category', 'Author', 'Published on', 'Published'],
        row: (r) => [r.title, r.slug, BLOG_CATEGORIES[r.category] ?? r.category, r.author, r.date, r.published ? 'yes' : 'no'],
      }}
      dimmed={(r) => !r.published}
      empty={{
        icon: <FileTextIcon size={48} className="text-kumo-inactive" />,
        title: 'No posts',
        description: 'Write your first article.',
        action: (
          <Button variant="primary" onClick={() => router.push('/admin/blog/new')}>
            New post
          </Button>
        ),
      }}
    />
  );
}
