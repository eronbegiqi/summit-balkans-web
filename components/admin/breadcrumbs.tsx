'use client';

import { Fragment } from 'react';
import { usePathname } from 'next/navigation';
import { Breadcrumbs } from '@cloudflare/kumo';

const LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  bookings: 'Bookings',
  inquiries: 'Inquiries',
  customers: 'Customers',
  tours: 'Tours',
  departures: 'Departures',
  destinations: 'Destinations',
  guides: 'Guides',
  gear: 'Gear & Inventory',
  inventory: 'Inventory',
  units: 'Units',
  blog: 'Blog',
  gallery: 'Gallery',
  reviews: 'Reviews',
  activity: 'Activity Log',
  settings: 'Settings',
  new: 'New',
  edit: 'Edit',
};

/** Breadcrumb trail derived from the admin URL, e.g. Tours › #12 › Edit. */
export function AdminBreadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.replace(/^\/admin\/?/, '').split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const crumbs = segments.map((seg, i) => ({
    label: LABELS[seg] ?? (/^\d+$/.test(seg) ? `#${seg}` : decodeURIComponent(seg)),
    href: '/admin/' + segments.slice(0, i + 1).join('/'),
  }));

  return (
    <Breadcrumbs className="min-w-0 truncate">
      {crumbs.map((c, i) =>
        i === crumbs.length - 1 ? (
          <Breadcrumbs.Current key={c.href}>{c.label}</Breadcrumbs.Current>
        ) : (
          <Fragment key={c.href}>
            {/* An id segment alone (e.g. /tours/12) has no page of its own when followed by /edit. */}
            {/^#\d+$/.test(c.label) && segments[i + 1] === 'edit' ? (
              <span className="text-kumo-subtle">{c.label}</span>
            ) : (
              <Breadcrumbs.Link href={c.href}>{c.label}</Breadcrumbs.Link>
            )}
            <Breadcrumbs.Separator />
          </Fragment>
        )
      )}
    </Breadcrumbs>
  );
}
