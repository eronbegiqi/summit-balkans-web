'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { LayerCard } from '@cloudflare/kumo';
import type { MonthlyPoint } from '@/lib/db/queries/dashboard';

// Chart colours follow the admin theme tokens (set on .kumo-admin).
const BRAND = 'var(--color-kumo-brand)';
const GRID = 'var(--color-kumo-hairline)';
const TICK = { fontSize: 11, fill: 'var(--text-color-kumo-subtle)' };
const TOOLTIP = {
  contentStyle: { fontSize: 12, borderRadius: 8, border: '1px solid var(--color-kumo-line)', background: 'var(--color-kumo-elevated)' },
  cursor: { fill: 'var(--color-kumo-tint)' },
};

function ChartCard({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  return (
    <LayerCard>
      <LayerCard.Secondary>
        <h3 className="font-semibold text-kumo-strong">{title}</h3>
      </LayerCard.Secondary>
      <LayerCard.Primary>
        {empty ? <div className="flex h-[200px] items-center justify-center text-kumo-subtle">No data yet</div> : children}
      </LayerCard.Primary>
    </LayerCard>
  );
}

function formatMonth(month: string) {
  const [year, m] = month.split('-');
  return new Date(parseInt(year), parseInt(m) - 1).toLocaleDateString('en-GB', {
    month: 'short',
    year: '2-digit',
  });
}

/** The query only returns months that had bookings; show all six, with gaps as 0. */
function lastSixMonths(data: MonthlyPoint[]): MonthlyPoint[] {
  const byMonth = new Map(data.map((p) => [p.month, p.value]));
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { month, value: byMonth.get(month) ?? 0 };
  });
}

export function BookingsBarChart({ data }: { data: MonthlyPoint[] }) {
  return (
    <ChartCard title="Bookings — last 6 months" empty={data.length === 0}>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={lastSixMonths(data)} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tickFormatter={formatMonth} tick={TICK} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} />
          <Tooltip
            formatter={(v) => [v, 'Bookings']}
            labelFormatter={(label) => formatMonth(String(label))}
            {...TOOLTIP}
          />
          <Bar dataKey="value" fill={BRAND} radius={[4, 4, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function RevenueLineChart({ data }: { data: MonthlyPoint[] }) {
  return (
    <ChartCard title="Revenue (€) — last 6 months" empty={data.length === 0}>
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={lastSixMonths(data)} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis dataKey="month" tickFormatter={formatMonth} tick={TICK} axisLine={false} tickLine={false} />
          <YAxis tick={TICK} axisLine={false} tickLine={false} tickFormatter={(v: number) => `€${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} />
          <Tooltip
            formatter={(v) => [`€${Number(v).toLocaleString()}`, 'Revenue']}
            labelFormatter={(label) => formatMonth(String(label))}
            {...TOOLTIP}
            cursor={{ stroke: GRID }}
          />
          <Line dataKey="value" stroke={BRAND} strokeWidth={2} dot={{ fill: BRAND, r: 3 }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
