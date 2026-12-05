import { LinkButton } from '@cloudflare/kumo';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { getGuides } from '@/lib/db/queries/guides';
import { parseJsonField } from '@/lib/db/utils';
import { GuidesList } from '@/components/admin/guides/guides-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GuidesPage() {
  const guides = await getGuides();
  const rows = guides.map((g) => ({
    id: g.id,
    name: g.name,
    slug: g.slug,
    country: g.country,
    photoUrl: g.photoUrl ?? null,
    years: g.yearsExperience ?? 0,
    languages: parseJsonField<string[]>(g.languages, []),
    order: g.displayOrder ?? 0,
    published: Boolean(g.published),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Guides</h1>
          <p className="mt-1 text-kumo-subtle">The people who lead your trips.</p>
        </div>
        <LinkButton href="/admin/guides/new" variant="primary" icon={<PlusIcon weight="bold" />}>
          New guide
        </LinkButton>
      </div>
      <GuidesList rows={rows} />
    </div>
  );
}
