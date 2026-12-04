import NextLink from 'next/link';
import { LayerCard, Link, Meter, Table } from '@cloudflare/kumo';
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CalendarDotsIcon,
  CurrencyEurIcon,
  TrayIcon,
} from '@phosphor-icons/react/ssr';
import {
  getDashboardStats,
  getBookingsChartData,
  getRevenueChartData,
  getRecentBookings,
  getRecentInquiries,
  getUpcomingDepartures,
} from '@/lib/db/queries/dashboard';
import { BookingsBarChart, RevenueLineChart } from '@/components/admin/dashboard/charts';
import { StatusBadge } from '@/components/admin/status-badge';
import { StatCard } from '@/components/admin/list/list-parts';
import { formatDate, formatEur } from '@/components/admin/list/format';
import { toDateInputValue } from '@/lib/db/utils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function CardHeader({ title, href, linkLabel = 'View all' }: { title: string; href: string; linkLabel?: string }) {
  return (
    <LayerCard.Secondary className="flex items-center justify-between">
      <h2 className="font-semibold text-kumo-strong">{title}</h2>
      <Link href={href} variant="plain" className="inline-flex items-center gap-1 text-sm text-kumo-brand hover:underline">
        {linkLabel} <ArrowRightIcon className="h-3 w-3" />
      </Link>
    </LayerCard.Secondary>
  );
}

export default async function DashboardPage() {
  const [stats, bookingsChart, revenueChart, recentBookings, recentInquiries, upcomingDepartures] =
    await Promise.all([
      getDashboardStats(),
      getBookingsChartData(),
      getRevenueChartData(),
      getRecentBookings(),
      getRecentInquiries(),
      getUpcomingDepartures(),
    ]);

  const statCards = [
    { label: 'New bookings', value: stats.pendingBookings, hint: 'Waiting for confirmation', icon: <CalendarBlankIcon />, href: '/admin/bookings?status=NEW', tone: 'info' as const },
    { label: 'Revenue this month', value: formatEur(stats.revenueThisMonth), hint: 'Paid and deposits', icon: <CurrencyEurIcon />, href: '/admin/bookings', tone: 'brand' as const },
    { label: 'Upcoming departures', value: stats.upcomingDepartures, hint: 'Scheduled and open', icon: <CalendarDotsIcon />, href: '/admin/departures', tone: 'neutral' as const },
    { label: 'Open inquiries', value: stats.openInquiries, hint: 'New or in progress', icon: <TrayIcon />, href: '/admin/inquiries', tone: 'warning' as const },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">Dashboard</h1>
        <p className="mt-1 text-kumo-subtle">Overview of Summit Balkans operations</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map(({ href, ...card }) => (
          <NextLink
            key={card.label}
            href={href}
            className="rounded-xl transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none"
          >
            <StatCard {...card} />
          </NextLink>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <BookingsBarChart data={bookingsChart} />
        <RevenueLineChart data={revenueChart} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <LayerCard className="xl:col-span-2">
          <CardHeader title="Recent bookings" href="/admin/bookings" />
          <LayerCard.Primary className="overflow-x-auto p-0">
            {recentBookings.length === 0 ? (
              <p className="px-6 py-8 text-center text-kumo-subtle">No bookings yet</p>
            ) : (
              <Table className="min-w-[640px]">
                <Table.Header variant="compact">
                  <Table.Row>
                    <Table.Head>Reference</Table.Head>
                    <Table.Head>Customer</Table.Head>
                    <Table.Head>Tour</Table.Head>
                    <Table.Head className="text-right">Total</Table.Head>
                    <Table.Head>Payment</Table.Head>
                    <Table.Head>Status</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {recentBookings.map((b) => (
                    <Table.Row key={b.id}>
                      <Table.Cell>
                        <Link href={`/admin/bookings/${b.id}`} variant="plain" className="font-mono text-xs font-semibold text-kumo-brand hover:underline">
                          {b.bookingReference}
                        </Link>
                      </Table.Cell>
                      <Table.Cell>{b.customerName}</Table.Cell>
                      <Table.Cell className="max-w-48 truncate text-kumo-subtle">{b.tourTitle}</Table.Cell>
                      <Table.Cell className="text-right font-medium tabular-nums text-kumo-strong">{formatEur(b.totalEur)}</Table.Cell>
                      <Table.Cell><StatusBadge status={b.paymentStatus} /></Table.Cell>
                      <Table.Cell><StatusBadge status={b.status} /></Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            )}
          </LayerCard.Primary>
        </LayerCard>

        <div className="space-y-4">
          <LayerCard>
            <CardHeader title="Recent inquiries" href="/admin/inquiries" />
            <LayerCard.Primary className="p-0">
              {recentInquiries.length === 0 ? (
                <p className="px-5 py-6 text-center text-kumo-subtle">No inquiries yet</p>
              ) : (
                <ul className="divide-y divide-kumo-line">
                  {recentInquiries.map((inq) => (
                    <li key={inq.id}>
                      <NextLink href={`/admin/inquiries/${inq.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-kumo-tint">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-kumo-strong">{inq.name}</p>
                          <p className="text-xs text-kumo-subtle">{inq.type.replace(/_/g, ' ').toLowerCase()}</p>
                        </div>
                        <StatusBadge status={inq.status} className="shrink-0" />
                      </NextLink>
                    </li>
                  ))}
                </ul>
              )}
            </LayerCard.Primary>
          </LayerCard>

          <LayerCard>
            <CardHeader title="Upcoming departures" href="/admin/departures" />
            <LayerCard.Primary className="p-0">
              {upcomingDepartures.length === 0 ? (
                <p className="px-5 py-6 text-center text-kumo-subtle">No upcoming departures</p>
              ) : (
                <ul className="divide-y divide-kumo-line">
                  {upcomingDepartures.map((dep) => {
                    const pct = dep.capacity ? Math.min(100, Math.round((dep.bookedCount / dep.capacity) * 100)) : 0;
                    const spotsLeft = Math.max(0, dep.capacity - dep.bookedCount);
                    return (
                      <li key={dep.id}>
                        <NextLink href={`/admin/departures/${dep.id}`} className="block px-4 py-3 hover:bg-kumo-tint">
                          <p className="truncate font-medium text-kumo-strong">{dep.tourTitle}</p>
                          <p className="mb-2 text-xs text-kumo-subtle">{formatDate(toDateInputValue(dep.startDate))}</p>
                          <Meter
                            label={`${dep.bookedCount} of ${dep.capacity} booked`}
                            customValue={`${spotsLeft} left`}
                            value={pct}
                            indicatorClassName={
                              pct >= 90 ? 'from-kumo-danger via-kumo-danger to-kumo-danger' : pct >= 60 ? 'from-kumo-warning via-kumo-warning to-kumo-warning' : 'from-kumo-brand via-kumo-brand to-kumo-brand'
                            }
                          />
                        </NextLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </LayerCard.Primary>
          </LayerCard>
        </div>
      </div>
    </div>
  );
}
