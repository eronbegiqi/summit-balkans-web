'use client';

import NextLink from 'next/link';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge, Button, DropdownMenu, Empty, LayerCard, Select, Table, Tabs, cn } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  ChatCircleDotsIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  FunnelSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  TicketIcon,
  TrashIcon,
  TrayIcon,
} from '@phosphor-icons/react';
import { deleteInquiry, updateInquiryStatus } from '@/lib/actions/inquiries';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useUrlState } from '@/components/admin/list/use-url-state';
import { clampPage, matchesSearch, sortRows, type SortDir, type SortValue } from '@/components/admin/list/sorting';
import { FilterSelect, ListPagination, ListToolbar, SearchInput, SortableHead } from '@/components/admin/list/list-parts';
import { formatDate } from '@/components/admin/list/format';
import { downloadCsv } from '@/components/admin/list/csv';
import { INQUIRY_TYPES, InquiryDialog, type InquiryFormValues } from './inquiry-dialog';

export type InquiryRow = InquiryFormValues & { id: number; status: string; createdAt: string; repliedAt: string };

const STATUS = [
  { value: 'NEW', label: 'New', variant: 'blue' as const },
  { value: 'IN_PROGRESS', label: 'In progress', variant: 'orange' as const },
  { value: 'REPLIED', label: 'Replied', variant: 'green' as const },
  { value: 'CLOSED', label: 'Closed', variant: 'neutral' as const },
  { value: 'SPAM', label: 'Spam', variant: 'red' as const },
];
const statusItems = STATUS.map(({ value, label }) => ({ value, label }));
const typeLabel = (t: string) => INQUIRY_TYPES.find((x) => x.value === t)?.label ?? t;

const VIEWS = ['open', 'NEW', 'REPLIED', 'CLOSED', 'SPAM', 'all'] as const;
type View = (typeof VIEWS)[number];

const DEFAULTS = { view: 'open', q: '', type: '', sort: 'created', dir: 'desc', page: 1, size: 25 };

const SORTERS: Record<string, (r: InquiryRow) => SortValue> = {
  name: (r) => r.name,
  type: (r) => typeLabel(r.type),
  status: (r) => r.status,
  group: (r) => (r.groupSize ? Number(r.groupSize) : null),
  created: (r) => r.createdAt,
};

const isOpen = (s: string) => s === 'NEW' || s === 'IN_PROGRESS';

export function InquiriesList({ rows, today }: { rows: InquiryRow[]; today: string }) {
  const router = useRouter();
  const [state, setState] = useUrlState(DEFAULTS);
  const [override, setOverride] = useState<Record<number, string>>({});
  const [, startStatus] = useTransition();
  const [editing, setEditing] = useState<InquiryRow | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<InquiryRow | null>(null);
  const [deleting, startDelete] = useTransition();

  const view = (VIEWS as readonly string[]).includes(state.view) ? (state.view as View) : 'open';
  const dir: SortDir = state.dir === 'asc' ? 'asc' : 'desc';
  const sortKey = SORTERS[state.sort] ? state.sort : 'created';
  const perPage = [10, 25, 50].includes(state.size) ? state.size : 25;
  const type = INQUIRY_TYPES.some((t) => t.value === state.type) ? state.type : '';

  const data = useMemo(() => rows.map((r) => (override[r.id] ? { ...r, status: override[r.id] } : r)), [rows, override]);
  const inView = (r: InquiryRow, v: View) => (v === 'all' ? true : v === 'open' ? isOpen(r.status) : r.status === v);
  const counts = useMemo(
    () => Object.fromEntries(VIEWS.map((v) => [v, data.filter((r) => inView(r, v)).length])) as Record<View, number>,
    [data]
  );

  const filtered = useMemo(() => {
    const list = data.filter((r) => inView(r, view) && (!type || r.type === type) && matchesSearch(state.q, r.name, r.email, r.phone, r.subject, r.message));
    return sortRows(list, SORTERS[sortKey], dir);
  }, [data, view, type, state.q, sortKey, dir]);

  const page = clampPage(state.page, filtered.length, perPage);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);
  const activeFilters = [state.q, type].filter(Boolean).length;
  const clearFilters = useCallback(() => setState({ q: '', type: '' }), [setState]);
  const onSearch = useCallback((q: string) => setState({ q }), [setState]);
  const onSort = (sort: string, d: SortDir) => setState({ sort, dir: d });

  function changeStatus(r: InquiryRow, next: string) {
    if (next === r.status) return;
    const prev = r.status;
    setOverride((o) => ({ ...o, [r.id]: next }));
    startStatus(async () => {
      try {
        await updateInquiryStatus(r.id, next as Parameters<typeof updateInquiryStatus>[1]);
        toast.success(`Marked as ${STATUS.find((s) => s.value === next)?.label ?? next}`);
        router.refresh();
      } catch {
        setOverride((o) => ({ ...o, [r.id]: prev }));
        toast.error('Could not update the status');
      }
    });
  }

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    startDelete(async () => {
      try {
        await deleteInquiry(target.id);
        toast.success('Inquiry deleted');
        setToDelete(null);
        router.refresh();
      } catch {
        toast.error('Could not delete this inquiry');
      }
    });
  }

  function exportCsv() {
    downloadCsv(
      `inquiries-${today}.csv`,
      ['Received', 'Type', 'Status', 'Name', 'Email', 'Phone', 'Group size', 'Preferred start', 'Subject', 'Message'],
      filtered.map((r) => [r.createdAt, typeLabel(r.type), STATUS.find((s) => s.value === r.status)?.label ?? r.status, r.name, r.email, r.phone, r.groupSize, r.preferredDatesStart, r.subject, r.message])
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Inquiries</h1>
          <p className="mt-1 text-kumo-subtle">Questions and trip requests. Replying marks them as replied.</p>
        </div>
        <Button variant="primary" icon={<PlusIcon weight="bold" />} onClick={() => setEditing('new')}>
          New inquiry
        </Button>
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
                  { value: 'open', label: `To answer (${counts.open})` },
                  { value: 'REPLIED', label: `Replied (${counts.REPLIED})` },
                  { value: 'CLOSED', label: `Closed (${counts.CLOSED})` },
                  { value: 'SPAM', label: `Spam (${counts.SPAM})` },
                  { value: 'all', label: `All (${counts.all})` },
                ]}
              />
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <SearchInput value={state.q} onChange={onSearch} placeholder="Search name, email, message" className="flex-1 sm:w-72" />
              <Button variant="secondary" icon={<DownloadSimpleIcon />} onClick={exportCsv} disabled={filtered.length === 0} aria-label="Export CSV">
                <span className="hidden sm:inline">CSV</span>
              </Button>
            </div>
          </div>
          <ListToolbar activeFilters={activeFilters} onClear={clearFilters}>
            <span className="hidden items-center gap-1 text-sm text-kumo-subtle sm:inline-flex">
              <FunnelSimpleIcon /> Filter
            </span>
            <FilterSelect label="Type" allLabel="Any type" value={type} options={INQUIRY_TYPES} onChange={(t) => setState({ type: t })} />
          </ListToolbar>
        </div>

        {filtered.length === 0 ? (
          <Empty
            size="sm"
            className="py-12"
            icon={rows.length === 0 ? <TrayIcon size={32} className="text-kumo-inactive" /> : <FunnelSimpleIcon size={32} className="text-kumo-inactive" />}
            title={view === 'open' && !activeFilters ? 'Inbox zero' : 'No inquiries match'}
            description={view === 'open' && !activeFilters ? 'Every inquiry has been answered.' : 'Try another view or clear the filters.'}
            contents={activeFilters ? <Button onClick={clearFilters}>Clear filters</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[900px]">
              <Table.Header>
                <Table.Row>
                  <SortableHead label="From" column="name" sort={sortKey} dir={dir} onSort={onSort} />
                  <Table.Head>Message</Table.Head>
                  <SortableHead label="Type" column="type" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Group" column="group" sort={sortKey} dir={dir} onSort={onSort} align="right" />
                  <SortableHead label="Received" column="created" sort={sortKey} dir={dir} onSort={onSort} />
                  <SortableHead label="Status" column="status" sort={sortKey} dir={dir} onSort={onSort} className="w-40" />
                  <Table.Head className="w-12">
                    <span className="sr-only">Actions</span>
                  </Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {pageRows.map((r) => (
                  <Table.Row key={r.id} className={cn(!isOpen(r.status) && 'text-kumo-subtle')}>
                    <Table.Cell className="max-w-52">
                      <NextLink href={`/admin/inquiries/${r.id}`} className={cn('block truncate hover:underline', r.status === 'NEW' ? 'font-semibold text-kumo-strong' : 'font-medium text-kumo-default')}>
                        {r.name}
                      </NextLink>
                      <span className="block truncate text-xs text-kumo-subtle">{r.email}</span>
                    </Table.Cell>
                    <Table.Cell className="max-w-96">
                      <NextLink href={`/admin/inquiries/${r.id}`} className="block">
                        {r.subject && <span className="block truncate font-medium text-kumo-default">{r.subject}</span>}
                        <span className="line-clamp-2 text-sm text-kumo-subtle">{r.message || '—'}</span>
                      </NextLink>
                    </Table.Cell>
                    <Table.Cell className="whitespace-nowrap">
                      <Badge variant="neutral">{typeLabel(r.type)}</Badge>
                    </Table.Cell>
                    <Table.Cell className="text-right tabular-nums">{r.groupSize || '—'}</Table.Cell>
                    <Table.Cell className="whitespace-nowrap">
                      {formatDate(r.createdAt)}
                      {r.preferredDatesStart && <div className="text-xs text-kumo-subtle">Wants {formatDate(r.preferredDatesStart)}</div>}
                    </Table.Cell>
                    <Table.Cell>
                      <Select aria-label={`Status of inquiry from ${r.name}`} size="sm" value={r.status} onValueChange={(v) => changeStatus(r, String(v))} items={statusItems} className="w-36">
                        {statusItems.map((s) => (
                          <Select.Option key={s.value} value={s.value}>
                            {s.label}
                          </Select.Option>
                        ))}
                      </Select>
                    </Table.Cell>
                    <Table.Cell>
                      <DropdownMenu>
                        <DropdownMenu.Trigger render={<Button variant="ghost" size="sm" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label={`Actions for inquiry from ${r.name}`} />} />
                        <DropdownMenu.Content align="end">
                          <DropdownMenu.Item icon={ChatCircleDotsIcon} onClick={() => router.push(`/admin/inquiries/${r.id}`)}>
                            Open & reply
                          </DropdownMenu.Item>
                          <DropdownMenu.Item icon={TicketIcon} onClick={() => router.push(`/admin/bookings/new?fromInquiry=${r.id}`)}>
                            Create booking
                          </DropdownMenu.Item>
                          <DropdownMenu.Item icon={PencilSimpleIcon} onClick={() => setEditing(r)}>
                            Edit…
                          </DropdownMenu.Item>
                          <DropdownMenu.Item icon={EnvelopeSimpleIcon} onClick={() => (window.location.href = `mailto:${r.email}`)}>
                            Write in mail app
                          </DropdownMenu.Item>
                          <DropdownMenu.Item icon={ArrowSquareOutIcon} onClick={() => window.open(`/admin/inquiries/${r.id}`, '_blank', 'noopener')}>
                            Open in new tab
                          </DropdownMenu.Item>
                          <DropdownMenu.Separator />
                          <DropdownMenu.Item icon={TrashIcon} variant="danger" onClick={() => setToDelete(r)}>
                            Delete…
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

        <ListPagination page={page} perPage={perPage} total={filtered.length} onPage={(p) => setState({ page: p })} onPerPage={(size) => setState({ size })} noun="inquiries" />
      </LayerCard>

      <InquiryDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} initial={editing === 'new' ? null : editing} />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Delete this inquiry?"
        description={toDelete ? `The message from ${toDelete.name} will be removed. This can't be undone. To hide it instead, mark it Closed or Spam.` : ''}
        confirmLabel="Delete inquiry"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
