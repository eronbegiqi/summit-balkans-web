'use client';

import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, DropdownMenu, Empty, LayerCard, Table, Tabs, cn } from '@cloudflare/kumo';
import { DotsThreeIcon, DownloadSimpleIcon, FunnelSimpleIcon, TrashIcon, type Icon } from '@phosphor-icons/react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useUrlState } from './use-url-state';
import { clampPage, matchesSearch, sortRows, type SortDir, type SortValue } from './sorting';
import { FilterSelect, ListPagination, ListToolbar, SearchInput, SortableHead, type Option } from './list-parts';
import { downloadCsv } from './csv';

/**
 * One table for every admin list: search, filters, views, sortable columns,
 * pagination, CSV export and a row menu with a confirmed delete.
 * All state lives in the URL, so links and the back button keep the view.
 */

export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => React.ReactNode;
  /** Value to sort by; leave out for a column that can't be sorted. */
  sort?: (row: T) => SortValue;
  align?: 'left' | 'right';
  className?: string;
};

export type Filter<T> = {
  key: string;
  label: string;
  allLabel: string;
  options: Option[];
  test: (row: T, value: string) => boolean;
};

export type View<T> = { value: string; label: string; test: (row: T) => boolean };

export type RowAction<T> = { label: string; icon: Icon; onClick: (row: T) => void; disabled?: (row: T) => boolean };

export type DeleteConfig<T> = {
  /** Return an error message to block the delete, e.g. "Has 3 departures". */
  blockedReason?: (row: T) => string | null;
  title: (row: T) => string;
  description: (row: T) => string;
  run: (row: T) => Promise<{ ok: true } | { ok: false; error: string } | void>;
};

type Props<T> = {
  rows: T[];
  rowKey: (row: T) => string | number;
  noun: string;
  columns: Column<T>[];
  search: (row: T) => (string | null | undefined)[];
  searchPlaceholder: string;
  filters?: Filter<T>[];
  views?: View<T>[];
  defaultSort: string;
  defaultDir?: SortDir;
  actions?: RowAction<T>[];
  onDelete?: DeleteConfig<T>;
  csv?: { filename: string; header: string[]; row: (row: T) => (string | number | boolean | null | undefined)[] };
  empty: { icon: React.ReactNode; title: string; description: string; action?: React.ReactNode };
  dimmed?: (row: T) => boolean;
  minWidth?: number;
  /** Extra buttons next to search (e.g. a view switch). */
  toolbarEnd?: React.ReactNode;
};

export function DataTable<T>({
  rows,
  rowKey,
  noun,
  columns,
  search,
  searchPlaceholder,
  filters = [],
  views,
  defaultSort,
  defaultDir = 'asc',
  actions = [],
  onDelete,
  csv,
  empty,
  dimmed,
  minWidth = 720,
  toolbarEnd,
}: Props<T>) {
  const router = useRouter();
  const defaults = useMemo(() => {
    const d: Record<string, string | number> = { q: '', sort: defaultSort, dir: defaultDir, page: 1, size: 25 };
    if (views?.length) d.view = views[0].value;
    for (const f of filters) d[f.key] = '';
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [state, setState] = useUrlState(defaults);
  const [toDelete, setToDelete] = useState<T | null>(null);
  const [deleting, startDelete] = useTransition();

  const q = String(state.q);
  const dir: SortDir = state.dir === 'desc' ? 'desc' : 'asc';
  const sortCol = columns.find((c) => c.key === state.sort && c.sort) ?? columns.find((c) => c.key === defaultSort);
  const perPage = [10, 25, 50].includes(Number(state.size)) ? Number(state.size) : 25;
  const view = views?.find((v) => v.value === state.view) ?? views?.[0];
  const active = filters.map((f) => {
    const v = String(state[f.key] ?? '');
    return { f, value: f.options.some((o) => o.value === v) ? v : '' };
  });

  const filtered = useMemo(() => {
    const list = rows.filter(
      (r) => (!view || view.test(r)) && active.every(({ f, value }) => !value || f.test(r, value)) && matchesSearch(q, ...search(r))
    );
    return sortRows(list, sortCol?.sort, dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, view, q, sortCol, dir, ...active.map((a) => a.value)]);

  const page = clampPage(Number(state.page), filtered.length, perPage);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);
  const activeCount = [q, ...active.map((a) => a.value)].filter(Boolean).length;
  const clear = useCallback(() => setState({ q: '', ...Object.fromEntries(filters.map((f) => [f.key, ''])) }), [setState, filters]);
  const onSearch = useCallback((value: string) => setState({ q: value }), [setState]);
  const onSort = (sort: string, d: SortDir) => setState({ sort, dir: d });

  function confirmDelete() {
    if (!toDelete || !onDelete) return;
    const target = toDelete;
    startDelete(async () => {
      try {
        const res = await onDelete.run(target);
        if (res && !res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(`Deleted ${onDelete.title(target)}`);
        setToDelete(null);
        router.refresh();
      } catch {
        toast.error('Could not delete. Check your connection and try again.');
      }
    });
  }

  const hasMenu = actions.length > 0 || onDelete;

  if (rows.length === 0) {
    return (
      <LayerCard>
        <LayerCard.Primary>
          <Empty icon={empty.icon} title={empty.title} description={empty.description} contents={empty.action} />
        </LayerCard.Primary>
      </LayerCard>
    );
  }

  return (
    <>
      <LayerCard className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-kumo-line p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {views ? (
              <div className="max-w-full overflow-x-auto">
                <Tabs
                  variant="segmented"
                  value={view?.value}
                  onValueChange={(v) => setState({ view: v })}
                  tabs={views.map((v) => ({ value: v.value, label: `${v.label} (${rows.filter(v.test).length})` }))}
                />
              </div>
            ) : (
              <SearchInput value={q} onChange={onSearch} placeholder={searchPlaceholder} className="flex-1 sm:max-w-80" />
            )}
            <div className={cn('flex items-center gap-2', views && 'w-full sm:w-auto')}>
              {views && <SearchInput value={q} onChange={onSearch} placeholder={searchPlaceholder} className="flex-1 sm:w-72" />}
              {toolbarEnd}
              {csv && (
                <Button
                  variant="secondary"
                  icon={<DownloadSimpleIcon />}
                  disabled={filtered.length === 0}
                  aria-label="Export CSV"
                  onClick={() => downloadCsv(csv.filename, csv.header, filtered.map(csv.row))}
                >
                  <span className="hidden sm:inline">CSV</span>
                </Button>
              )}
            </div>
          </div>
          {filters.length > 0 && (
            <ListToolbar activeFilters={activeCount} onClear={clear}>
              <span className="hidden items-center gap-1 text-sm text-kumo-subtle sm:inline-flex">
                <FunnelSimpleIcon /> Filter
              </span>
              {active.map(({ f, value }) => (
                <FilterSelect key={f.key} label={f.label} allLabel={f.allLabel} value={value} options={f.options} onChange={(v) => setState({ [f.key]: v })} />
              ))}
            </ListToolbar>
          )}
        </div>

        {filtered.length === 0 ? (
          <Empty
            size="sm"
            className="py-12"
            icon={<FunnelSimpleIcon size={32} className="text-kumo-inactive" />}
            title={`No ${noun} match`}
            description={activeCount ? 'Try removing a filter or changing the search.' : 'Nothing in this view.'}
            contents={activeCount ? <Button onClick={clear}>Clear filters</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table style={{ minWidth }}>
              <Table.Header>
                <Table.Row>
                  {columns.map((c) =>
                    c.sort ? (
                      <SortableHead key={c.key} label={c.label} column={c.key} sort={sortCol?.key ?? ''} dir={dir} onSort={onSort} align={c.align} className={c.className} />
                    ) : (
                      <Table.Head key={c.key} className={cn(c.align === 'right' && 'text-right', c.className)}>
                        {c.label}
                      </Table.Head>
                    )
                  )}
                  {hasMenu && (
                    <Table.Head className="w-12">
                      <span className="sr-only">Actions</span>
                    </Table.Head>
                  )}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {pageRows.map((row) => {
                  const blocked = onDelete?.blockedReason?.(row) ?? null;
                  return (
                    <Table.Row key={rowKey(row)} className={cn(dimmed?.(row) && 'text-kumo-subtle')}>
                      {columns.map((c) => (
                        <Table.Cell key={c.key} className={cn(c.align === 'right' && 'text-right tabular-nums', c.className)}>
                          {c.render(row)}
                        </Table.Cell>
                      ))}
                      {hasMenu && (
                        <Table.Cell>
                          <DropdownMenu>
                            <DropdownMenu.Trigger render={<Button variant="ghost" size="sm" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label="Row actions" />} />
                            <DropdownMenu.Content align="end">
                              {actions.map((a) => (
                                <DropdownMenu.Item key={a.label} icon={a.icon} disabled={a.disabled?.(row)} onClick={() => a.onClick(row)}>
                                  {a.label}
                                </DropdownMenu.Item>
                              ))}
                              {onDelete && (
                                <>
                                  {actions.length > 0 && <DropdownMenu.Separator />}
                                  <DropdownMenu.Item icon={TrashIcon} variant="danger" disabled={Boolean(blocked)} onClick={() => setToDelete(row)}>
                                    {blocked ?? 'Delete…'}
                                  </DropdownMenu.Item>
                                </>
                              )}
                            </DropdownMenu.Content>
                          </DropdownMenu>
                        </Table.Cell>
                      )}
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table>
          </div>
        )}

        <ListPagination page={page} perPage={perPage} total={filtered.length} onPage={(p) => setState({ page: p })} onPerPage={(size) => setState({ size })} noun={noun} />
      </LayerCard>

      {onDelete && (
        <ConfirmDialog
          open={toDelete !== null}
          onOpenChange={(o) => !o && setToDelete(null)}
          title={toDelete ? `Delete ${onDelete.title(toDelete)}?` : ''}
          description={toDelete ? onDelete.description(toDelete) : ''}
          confirmLabel="Delete"
          variant="danger"
          loading={deleting}
          onConfirm={confirmDelete}
        />
      )}
    </>
  );
}

/** A Live/Draft switch for a table cell that saves straight away. */
export function PublishCell({ published, onChange, labels = ['Live', 'Draft'] }: { published: boolean; onChange: (next: boolean) => Promise<void>; labels?: [string, string] }) {
  const router = useRouter();
  const [value, setValue] = useState(published);
  const [prop, setProp] = useState(published);
  const [pending, start] = useTransition();
  // Follow the server value when it changes (after a refresh), not on every render.
  if (prop !== published) {
    setProp(published);
    setValue(published);
  }
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const next = !value;
        setValue(next);
        start(async () => {
          try {
            await onChange(next);
            router.refresh();
          } catch {
            setValue(!next);
            toast.error('Could not save. Try again.');
          }
        });
      }}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition-colors disabled:opacity-60',
        value ? 'bg-kumo-success-tint text-kumo-success ring-kumo-success/30' : 'bg-kumo-tint text-kumo-subtle ring-kumo-line'
      )}
      aria-pressed={value}
      title={value ? 'Click to hide' : 'Click to publish'}
    >
      <span className={cn('size-1.5 rounded-full', value ? 'bg-kumo-success' : 'bg-kumo-inactive')} />
      {value ? labels[0] : labels[1]}
    </button>
  );
}
