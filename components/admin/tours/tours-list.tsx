'use client';

import NextLink from 'next/link';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge, Button, DropdownMenu, Empty, LayerCard, Switch, Table, Tooltip, cn } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  CalendarDotsIcon,
  CalendarPlusIcon,
  DotsThreeIcon,
  EyeIcon,
  FunnelSimpleIcon,
  MountainsIcon,
  PencilSimpleIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { deleteTour, toggleTourPublished } from '@/lib/actions/tours';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useUrlState } from '@/components/admin/list/use-url-state';
import { clampPage, matchesSearch, sortRows, type SortDir, type SortValue } from '@/components/admin/list/sorting';
import { FilterSelect, ListPagination, ListToolbar, SearchInput, SortableHead, StatCard } from '@/components/admin/list/list-parts';
import { formatEur } from '@/components/admin/list/format';

export type TourRow = {
  id: number;
  slug: string;
  title: string;
  country: string | null;
  durationDays: number;
  difficulty: number;
  priceEur: number | null;
  isFlagship: boolean;
  published: boolean;
  displayOrder: number;
  departureCount: number;
  upcomingDepartureCount: number;
  bookingCount: number;
  guideName: string | null;
  featuredImageUrl: string | null;
  tourType: 'GUIDED' | 'SELF_GUIDED' | null;
};

const DEFAULTS = {
  q: '',
  status: '',
  country: '',
  difficulty: '',
  type: '',
  flagship: '',
  sort: 'order',
  dir: 'asc',
  page: 1,
  size: 25,
};

const DIFFICULTY: Record<number, { label: string; variant: 'green' | 'teal' | 'orange' | 'red' | 'purple' }> = {
  1: { label: 'Easy', variant: 'green' },
  2: { label: 'Moderate', variant: 'teal' },
  3: { label: 'Challenging', variant: 'orange' },
  4: { label: 'Hard', variant: 'red' },
  5: { label: 'Expert', variant: 'purple' },
};

const TYPE_LABEL = { GUIDED: 'Guided', SELF_GUIDED: 'Self-guided' } as const;

const SORTERS: Record<string, (t: TourRow) => SortValue> = {
  order: (t) => t.displayOrder,
  title: (t) => t.title,
  country: (t) => t.country,
  days: (t) => t.durationDays,
  difficulty: (t) => t.difficulty,
  price: (t) => t.priceEur,
  departures: (t) => t.upcomingDepartureCount,
  status: (t) => (t.published ? 0 : 1),
};

export function ToursList({ rows: initialRows }: { rows: TourRow[] }) {
  const router = useRouter();
  const [state, setState] = useUrlState(DEFAULTS);
  // Local copy so the Live switch flips instantly (optimistic) and rolls back on error.
  const [published, setPublished] = useState<Record<number, boolean>>({});
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set());
  const [toDelete, setToDelete] = useState<TourRow | null>(null);
  const [deleting, startDelete] = useTransition();

  const rows = useMemo(
    () => initialRows.map((t) => (t.id in published ? { ...t, published: published[t.id] } : t)),
    [initialRows, published]
  );

  const dir: SortDir = state.dir === 'desc' ? 'desc' : 'asc';
  const sortKey = SORTERS[state.sort] ? state.sort : 'order';
  const perPage = [10, 25, 50].includes(state.size) ? state.size : 25;

  const countries = useMemo(
    () =>
      [...new Set(rows.map((t) => t.country).filter((c): c is string => Boolean(c)))]
        .sort()
        .map((c) => ({ value: c, label: c })),
    [rows]
  );

  const stats = useMemo(
    () => ({
      total: rows.length,
      live: rows.filter((t) => t.published).length,
      drafts: rows.filter((t) => !t.published).length,
      upcoming: rows.reduce((s, t) => s + t.upcomingDepartureCount, 0),
      liveWithoutDates: rows.filter((t) => t.published && t.upcomingDepartureCount === 0).length,
    }),
    [rows]
  );

  // Unknown values in the URL show as "All" in the dropdowns, so they must not filter either.
  const difficulty = DIFFICULTY[Number(state.difficulty)] ? state.difficulty : '';
  const type = state.type in TYPE_LABEL ? state.type : '';

  const filtered = useMemo(() => {
    const list = rows.filter((t) => {
      if (state.status === 'live' && !t.published) return false;
      if (state.status === 'draft' && t.published) return false;
      if (state.country && t.country !== state.country) return false;
      if (difficulty && String(t.difficulty) !== difficulty) return false;
      if (type && t.tourType !== type) return false;
      if (state.flagship === 'yes' && !t.isFlagship) return false;
      return matchesSearch(state.q, t.title, t.slug, t.country, t.guideName);
    });
    return sortRows(list, SORTERS[sortKey], dir);
  }, [rows, state.status, state.country, difficulty, type, state.flagship, state.q, sortKey, dir]);

  const page = clampPage(state.page, filtered.length, perPage);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);

  const activeFilters = [state.q, state.status, state.country, difficulty, type, state.flagship].filter(Boolean).length;
  const clearFilters = useCallback(
    () => setState({ q: '', status: '', country: '', difficulty: '', type: '', flagship: '' }),
    [setState]
  );
  const onSearch = useCallback((q: string) => setState({ q }), [setState]);
  const onSort = (sort: string, d: SortDir) => setState({ sort, dir: d });

  async function togglePublished(tour: TourRow) {
    const next = !tour.published;
    setPublished((p) => ({ ...p, [tour.id]: next }));
    setPendingIds((s) => new Set(s).add(tour.id));
    try {
      await toggleTourPublished(tour.id, next);
      toast.success(next ? `“${tour.title}” is live` : `“${tour.title}” moved to drafts`);
      router.refresh();
    } catch {
      setPublished((p) => ({ ...p, [tour.id]: tour.published }));
      toast.error('Could not change the status. Check your connection and try again.');
    } finally {
      setPendingIds((s) => {
        const n = new Set(s);
        n.delete(tour.id);
        return n;
      });
    }
  }

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    startDelete(async () => {
      try {
        await deleteTour(target.id, { redirect: false });
        toast.success(`Deleted “${target.title}”`);
        setToDelete(null);
        router.refresh();
      } catch {
        toast.error('Could not delete this tour. Check your connection and try again.');
      }
    });
  }

  if (rows.length === 0) {
    return (
      <LayerCard>
        <LayerCard.Primary>
          <Empty
            icon={<MountainsIcon size={48} className="text-kumo-inactive" />}
            title="No tours yet"
            description="Create your first tour to get started."
            contents={
              <Button variant="primary" onClick={() => router.push('/admin/tours/new')}>
                New tour
              </Button>
            }
          />
        </LayerCard.Primary>
      </LayerCard>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Tours" value={stats.total} hint={`${stats.live} live · ${stats.drafts} drafts`} icon={<MountainsIcon />} />
        <StatCard label="Live on the site" value={stats.live} hint="Visible to visitors" icon={<EyeIcon />} tone="info" />
        <StatCard label="Upcoming departures" value={stats.upcoming} hint="Across all tours" icon={<CalendarDotsIcon />} tone="neutral" />
        <StatCard
          label="Live without dates"
          value={stats.liveWithoutDates}
          hint={stats.liveWithoutDates ? 'Visitors see no departures to book' : 'Every live tour has dates'}
          icon={<CalendarPlusIcon />}
          tone={stats.liveWithoutDates ? 'warning' : 'neutral'}
        />
      </div>

      <LayerCard className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-kumo-line p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SearchInput value={state.q} onChange={onSearch} placeholder="Search title, slug, country or guide" className="sm:w-96" />
          </div>
          <ListToolbar activeFilters={activeFilters} onClear={clearFilters}>
            <span className="hidden items-center gap-1 text-sm text-kumo-subtle sm:inline-flex">
              <FunnelSimpleIcon /> Filter
            </span>
            <FilterSelect
              label="Status"
              allLabel="Live & drafts"
              value={state.status}
              options={[
                { value: 'live', label: 'Live' },
                { value: 'draft', label: 'Drafts' },
              ]}
              onChange={(status) => setState({ status })}
            />
            <FilterSelect label="Country" allLabel="All countries" value={state.country} options={countries} onChange={(country) => setState({ country })} />
            <FilterSelect
              label="Difficulty"
              allLabel="Any difficulty"
              value={state.difficulty}
              options={Object.entries(DIFFICULTY).map(([value, d]) => ({ value, label: d.label }))}
              onChange={(difficulty) => setState({ difficulty })}
            />
            <FilterSelect
              label="Type"
              allLabel="Guided & self-guided"
              value={state.type}
              options={[
                { value: 'GUIDED', label: 'Guided' },
                { value: 'SELF_GUIDED', label: 'Self-guided' },
              ]}
              onChange={(type) => setState({ type })}
            />
            <FilterSelect
              label="Flagship"
              allLabel="All tours"
              value={state.flagship}
              options={[{ value: 'yes', label: 'Flagship only' }]}
              onChange={(flagship) => setState({ flagship })}
            />
          </ListToolbar>
        </div>

        {filtered.length === 0 ? (
          <Empty
            size="sm"
            className="py-12"
            icon={<FunnelSimpleIcon size={32} className="text-kumo-inactive" />}
            title="No tours match"
            description="Try removing a filter or changing the search."
            contents={<Button onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[920px]">
              <Table.Header>
                <Table.Row>
                  <SortableHead label="Tour" column="title" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Country" column="country" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Days" column="days" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                  <SortableHead label="Difficulty" column="difficulty" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="From" column="price" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                  <SortableHead label="Departures" column="departures" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                  <SortableHead label="Live" column="status" sort={sortKey} dir={dir} onSort={onSort} />
                  <Table.Head className="w-12">
                    <span className="sr-only">Actions</span>
                  </Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {pageRows.map((t) => {
                  const diff = DIFFICULTY[t.difficulty];
                  const blockDelete = t.departureCount > 0 || t.bookingCount > 0;
                  return (
                    <Table.Row key={t.id}>
                      <Table.Cell className="max-w-96">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-14 shrink-0 overflow-hidden rounded-md bg-kumo-tint">
                            {t.featuredImageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={t.featuredImageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-kumo-inactive">
                                <MountainsIcon />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {t.isFlagship && (
                                <Tooltip content="Flagship tour">
                                  <StarIcon weight="fill" className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Flagship" />
                                </Tooltip>
                              )}
                              <NextLink href={`/admin/tours/${t.id}/edit`} className="truncate font-medium text-kumo-strong hover:underline">
                                {t.title}
                              </NextLink>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-kumo-subtle">
                              <span className="truncate font-mono">/{t.slug}</span>
                              {t.tourType && <span className="shrink-0">· {TYPE_LABEL[t.tourType]}</span>}
                            </div>
                          </div>
                        </div>
                      </Table.Cell>
                      <Table.Cell>{t.country ?? <span className="text-kumo-subtle">—</span>}</Table.Cell>
                      <Table.Cell className="text-right tabular-nums">{t.durationDays}</Table.Cell>
                      <Table.Cell>
                        {diff ? <Badge variant={diff.variant}>{diff.label}</Badge> : <span className="text-kumo-subtle">{t.difficulty}</span>}
                      </Table.Cell>
                      <Table.Cell className="text-right font-medium tabular-nums text-kumo-strong">{formatEur(t.priceEur)}</Table.Cell>
                      <Table.Cell className="text-right tabular-nums">
                        <NextLink href={`/admin/departures?tour=${t.id}`} className={cn('hover:underline', t.published && t.upcomingDepartureCount === 0 && 'text-kumo-warning')}>
                          {t.upcomingDepartureCount}
                          <span className="text-kumo-subtle"> / {t.departureCount}</span>
                        </NextLink>
                      </Table.Cell>
                      <Table.Cell>
                        <Switch
                          size="sm"
                          checked={t.published}
                          disabled={pendingIds.has(t.id)}
                          transitioning={pendingIds.has(t.id)}
                          onClick={() => togglePublished(t)}
                          aria-label={t.published ? `Unpublish ${t.title}` : `Publish ${t.title}`}
                          label={<span className="text-sm text-kumo-subtle">{t.published ? 'Live' : 'Draft'}</span>}
                        />
                      </Table.Cell>
                      <Table.Cell>
                        <DropdownMenu>
                          <DropdownMenu.Trigger
                            render={
                              <Button variant="ghost" size="sm" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label={`Actions for ${t.title}`} />
                            }
                          />
                          <DropdownMenu.Content align="end">
                            <DropdownMenu.Item icon={PencilSimpleIcon} onClick={() => router.push(`/admin/tours/${t.id}/edit`)}>
                              Edit tour
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={CalendarPlusIcon} onClick={() => router.push(`/admin/departures/new?tourId=${t.id}`)}>
                              Add departure
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={CalendarDotsIcon} onClick={() => router.push(`/admin/departures?tour=${t.id}`)}>
                              View departures
                            </DropdownMenu.Item>
                            {t.published ? (
                              <DropdownMenu.Item icon={ArrowSquareOutIcon} onClick={() => window.open(`/tours/${t.slug}`, '_blank', 'noopener')}>
                                View on site
                              </DropdownMenu.Item>
                            ) : (
                              <DropdownMenu.Item icon={ArrowSquareOutIcon} disabled>
                                Not on site (draft)
                              </DropdownMenu.Item>
                            )}
                            <DropdownMenu.Separator />
                            <DropdownMenu.Item icon={TrashIcon} variant="danger" disabled={blockDelete} onClick={() => setToDelete(t)}>
                              {blockDelete ? 'Has departures — can’t delete' : 'Delete…'}
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu>
                      </Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table>
          </div>
        )}

        <ListPagination
          page={page}
          perPage={perPage}
          total={filtered.length}
          onPage={(p) => setState({ page: p })}
          onPerPage={(size) => setState({ size })}
          noun="tours"
        />
      </LayerCard>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Delete this tour?"
        description={toDelete ? `“${toDelete.title}” and its day-by-day stages will be permanently removed. This can't be undone.` : ''}
        confirmLabel="Delete tour"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
