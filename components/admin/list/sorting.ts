export type SortDir = 'asc' | 'desc';
export type SortValue = string | number | null | undefined;

/**
 * Stable sort by one accessor. Nulls/empty always go last, whatever the
 * direction, so "—" rows never crowd the top of a list.
 */
export function sortRows<T>(rows: T[], accessor: ((row: T) => SortValue) | undefined, dir: SortDir): T[] {
  if (!accessor) return rows;
  const factor = dir === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: accessor(row) }))
    .sort((a, b) => {
      const aEmpty = a.value === null || a.value === undefined || a.value === '';
      const bEmpty = b.value === null || b.value === undefined || b.value === '';
      if (aEmpty || bEmpty) return aEmpty === bEmpty ? a.index - b.index : aEmpty ? 1 : -1;
      const cmp =
        typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : String(a.value).localeCompare(String(b.value), undefined, { numeric: true, sensitivity: 'base' });
      return cmp === 0 ? a.index - b.index : cmp * factor;
    })
    .map((x) => x.row);
}

/** Case- and accent-insensitive "contains" across several fields. */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = normalize(query.trim());
  if (!q) return true;
  return fields.some((f) => f && normalize(f).includes(q));
}

function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Clamp a 1-based page to the available range. */
export function clampPage(page: number, total: number, perPage: number) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return Math.min(Math.max(1, Math.floor(page) || 1), pages);
}
