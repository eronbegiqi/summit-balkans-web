'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, InputGroup, Pagination, Select, Table, cn } from '@cloudflare/kumo';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaretUpDownIcon,
  MagnifyingGlassIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { SortDir } from './sorting';

/* ─── Search ─────────────────────────────────────────────────────────────── */

/** Search box that updates the URL 250 ms after the user stops typing. */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const last = useRef(value);

  // Follow external changes (e.g. "Clear filters", back button).
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setDraft(value);
    }
  }, [value]);

  useEffect(() => {
    if (draft === last.current) return;
    const t = setTimeout(() => {
      last.current = draft;
      onChange(draft);
    }, 250);
    return () => clearTimeout(t);
  }, [draft, onChange]);

  return (
    <InputGroup className={cn('w-full sm:w-72', className)}>
      <InputGroup.Addon>
        <MagnifyingGlassIcon />
      </InputGroup.Addon>
      <InputGroup.Input
        type="search"
        value={draft}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => setDraft(e.target.value)}
      />
      {draft && (
        <InputGroup.Addon align="end">
          <button
            type="button"
            aria-label="Clear search"
            className="rounded p-0.5 text-kumo-subtle hover:text-kumo-default"
            onClick={() => {
              setDraft('');
              last.current = '';
              onChange('');
            }}
          >
            <XIcon />
          </button>
        </InputGroup.Addon>
      )}
    </InputGroup>
  );
}

/* ─── Filter select ──────────────────────────────────────────────────────── */

export type Option = { value: string; label: string };

/** A labelled filter dropdown where '' means "All". */
export function FilterSelect({
  label,
  value,
  options,
  allLabel,
  onChange,
  className,
}: {
  label: string;
  value: string;
  options: Option[];
  allLabel: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const items = [{ value: '', label: allLabel }, ...options];
  const known = items.some((o) => o.value === value);
  return (
    <Select
      aria-label={label}
      value={known ? value : ''}
      onValueChange={(v) => onChange(String(v ?? ''))}
      items={items}
      className={cn('w-full min-w-0 sm:w-auto sm:min-w-36', className)}
    >
      {items.map((o) => (
        <Select.Option key={o.value || '__all'} value={o.value}>
          {o.label}
        </Select.Option>
      ))}
    </Select>
  );
}

/* ─── Toolbar ────────────────────────────────────────────────────────────── */

export function ListToolbar({
  children,
  activeFilters,
  onClear,
}: {
  children: React.ReactNode;
  activeFilters: number;
  onClear: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
      {children}
      {activeFilters > 0 && (
        <Button variant="ghost" size="sm" icon={<XIcon />} onClick={onClear} className="col-span-2 justify-self-start sm:ml-1">
          Clear filters ({activeFilters})
        </Button>
      )}
    </div>
  );
}

/* ─── Sortable column header ─────────────────────────────────────────────── */

export function SortableHead({
  label,
  column,
  sort,
  dir,
  onSort,
  className,
  align = 'left',
}: {
  label: string;
  column: string;
  sort: string;
  dir: SortDir;
  onSort: (column: string, dir: SortDir) => void;
  className?: string;
  align?: 'left' | 'right';
}) {
  const active = sort === column;
  const Icon = !active ? CaretUpDownIcon : dir === 'asc' ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Table.Head
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('whitespace-nowrap', align === 'right' && 'text-right', className)}
    >
      <button
        type="button"
        onClick={() => onSort(column, active && dir === 'asc' ? 'desc' : 'asc')}
        className={cn(
          '-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-kumo-strong focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none',
          active && 'text-kumo-strong'
        )}
      >
        {label}
        <Icon className={cn('h-3 w-3', !active && 'opacity-40')} weight="bold" aria-hidden />
      </button>
    </Table.Head>
  );
}

/* ─── Pagination ─────────────────────────────────────────────────────────── */

export const PAGE_SIZES = [10, 25, 50];

export function ListPagination({
  page,
  perPage,
  total,
  onPage,
  onPerPage,
  noun,
}: {
  page: number;
  perPage: number;
  total: number;
  onPage: (page: number) => void;
  onPerPage: (size: number) => void;
  noun: string;
}) {
  if (total === 0) return null;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);
  return (
    <Pagination page={page} setPage={onPage} perPage={perPage} totalCount={total} className="border-t border-kumo-line px-4 py-3">
      <Pagination.Info>
        {() => (
          <span>
            Showing <strong className="font-medium text-kumo-default">{from}–{to}</strong> of{' '}
            <strong className="font-medium text-kumo-default">{total}</strong> {noun}
          </span>
        )}
      </Pagination.Info>
      <Pagination.Separator />
      <Pagination.PageSize value={perPage} onChange={onPerPage} options={PAGE_SIZES} label="Rows" />
      <Pagination.Controls />
    </Pagination>
  );
}

/* ─── Stat card ──────────────────────────────────────────────────────────── */

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon: React.ReactNode;
  tone?: 'brand' | 'info' | 'warning' | 'danger' | 'neutral';
}) {
  const tones = {
    brand: 'bg-[color-mix(in_oklab,var(--color-kumo-brand)_12%,transparent)] text-kumo-brand',
    info: 'bg-kumo-info-tint text-kumo-info',
    warning: 'bg-kumo-warning-tint text-kumo-warning',
    danger: 'bg-kumo-danger-tint text-kumo-danger',
    neutral: 'bg-kumo-tint text-kumo-subtle',
  } as const;
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-kumo-line bg-kumo-base p-3 sm:p-4">
      <div className="min-w-0">
        <p className="text-sm text-kumo-subtle">{label}</p>
        <p className="mt-1 text-xl font-semibold sm:text-2xl tracking-tight text-kumo-strong tabular-nums">{value}</p>
        {hint && <p className="mt-1 truncate text-xs text-kumo-subtle">{hint}</p>}
      </div>
      <div className={cn('hidden h-9 w-9 shrink-0 sm:flex items-center justify-center rounded-lg [&_svg]:h-5 [&_svg]:w-5', tones[tone])}>
        {icon}
      </div>
    </div>
  );
}
