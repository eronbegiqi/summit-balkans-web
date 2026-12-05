'use client';

import NextLink from 'next/link';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge, Button, DropdownMenu, Empty, LayerCard, Meter, Table, Tabs, cn } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  CalendarCheckIcon,
  CalendarDotsIcon,
  DotsThreeIcon,
  FunnelSimpleIcon,
  PencilSimpleIcon,
  TrashIcon,
  UsersThreeIcon,
  WarningIcon,
} from '@phosphor-icons/react';
import { deleteDeparture } from '@/lib/actions/departures';
import { dotVariant } from '@/components/admin/booking/booking-meta';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useUrlState } from '@/components/admin/list/use-url-state';
import { clampPage, matchesSearch, sortRows, type SortDir, type SortValue } from '@/components/admin/list/sorting';
import { FilterSelect, ListPagination, ListToolbar, SearchInput, SortableHead, StatCard } from '@/components/admin/list/list-parts';
import { dayCount, formatDate, formatDateRange, formatMonth } from '@/components/admin/list/format';

export type DepartureRow = {
  id: number;
  tourId: number;
  tourTitle: string;
  tourSlug: string | null;
  tourPublished: boolean;
  startDate: string;
  endDate: string;
  capacity: number;
  booked: number;
  spotsLeft: number;
  guideId: number | null;
  guideName: string | null;
  status: string;
  expired: boolean;
  priceEur: string | null;
  language: string | null;
};

type View = 'upcoming' | 'past' | 'all';

const DEFAULTS = {
  view: 'upcoming',
  q: '',
  tour: '',
  status: '',
  guide: '',
  month: '',
  sort: 'date',
  dir: 'asc',
  page: 1,
  size: 25,
};

const STATUS_META: Record<string, { label: string; variant: 'green' | 'orange' | 'red' | 'neutral' }> = {
  AVAILABLE: { label: 'Available', variant: 'green' },
  LIMITED: { label: 'Limited', variant: 'orange' },
  SOLD_OUT: { label: 'Sold out', variant: 'red' },
  CANCELLED: { label: 'Cancelled', variant: 'neutral' },
  EXPIRED: { label: 'Completed', variant: 'neutral' },
};

const effectiveStatus = (d: DepartureRow) => (d.expired && d.status !== 'CANCELLED' ? 'EXPIRED' : d.status);

const SORTERS: Record<string, (d: DepartureRow) => SortValue> = {
  date: (d) => d.startDate,
  tour: (d) => d.tourTitle,
  booked: (d) => (d.capacity ? d.booked / d.capacity : 0),
  spots: (d) => d.spotsLeft,
  guide: (d) => d.guideName,
  status: (d) => STATUS_META[effectiveStatus(d)]?.label,
};

export function DeparturesList({ rows, today }: { rows: DepartureRow[]; today: string }) {
  const router = useRouter();
  const [state, setState] = useUrlState(DEFAULTS);
  const [toDelete, setToDelete] = useState<DepartureRow | null>(null);
  const [deleting, startDelete] = useTransition();

  const view = (['upcoming', 'past', 'all'].includes(state.view) ? state.view : 'upcoming') as View;
  const dir: SortDir = state.dir === 'desc' ? 'desc' : 'asc';
  const sortKey = SORTERS[state.sort] ? state.sort : 'date';
  const perPage = [10, 25, 50].includes(state.size) ? state.size : 25;
  // An unknown status in the URL shows as "Any status", so it must not filter either.
  const status = STATUS_META[state.status] ? state.status : '';

  /* ── Filter options come from the data itself ── */
  const options = useMemo(() => {
    const tours = new Map<string, string>();
    const guides = new Map<string, string>();
    const months = new Set<string>();
    for (const d of rows) {
      tours.set(String(d.tourId), d.tourTitle);
      if (d.guideId) guides.set(String(d.guideId), d.guideName ?? `Guide #${d.guideId}`);
      if (d.startDate) months.add(d.startDate.slice(0, 7));
    }
    const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
    return {
      tours: [...tours].map(([value, label]) => ({ value, label })).sort(byLabel),
      guides: [{ value: 'none', label: 'No guide assigned' }, ...[...guides].map(([value, label]) => ({ value, label })).sort(byLabel)],
      months: [...months].sort().map((m) => ({ value: m, label: formatMonth(m) })),
    };
  }, [rows]);

  /* ── Summary across all upcoming, non-cancelled departures ── */
  const stats = useMemo(() => {
    const active = rows.filter((d) => !d.expired && d.status !== 'CANCELLED');
    const seats = active.reduce((s, d) => s + d.capacity, 0);
    const booked = active.reduce((s, d) => s + d.booked, 0);
    const next = [...active].filter((d) => d.startDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    const nearlyFull = active.filter((d) => d.spotsLeft <= 3).length;
    const unguided = active.filter((d) => !d.guideId).length;
    return { count: active.length, seats, booked, next, nearlyFull, unguided };
  }, [rows, today]);

  /* ── Filter → sort → paginate ── */
  const filtered = useMemo(() => {
    const list = rows.filter((d) => {
      if (view === 'upcoming' && d.expired) return false;
      if (view === 'past' && !d.expired) return false;
      if (state.tour && String(d.tourId) !== state.tour) return false;
      if (status && effectiveStatus(d) !== status) return false;
      if (state.guide === 'none' ? d.guideId !== null : state.guide && String(d.guideId) !== state.guide) return false;
      if (state.month && !d.startDate.startsWith(state.month)) return false;
      return matchesSearch(state.q, d.tourTitle, d.guideName, d.language, `#${d.id}`);
    });
    return sortRows(list, SORTERS[sortKey], dir);
  }, [rows, view, state.tour, status, state.guide, state.month, state.q, sortKey, dir]);

  const page = clampPage(state.page, filtered.length, perPage);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);

  const activeFilters = [state.q, state.tour, status, state.guide, state.month].filter(Boolean).length;
  const clearFilters = useCallback(() => setState({ q: '', tour: '', status: '', guide: '', month: '' }), [setState]);
  const onSearch = useCallback((q: string) => setState({ q }), [setState]);

  const viewCounts = useMemo(
    () => ({
      upcoming: rows.filter((d) => !d.expired).length,
      past: rows.filter((d) => d.expired).length,
      all: rows.length,
    }),
    [rows]
  );

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    startDelete(async () => {
      try {
        await deleteDeparture(target.id, { redirect: false });
        toast.success(`Deleted ${target.tourTitle} · ${formatDate(target.startDate)}`);
        setToDelete(null);
        router.refresh();
      } catch {
        toast.error('Could not delete this departure. Check your connection and try again.');
      }
    });
  }

  if (rows.length === 0) {
    return (
      <LayerCard>
        <LayerCard.Primary>
          <Empty
            icon={<CalendarDotsIcon size={48} className="text-kumo-inactive" />}
            title="No departures yet"
            description="Schedule the first date for one of your tours."
            contents={
              <Button variant="primary" onClick={() => router.push('/admin/departures/new')}>
                New departure
              </Button>
            }
          />
        </LayerCard.Primary>
      </LayerCard>
    );
  }

  const fillPct = stats.seats ? Math.round((stats.booked / stats.seats) * 100) : 0;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Upcoming departures" value={stats.count} hint="Not cancelled or completed" icon={<CalendarDotsIcon />} />
        <StatCard
          label="Seats booked"
          value={`${stats.booked} / ${stats.seats}`}
          hint={`${fillPct}% of upcoming capacity`}
          icon={<UsersThreeIcon />}
          tone="info"
        />
        <StatCard
          label="Next departure"
          value={stats.next ? formatDate(stats.next.startDate) : '—'}
          hint={stats.next?.tourTitle ?? 'Nothing scheduled'}
          icon={<CalendarCheckIcon />}
          tone="neutral"
        />
        <StatCard
          label="Need attention"
          value={stats.nearlyFull + stats.unguided}
          hint={`${stats.nearlyFull} nearly full · ${stats.unguided} without a guide`}
          icon={<WarningIcon />}
          tone="warning"
        />
      </div>

      <LayerCard className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-kumo-line p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              variant="segmented"
              value={view}
              onValueChange={(v) => setState({ view: v, dir: v === 'past' ? 'desc' : 'asc', sort: 'date' })}
              tabs={[
                { value: 'upcoming', label: `Upcoming (${viewCounts.upcoming})` },
                { value: 'past', label: `Past (${viewCounts.past})` },
                { value: 'all', label: `All (${viewCounts.all})` },
              ]}
            />
            <SearchInput value={state.q} onChange={onSearch} placeholder="Search tour, guide or #id" />
          </div>
          <ListToolbar activeFilters={activeFilters} onClear={clearFilters}>
            <span className="hidden items-center gap-1 text-sm text-kumo-subtle sm:inline-flex">
              <FunnelSimpleIcon /> Filter
            </span>
            <FilterSelect label="Tour" allLabel="All tours" value={state.tour} options={options.tours} onChange={(tour) => setState({ tour })} className="sm:max-w-64" />
            <FilterSelect
              label="Status"
              allLabel="Any status"
              value={state.status}
              options={Object.entries(STATUS_META).map(([value, m]) => ({ value, label: m.label }))}
              onChange={(status) => setState({ status })}
            />
            <FilterSelect label="Guide" allLabel="Any guide" value={state.guide} options={options.guides} onChange={(guide) => setState({ guide })} />
            <FilterSelect label="Month" allLabel="Any month" value={state.month} options={options.months} onChange={(month) => setState({ month })} />
          </ListToolbar>
        </div>

        {filtered.length === 0 ? (
          <Empty
            size="sm"
            className="py-12"
            icon={<FunnelSimpleIcon size={32} className="text-kumo-inactive" />}
            title="No departures match"
            description={activeFilters ? 'Try removing a filter or changing the search.' : `There are no ${view} departures.`}
            contents={activeFilters ? <Button onClick={clearFilters}>Clear filters</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[860px]">
              <Table.Header>
                <Table.Row>
                  <SortableHead label="Tour" column="tour" sort={sortKey} dir={dir} onSort={(sort, d) => setState({ sort, dir: d })} />
                  <SortableHead label="Dates" column="date" sort={sortKey} dir={dir} onSort={(sort, d) => setState({ sort, dir: d })} />
                  <SortableHead label="Booked" column="booked" sort={sortKey} dir={dir} onSort={(sort, d) => setState({ sort, dir: d })} className="w-44" />
                  <SortableHead label="Spots left" column="spots" sort={sortKey} dir={dir} onSort={(sort, d) => setState({ sort, dir: d })} align="right" />
                  <SortableHead label="Guide" column="guide" sort={sortKey} dir={dir} onSort={(sort, d) => setState({ sort, dir: d })} />
                  <SortableHead label="Status" column="status" sort={sortKey} dir={dir} onSort={(sort, d) => setState({ sort, dir: d })} />
                  <Table.Head className="w-12">
                    <span className="sr-only">Actions</span>
                  </Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {pageRows.map((d) => {
                  const status = effectiveStatus(d);
                  const meta = STATUS_META[status] ?? { label: status, variant: 'neutral' as const };
                  const pct = d.capacity ? Math.min(100, Math.round((d.booked / d.capacity) * 100)) : 0;
                  return (
                    <Table.Row key={d.id} className={cn((d.expired || d.status === 'CANCELLED') && 'text-kumo-subtle')}>
                      <Table.Cell className="max-w-72">
                        <NextLink href={`/admin/departures/${d.id}`} className="block truncate font-medium text-kumo-strong hover:underline">
                          {d.tourTitle}
                        </NextLink>
                        <span className="text-xs text-kumo-subtle">
                          #{d.id}
                          {d.language && d.language !== 'English' ? ` · ${d.language}` : ''}
                        </span>
                      </Table.Cell>
                      <Table.Cell className="whitespace-nowrap">
                        <div className="tabular-nums text-kumo-default">{formatDateRange(d.startDate, d.endDate)}</div>
                        <span className="text-xs text-kumo-subtle">{dayCount(d.startDate, d.endDate)} days</span>
                      </Table.Cell>
                      <Table.Cell>
                        <Meter
                          label={`${d.booked} of ${d.capacity}`}
                          value={pct}
                          showValue={false}
                          indicatorClassName={cn(
                            pct >= 100 ? 'from-kumo-danger via-kumo-danger to-kumo-danger' : pct >= 75 ? 'from-kumo-warning via-kumo-warning to-kumo-warning' : 'from-kumo-brand via-kumo-brand to-kumo-brand'
                          )}
                        />
                      </Table.Cell>
                      <Table.Cell className="text-right tabular-nums">
                        <span
                          className={cn(
                            'font-semibold',
                            d.expired || d.status === 'CANCELLED' ? 'text-kumo-subtle' : d.spotsLeft === 0 ? 'text-kumo-danger' : d.spotsLeft <= 3 ? 'text-kumo-warning' : 'text-kumo-success'
                          )}
                        >
                          {d.spotsLeft}
                        </span>
                      </Table.Cell>
                      <Table.Cell>
                        {d.guideName ?? <span className="text-kumo-subtle italic">Unassigned</span>}
                      </Table.Cell>
                      <Table.Cell>
                        <Badge variant={dotVariant(meta.variant)} appearance="dot">
                          {meta.label}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <DropdownMenu>
                          <DropdownMenu.Trigger
                            render={
                              <Button variant="ghost" size="sm" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label={`Actions for departure #${d.id}`} />
                            }
                          />
                          <DropdownMenu.Content align="end">
                            <DropdownMenu.Item icon={PencilSimpleIcon} onClick={() => router.push(`/admin/departures/${d.id}`)}>
                              Edit departure
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={PencilSimpleIcon} onClick={() => router.push(`/admin/tours/${d.tourId}/edit`)}>
                              Edit tour
                            </DropdownMenu.Item>
                            {d.tourSlug && d.tourPublished && (
                              <DropdownMenu.Item icon={ArrowSquareOutIcon} onClick={() => window.open(`/tours/${d.tourSlug}`, '_blank', 'noopener')}>
                                View tour on site
                              </DropdownMenu.Item>
                            )}
                            <DropdownMenu.Separator />
                            <DropdownMenu.Item
                              icon={TrashIcon}
                              variant="danger"
                              disabled={d.booked > 0}
                              onClick={() => setToDelete(d)}
                            >
                              {d.booked > 0 ? 'Has bookings — can’t delete' : 'Delete…'}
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
          noun="departures"
        />
      </LayerCard>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Delete this departure?"
        description={
          toDelete
            ? `${toDelete.tourTitle}, ${formatDateRange(toDelete.startDate, toDelete.endDate)} will be removed from the site. This can't be undone.`
            : ''
        }
        confirmLabel="Delete departure"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
