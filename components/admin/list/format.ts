const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Parse 'YYYY-MM-DD' without any timezone shift. */
function parts(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d };
}

/** '2027-06-12' → '12 Jun 2027' */
export function formatDate(ymd: string): string {
  if (!ymd) return '—';
  const { y, m, d } = parts(ymd);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Compact range: '12–26 Jun 2027', '28 Jun – 4 Jul 2027', '28 Dec 2026 – 3 Jan 2027'. */
export function formatDateRange(start: string, end: string): string {
  if (!start) return '—';
  if (!end || end === start) return formatDate(start);
  const a = parts(start);
  const b = parts(end);
  if (a.y !== b.y) return `${formatDate(start)} – ${formatDate(end)}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  return `${a.d}–${b.d} ${MONTHS[a.m - 1]} ${a.y}`;
}

/** Inclusive day count between two 'YYYY-MM-DD' dates. */
export function dayCount(start: string, end: string): number {
  if (!start || !end) return 0;
  const a = parts(start);
  const b = parts(end);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000) + 1;
}

/** '2027-06' → 'June 2027' */
export function formatMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function formatEur(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : parseFloat(value);
  if (!Number.isFinite(n)) return '—';
  return `€${n.toLocaleString('en-GB', { maximumFractionDigits: 0 })}`;
}
