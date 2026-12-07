'use client';

import NextLink from 'next/link';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge, Button, DropdownMenu, Empty, LayerCard, Table } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  CopyIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  FunnelSimpleIcon,
  NewspaperIcon,
  PencilSimpleIcon,
  PlusIcon,
  RepeatIcon,
  TicketIcon,
  TrashIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { deleteCustomer } from '@/lib/actions/customers';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useUrlState } from '@/components/admin/list/use-url-state';
import { clampPage, matchesSearch, sortRows, type SortDir, type SortValue } from '@/components/admin/list/sorting';
import { FilterSelect, ListPagination, ListToolbar, SearchInput, SortableHead, StatCard } from '@/components/admin/list/list-parts';
import { formatDate, formatEur } from '@/components/admin/list/format';
import { downloadCsv } from '@/components/admin/list/csv';
import { CustomerDialog, type CustomerFormValues } from './customer-dialog';

export type CustomerRow = CustomerFormValues & {
  id: number;
  name: string;
  bookingCount: number;
  spent: number;
  lastBooking: string;
  createdAt: string;
};

const DEFAULTS = { q: '', country: '', bookings: '', consent: '', sort: 'created', dir: 'desc', page: 1, size: 25 };

const SORTERS: Record<string, (c: CustomerRow) => SortValue> = {
  name: (c) => c.name,
  email: (c) => c.email,
  country: (c) => c.country,
  bookings: (c) => c.bookingCount,
  spent: (c) => c.spent,
  last: (c) => c.lastBooking,
  created: (c) => c.createdAt,
};

const BOOKING_FILTER = [
  { value: 'none', label: 'No bookings yet' },
  { value: 'one', label: 'One booking' },
  { value: 'repeat', label: 'Repeat (2+)' },
];
const CONSENT_FILTER = [
  { value: 'yes', label: 'Newsletter: yes' },
  { value: 'no', label: 'Newsletter: no' },
];

export function CustomersList({ rows, today }: { rows: CustomerRow[]; today: string }) {
  const router = useRouter();
  const [state, setState] = useUrlState(DEFAULTS);
  const [editing, setEditing] = useState<CustomerRow | null | 'new'>(null);
  const [toDelete, setToDelete] = useState<CustomerRow | null>(null);
  const [deleting, startDelete] = useTransition();

  const dir: SortDir = state.dir === 'asc' ? 'asc' : 'desc';
  const sortKey = SORTERS[state.sort] ? state.sort : 'created';
  const perPage = [10, 25, 50].includes(state.size) ? state.size : 25;
  const bookingsFilter = BOOKING_FILTER.some((o) => o.value === state.bookings) ? state.bookings : '';
  const consent = CONSENT_FILTER.some((o) => o.value === state.consent) ? state.consent : '';

  const countries = useMemo(
    () =>
      [...new Set(rows.map((c) => c.country).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
        .map((c) => ({ value: c, label: c })),
    [rows]
  );

  const stats = useMemo(
    () => ({
      total: rows.length,
      repeat: rows.filter((c) => c.bookingCount >= 2).length,
      subscribers: rows.filter((c) => c.marketingConsent).length,
      spent: rows.reduce((s, c) => s + c.spent, 0),
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    const list = rows.filter((c) => {
      if (state.country && c.country !== state.country) return false;
      if (bookingsFilter === 'none' && c.bookingCount !== 0) return false;
      if (bookingsFilter === 'one' && c.bookingCount !== 1) return false;
      if (bookingsFilter === 'repeat' && c.bookingCount < 2) return false;
      if (consent === 'yes' && !c.marketingConsent) return false;
      if (consent === 'no' && c.marketingConsent) return false;
      return matchesSearch(state.q, c.name, c.email, c.phone, c.country);
    });
    return sortRows(list, SORTERS[sortKey], dir);
  }, [rows, state.country, bookingsFilter, consent, state.q, sortKey, dir]);

  const page = clampPage(state.page, filtered.length, perPage);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);
  const activeFilters = [state.q, state.country, bookingsFilter, consent].filter(Boolean).length;
  const clearFilters = useCallback(() => setState({ q: '', country: '', bookings: '', consent: '' }), [setState]);
  const onSearch = useCallback((q: string) => setState({ q }), [setState]);
  const onSort = (sort: string, d: SortDir) => setState({ sort, dir: d });

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    startDelete(async () => {
      const res = await deleteCustomer(target.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Deleted ${target.name}`);
      setToDelete(null);
      router.refresh();
    });
  }

  function exportCsv() {
    downloadCsv(
      `customers-${today}.csv`,
      ['First name', 'Last name', 'Email', 'Phone', 'Country', 'Bookings', 'Paid EUR', 'Last booking', 'Newsletter', 'Customer since'],
      filtered.map((c) => [c.firstName, c.lastName, c.email, c.phone, c.country, c.bookingCount, c.spent, c.lastBooking, c.marketingConsent ? 'yes' : 'no', c.createdAt])
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Customers</h1>
          <p className="mt-1 text-kumo-subtle">Everyone who has booked or been added by the team.</p>
        </div>
        <Button variant="primary" icon={<PlusIcon weight="bold" />} onClick={() => setEditing('new')}>
          New customer
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Customers" value={stats.total} icon={<UsersThreeIcon />} />
        <StatCard label="Repeat customers" value={stats.repeat} hint="Two or more bookings" icon={<RepeatIcon />} tone="info" />
        <StatCard label="Newsletter" value={stats.subscribers} hint="Agreed to emails" icon={<NewspaperIcon />} tone="neutral" />
        <StatCard label="Paid to date" value={formatEur(stats.spent)} hint="Excludes cancelled bookings" icon={<TicketIcon />} tone="neutral" />
      </div>

      {rows.length === 0 ? (
        <LayerCard>
          <LayerCard.Primary>
            <Empty
              icon={<UsersThreeIcon size={48} className="text-kumo-inactive" />}
              title="No customers yet"
              description="Customers are added automatically when someone books."
              contents={
                <Button variant="primary" onClick={() => setEditing('new')}>
                  New customer
                </Button>
              }
            />
          </LayerCard.Primary>
        </LayerCard>
      ) : (
        <LayerCard className="overflow-hidden p-0">
          <div className="flex flex-col gap-3 border-b border-kumo-line p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SearchInput value={state.q} onChange={onSearch} placeholder="Search name, email, phone" className="flex-1 sm:max-w-80" />
              <div className="flex gap-2">
                <Button variant="secondary" icon={<DownloadSimpleIcon />} onClick={exportCsv} disabled={filtered.length === 0}>
                  CSV
                </Button>
                <Button variant="secondary" icon={<NewspaperIcon />} onClick={() => (window.location.href = '/admin/customers/export')}>
                  <span className="hidden sm:inline">Newsletter list</span>
                </Button>
              </div>
            </div>
            <ListToolbar activeFilters={activeFilters} onClear={clearFilters}>
              <span className="hidden items-center gap-1 text-sm text-kumo-subtle sm:inline-flex">
                <FunnelSimpleIcon /> Filter
              </span>
              <FilterSelect label="Country" allLabel="Any country" value={state.country} options={countries} onChange={(country) => setState({ country })} />
              <FilterSelect label="Bookings" allLabel="Any bookings" value={bookingsFilter} options={BOOKING_FILTER} onChange={(b) => setState({ bookings: b })} />
              <FilterSelect label="Newsletter" allLabel="Newsletter: any" value={consent} options={CONSENT_FILTER} onChange={(c) => setState({ consent: c })} />
            </ListToolbar>
          </div>

          {filtered.length === 0 ? (
            <Empty
              size="sm"
              className="py-12"
              icon={<FunnelSimpleIcon size={32} className="text-kumo-inactive" />}
              title="No customers match"
              description="Try removing a filter or changing the search."
              contents={<Button onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table className="min-w-[860px]">
                <Table.Header>
                  <Table.Row>
                    <SortableHead label="Name" column="name" sort={sortKey} dir={dir} onSort={onSort} />
                    <SortableHead label="Contact" column="email" sort={sortKey} dir={dir} onSort={onSort} />
                    <SortableHead label="Country" column="country" sort={sortKey} dir={dir} onSort={onSort} />
                    <SortableHead label="Bookings" column="bookings" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                    <SortableHead label="Paid" column="spent" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                    <SortableHead label="Last booking" column="last" sort={sortKey} dir={dir} onSort={onSort} />
                    <Table.Head className="w-12">
                      <span className="sr-only">Actions</span>
                    </Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {pageRows.map((c) => (
                    <Table.Row key={c.id}>
                      <Table.Cell className="max-w-56">
                        <NextLink href={`/admin/customers/${c.id}`} className="block truncate font-medium text-kumo-strong hover:underline">
                          {c.name}
                        </NextLink>
                        <span className="text-xs text-kumo-subtle">Since {formatDate(c.createdAt)}</span>
                        {c.marketingConsent && (
                          <Badge variant="teal" className="ml-1.5 align-middle">
                            Newsletter
                          </Badge>
                        )}
                      </Table.Cell>
                      <Table.Cell className="max-w-64">
                        <a href={`mailto:${c.email}`} className="block truncate text-kumo-link hover:underline">
                          {c.email}
                        </a>
                        <span className="text-xs text-kumo-subtle">{c.phone || '—'}</span>
                      </Table.Cell>
                      <Table.Cell>{c.country || <span className="text-kumo-subtle">—</span>}</Table.Cell>
                      <Table.Cell className="text-right tabular-nums">{c.bookingCount}</Table.Cell>
                      <Table.Cell className="text-right tabular-nums">{c.spent ? formatEur(c.spent) : <span className="text-kumo-subtle">—</span>}</Table.Cell>
                      <Table.Cell className="whitespace-nowrap">{c.lastBooking ? formatDate(c.lastBooking) : <span className="text-kumo-subtle">Never</span>}</Table.Cell>
                      <Table.Cell>
                        <DropdownMenu>
                          <DropdownMenu.Trigger
                            render={<Button variant="ghost" size="sm" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label={`Actions for ${c.name}`} />}
                          />
                          <DropdownMenu.Content align="end">
                            <DropdownMenu.Item icon={ArrowSquareOutIcon} onClick={() => router.push(`/admin/customers/${c.id}`)}>
                              Open profile
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={PencilSimpleIcon} onClick={() => setEditing(c)}>
                              Edit…
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={EnvelopeSimpleIcon} onClick={() => (window.location.href = `mailto:${c.email}`)}>
                              Write email
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={CopyIcon} onClick={() => navigator.clipboard.writeText(c.email).then(() => toast.success('Email address copied'))}>
                              Copy email address
                            </DropdownMenu.Item>
                            <DropdownMenu.Separator />
                            <DropdownMenu.Item icon={TrashIcon} variant="danger" disabled={c.bookingCount > 0} onClick={() => setToDelete(c)}>
                              {c.bookingCount > 0 ? 'Has bookings — can’t delete' : 'Delete…'}
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
          )}

          <ListPagination page={page} perPage={perPage} total={filtered.length} onPage={(p) => setState({ page: p })} onPerPage={(size) => setState({ size })} noun="customers" />
        </LayerCard>
      )}

      <CustomerDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} initial={editing === 'new' ? null : editing} />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? 'customer'}?`}
        description="Their contact details and notes will be removed. This can't be undone."
        confirmLabel="Delete customer"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
