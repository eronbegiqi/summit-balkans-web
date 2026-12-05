'use client';

import NextLink from 'next/link';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge, Button, DropdownMenu, Empty, LayerCard, Select, Table, Tabs, cn } from '@cloudflare/kumo';
import {
  AirplaneTakeoffIcon,
  ArrowSquareOutIcon,
  CopyIcon,
  CurrencyEurIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  FunnelSimpleIcon,
  ReceiptIcon,
  SparkleIcon,
  TicketIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { deleteBooking, updateBookingStatus } from '@/lib/actions/bookings';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useUrlState } from '@/components/admin/list/use-url-state';
import { clampPage, matchesSearch, sortRows, type SortDir, type SortValue } from '@/components/admin/list/sorting';
import { FilterSelect, ListPagination, ListToolbar, SearchInput, SortableHead, StatCard } from '@/components/admin/list/list-parts';
import { formatDate, formatDateRange, formatEur, formatMonth } from '@/components/admin/list/format';
import { downloadCsv } from '@/components/admin/list/csv';
import { BOOKING_SOURCE, BOOKING_STATUS, PAYMENT_STATUS, isClosed, paymentOptions, sourceOptions, statusOptions, dotVariant } from '@/components/admin/booking/booking-meta';
import { EmailDialog, type EmailTemplate } from '@/components/admin/booking/email-dialog';
import { PaymentDialog } from '@/components/admin/booking/payment-dialog';

export type BookingRow = {
  id: number;
  ref: string;
  customerId: number;
  name: string;
  email: string;
  phone: string | null;
  tourId: number;
  tourTitle: string;
  departureId: number | null;
  start: string;
  end: string;
  adults: number;
  children: number;
  total: number;
  paid: number;
  balance: number;
  paymentStatus: string;
  status: string;
  source: string;
  createdAt: string;
};

const VIEWS = ['all', 'new', 'unpaid', 'soon', 'cancelled'] as const;
type View = (typeof VIEWS)[number];

const DEFAULTS = {
  view: 'all',
  q: '',
  tour: '',
  status: '',
  payment: '',
  source: '',
  month: '',
  sort: 'created',
  dir: 'desc',
  page: 1,
  size: 25,
};

const SORTERS: Record<string, (b: BookingRow) => SortValue> = {
  ref: (b) => b.ref,
  customer: (b) => b.name,
  tour: (b) => b.tourTitle,
  start: (b) => b.start,
  total: (b) => b.total,
  balance: (b) => b.balance,
  status: (b) => BOOKING_STATUS[b.status]?.label ?? b.status,
  created: (b) => b.createdAt,
};

const DAY = 86_400_000;
function daysUntil(ymd: string, today: string) {
  if (!ymd) return null;
  return Math.round((Date.parse(`${ymd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
}

export function BookingsList({ rows, today }: { rows: BookingRow[]; today: string }) {
  const router = useRouter();
  const [state, setState] = useUrlState(DEFAULTS);
  const [statusOverride, setStatusOverride] = useState<Record<number, string>>({});
  const [, startStatus] = useTransition();
  const [toDelete, setToDelete] = useState<BookingRow | null>(null);
  const [deleting, startDelete] = useTransition();
  const [emailFor, setEmailFor] = useState<{ row: BookingRow; template: EmailTemplate } | null>(null);
  const [payFor, setPayFor] = useState<BookingRow | null>(null);

  const view = (VIEWS as readonly string[]).includes(state.view) ? (state.view as View) : 'all';
  const dir: SortDir = state.dir === 'asc' ? 'asc' : 'desc';
  const sortKey = SORTERS[state.sort] ? state.sort : 'created';
  const perPage = [10, 25, 50].includes(state.size) ? state.size : 25;
  const status = BOOKING_STATUS[state.status] ? state.status : '';
  const payment = PAYMENT_STATUS[state.payment] ? state.payment : '';
  const source = BOOKING_SOURCE[state.source] ? state.source : '';

  const data = useMemo(
    () => rows.map((b) => (statusOverride[b.id] ? { ...b, status: statusOverride[b.id] } : b)),
    [rows, statusOverride]
  );

  const inView = useCallback(
    (b: BookingRow, v: View) => {
      switch (v) {
        case 'new':
          return b.status === 'NEW';
        case 'unpaid':
          return !isClosed(b.status) && b.balance > 0;
        case 'soon': {
          const d = daysUntil(b.start, today);
          return !isClosed(b.status) && d !== null && d >= 0 && d <= 30;
        }
        case 'cancelled':
          return isClosed(b.status);
        default:
          return true;
      }
    },
    [today]
  );

  const options = useMemo(() => {
    const tours = new Map<string, string>();
    const months = new Set<string>();
    for (const b of data) {
      tours.set(String(b.tourId), b.tourTitle);
      if (b.start) months.add(b.start.slice(0, 7));
    }
    return {
      tours: [...tours].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
      months: [...months].sort().map((m) => ({ value: m, label: formatMonth(m) })),
    };
  }, [data]);

  const stats = useMemo(() => {
    const active = data.filter((b) => !isClosed(b.status));
    return {
      fresh: data.filter((b) => b.status === 'NEW').length,
      owed: active.reduce((s, b) => s + b.balance, 0),
      owedCount: active.filter((b) => b.balance > 0).length,
      soon: data.filter((b) => inView(b, 'soon')).length,
      received: active.reduce((s, b) => s + b.paid, 0),
    };
  }, [data, inView]);

  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v, data.filter((b) => inView(b, v)).length])) as Record<View, number>, [data, inView]);

  const filtered = useMemo(() => {
    const list = data.filter((b) => {
      if (!inView(b, view)) return false;
      if (state.tour && String(b.tourId) !== state.tour) return false;
      if (status && b.status !== status) return false;
      if (payment && b.paymentStatus !== payment) return false;
      if (source && b.source !== source) return false;
      if (state.month && !b.start.startsWith(state.month)) return false;
      return matchesSearch(state.q, b.ref, b.name, b.email, b.phone, b.tourTitle);
    });
    return sortRows(list, SORTERS[sortKey], dir);
  }, [data, view, inView, state.tour, status, payment, source, state.month, state.q, sortKey, dir]);

  const page = clampPage(state.page, filtered.length, perPage);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);

  const activeFilters = [state.q, state.tour, status, payment, source, state.month].filter(Boolean).length;
  const clearFilters = useCallback(() => setState({ q: '', tour: '', status: '', payment: '', source: '', month: '' }), [setState]);
  const onSearch = useCallback((q: string) => setState({ q }), [setState]);
  const onSort = (sort: string, d: SortDir) => setState({ sort, dir: d });

  function changeStatus(b: BookingRow, next: string) {
    if (next === b.status) return;
    const previous = b.status;
    setStatusOverride((o) => ({ ...o, [b.id]: next }));
    startStatus(async () => {
      try {
        await updateBookingStatus(b.id, next as Parameters<typeof updateBookingStatus>[1]);
        toast.success(`${b.ref} is now ${BOOKING_STATUS[next]?.label ?? next}`);
        router.refresh();
      } catch {
        setStatusOverride((o) => ({ ...o, [b.id]: previous }));
        toast.error(`Could not update ${b.ref}. Try again.`);
      }
    });
  }

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    startDelete(async () => {
      try {
        await deleteBooking(target.id, { redirect: false });
        toast.success(`Deleted booking ${target.ref}`);
        setToDelete(null);
        router.refresh();
      } catch {
        toast.error('Could not delete this booking. Check your connection and try again.');
      }
    });
  }

  function exportCsv() {
    downloadCsv(
      `bookings-${today}.csv`,
      ['Reference', 'Customer', 'Email', 'Phone', 'Tour', 'Start', 'End', 'Adults', 'Children', 'Total EUR', 'Paid EUR', 'Balance EUR', 'Payment', 'Status', 'Source', 'Booked on'],
      filtered.map((b) => [
        b.ref,
        b.name,
        b.email,
        b.phone,
        b.tourTitle,
        b.start,
        b.end,
        b.adults,
        b.children,
        b.total,
        b.paid,
        b.balance,
        PAYMENT_STATUS[b.paymentStatus]?.label ?? b.paymentStatus,
        BOOKING_STATUS[b.status]?.label ?? b.status,
        BOOKING_SOURCE[b.source] ?? b.source,
        b.createdAt,
      ])
    );
  }

  if (rows.length === 0) {
    return (
      <LayerCard>
        <LayerCard.Primary>
          <Empty
            icon={<TicketIcon size={48} className="text-kumo-inactive" />}
            title="No bookings yet"
            description="Bookings from the website appear here. You can also add one by hand."
            contents={
              <Button variant="primary" onClick={() => router.push('/admin/bookings/new')}>
                New booking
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
        <button type="button" className="text-left" onClick={() => setState({ view: 'new' })}>
          <StatCard label="New, to confirm" value={stats.fresh} hint="Waiting for the team" icon={<SparkleIcon />} tone="info" />
        </button>
        <button type="button" className="text-left" onClick={() => setState({ view: 'unpaid', sort: 'start', dir: 'asc' })}>
          <StatCard label="Still owed" value={formatEur(stats.owed)} hint={`On ${stats.owedCount} active bookings`} icon={<CurrencyEurIcon />} tone="warning" />
        </button>
        <button type="button" className="text-left" onClick={() => setState({ view: 'soon', sort: 'start', dir: 'asc' })}>
          <StatCard label="Departing in 30 days" value={stats.soon} hint="Send pre-trip info" icon={<AirplaneTakeoffIcon />} />
        </button>
        <StatCard label="Received" value={formatEur(stats.received)} hint="Paid on active bookings" icon={<ReceiptIcon />} tone="neutral" />
      </div>

      <LayerCard className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-kumo-line p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-full overflow-x-auto">
              <Tabs
                variant="segmented"
                value={view}
                onValueChange={(v) => setState({ view: v })}
                tabs={[
                  { value: 'all', label: `All (${counts.all})` },
                  { value: 'new', label: `New (${counts.new})` },
                  { value: 'unpaid', label: `Owing (${counts.unpaid})` },
                  { value: 'soon', label: `Next 30 days (${counts.soon})` },
                  { value: 'cancelled', label: `Cancelled (${counts.cancelled})` },
                ]}
              />
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <SearchInput value={state.q} onChange={onSearch} placeholder="Search ref, name, email, phone" className="flex-1 sm:w-72" />
              <Button variant="secondary" icon={<DownloadSimpleIcon />} onClick={exportCsv} disabled={filtered.length === 0} aria-label="Export CSV">
                <span className="hidden sm:inline">CSV</span>
              </Button>
            </div>
          </div>
          <ListToolbar activeFilters={activeFilters} onClear={clearFilters}>
            <span className="hidden items-center gap-1 text-sm text-kumo-subtle sm:inline-flex">
              <FunnelSimpleIcon /> Filter
            </span>
            <FilterSelect label="Tour" allLabel="All tours" value={state.tour} options={options.tours} onChange={(tour) => setState({ tour })} className="sm:max-w-64" />
            <FilterSelect label="Status" allLabel="Any status" value={status} options={statusOptions} onChange={(s) => setState({ status: s })} />
            <FilterSelect label="Payment" allLabel="Any payment" value={payment} options={paymentOptions} onChange={(p) => setState({ payment: p })} />
            <FilterSelect label="Source" allLabel="Any source" value={source} options={sourceOptions} onChange={(s) => setState({ source: s })} />
            <FilterSelect label="Trip month" allLabel="Any month" value={state.month} options={options.months} onChange={(month) => setState({ month })} />
          </ListToolbar>
        </div>

        {filtered.length === 0 ? (
          <Empty
            size="sm"
            className="py-12"
            icon={<FunnelSimpleIcon size={32} className="text-kumo-inactive" />}
            title="No bookings match"
            description={activeFilters ? 'Try removing a filter or changing the search.' : 'Nothing in this view right now.'}
            contents={activeFilters ? <Button onClick={clearFilters}>Clear filters</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[980px]">
              <Table.Header>
                <Table.Row>
                  <SortableHead label="Booking" column="ref" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Customer" column="customer" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Tour & dates" column="start" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Total" column="total" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                  <SortableHead label="Owed" column="balance" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                  <SortableHead label="Status" column="status" sort={sortKey} dir={dir} onSort={onSort} className="w-40" />
                  <Table.Head className="w-12">
                    <span className="sr-only">Actions</span>
                  </Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {pageRows.map((b) => {
                  const pay = PAYMENT_STATUS[b.paymentStatus] ?? { label: b.paymentStatus, variant: 'neutral' as const };
                  const days = daysUntil(b.start, today);
                  const closed = isClosed(b.status);
                  return (
                    <Table.Row key={b.id} className={cn(closed && 'text-kumo-subtle')}>
                      <Table.Cell className="whitespace-nowrap">
                        <NextLink href={`/admin/bookings/${b.id}`} className="font-mono text-sm font-semibold text-kumo-link hover:underline">
                          {b.ref}
                        </NextLink>
                        <div className="text-xs text-kumo-subtle">Booked {formatDate(b.createdAt)}</div>
                      </Table.Cell>
                      <Table.Cell className="max-w-56">
                        <NextLink href={`/admin/customers/${b.customerId}`} className="block truncate font-medium text-kumo-strong hover:underline">
                          {b.name}
                        </NextLink>
                        <div className="truncate text-xs text-kumo-subtle">{b.email}</div>
                      </Table.Cell>
                      <Table.Cell className="max-w-72">
                        <div className="truncate text-kumo-default">{b.tourTitle}</div>
                        <div className="text-xs text-kumo-subtle">
                          {b.start ? formatDateRange(b.start, b.end) : <span className="italic">No date set</span>}
                          {!closed && days !== null && days >= 0 && days <= 30 && (
                            <span className="ml-1 font-medium text-kumo-warning">· in {days === 0 ? 'today' : `${days}d`}</span>
                          )}
                          {' · '}
                          {b.adults + b.children} pax
                        </div>
                      </Table.Cell>
                      <Table.Cell className="text-right tabular-nums">
                        <div className="font-medium text-kumo-default">{formatEur(b.total)}</div>
                        <Badge variant={dotVariant(pay.variant)} appearance="dot" className="mt-0.5">
                          {pay.label}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell className="text-right tabular-nums">
                        {closed || b.balance <= 0 ? (
                          <span className="text-kumo-subtle">—</span>
                        ) : (
                          <span className="font-semibold text-kumo-warning">{formatEur(b.balance)}</span>
                        )}
                      </Table.Cell>
                      <Table.Cell>
                        <Select
                          aria-label={`Status of ${b.ref}`}
                          size="sm"
                          value={b.status}
                          onValueChange={(v) => changeStatus(b, String(v))}
                          items={statusOptions}
                          className="w-36"
                        >
                          {statusOptions.map((o) => (
                            <Select.Option key={o.value} value={o.value}>
                              {o.label}
                            </Select.Option>
                          ))}
                        </Select>
                      </Table.Cell>
                      <Table.Cell>
                        <DropdownMenu>
                          <DropdownMenu.Trigger
                            render={<Button variant="ghost" size="sm" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label={`Actions for ${b.ref}`} />}
                          />
                          <DropdownMenu.Content align="end">
                            <DropdownMenu.Item icon={ArrowSquareOutIcon} onClick={() => router.push(`/admin/bookings/${b.id}`)}>
                              Open booking
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={EnvelopeSimpleIcon} onClick={() => setEmailFor({ row: b, template: b.status === 'NEW' ? 'confirmation' : b.balance > 0 ? 'payment_reminder' : 'pre_trip' })}>
                              Email customer…
                            </DropdownMenu.Item>
                            <DropdownMenu.Item icon={CurrencyEurIcon} disabled={closed} onClick={() => setPayFor(b)}>
                              Record payment…
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              icon={CopyIcon}
                              onClick={() => navigator.clipboard.writeText(b.email).then(() => toast.success('Email address copied'))}
                            >
                              Copy email address
                            </DropdownMenu.Item>
                            <DropdownMenu.Separator />
                            <DropdownMenu.Item icon={TrashIcon} variant="danger" onClick={() => setToDelete(b)}>
                              Delete…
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

        <ListPagination page={page} perPage={perPage} total={filtered.length} onPage={(p) => setState({ page: p })} onPerPage={(size) => setState({ size })} noun="bookings" />
      </LayerCard>

      <EmailDialog
        bookingId={emailFor?.row.id ?? null}
        initialTemplate={emailFor?.template}
        open={emailFor !== null}
        onOpenChange={(open) => !open && setEmailFor(null)}
      />
      <PaymentDialog bookingId={payFor?.id ?? null} balance={payFor?.balance ?? 0} open={payFor !== null} onOpenChange={(open) => !open && setPayFor(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete booking ${toDelete?.ref ?? ''}?`}
        description={
          toDelete
            ? `${toDelete.name}'s booking for ${toDelete.tourTitle} will be removed with its payments and history, and its seats freed. This can't be undone. To keep a record, set the status to Cancelled instead.`
            : ''
        }
        confirmLabel="Delete booking"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
