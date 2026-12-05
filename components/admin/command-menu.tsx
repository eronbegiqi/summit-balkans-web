'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, CommandPalette } from '@cloudflare/kumo';
import {
  BackpackIcon,
  CalendarDotsIcon,
  ChatCircleDotsIcon,
  GaugeIcon,
  MagnifyingGlassIcon,
  MountainsIcon,
  PlusIcon,
  TicketIcon,
  TrayIcon,
  UserCircleIcon,
} from '@phosphor-icons/react';
import { searchAdmin, type SearchHit } from '@/lib/actions/search';

type Entry = { id: string; title: string; description?: string; href: string; icon: React.ReactNode; keywords?: string };
type Group = { label: string; items: Entry[] };

const icon = (I: typeof GaugeIcon) => <I className="size-4 text-kumo-brand" />;

const ACTIONS: Entry[] = [
  { id: 'new-booking', title: 'New booking', href: '/admin/bookings/new', icon: icon(PlusIcon), keywords: 'add create reservation' },
  { id: 'new-departure', title: 'New departure', href: '/admin/departures/new', icon: icon(PlusIcon), keywords: 'add create date schedule' },
  { id: 'new-tour', title: 'New tour', href: '/admin/tours/new', icon: icon(PlusIcon), keywords: 'add create' },
  { id: 'owing', title: 'Bookings that still owe money', href: '/admin/bookings?view=unpaid&sort=start&dir=asc', icon: icon(TicketIcon), keywords: 'unpaid balance payment' },
  { id: 'soon', title: 'Bookings departing in 30 days', href: '/admin/bookings?view=soon&sort=start&dir=asc', icon: icon(TicketIcon), keywords: 'upcoming pre-trip' },
  { id: 'open-inq', title: 'Inquiries to answer', href: '/admin/inquiries', icon: icon(TrayIcon), keywords: 'messages reply' },
];

const PAGES: Entry[] = [
  { id: 'p-dash', title: 'Dashboard', href: '/admin/dashboard', icon: icon(GaugeIcon) },
  { id: 'p-book', title: 'Bookings', href: '/admin/bookings', icon: icon(TicketIcon) },
  { id: 'p-inq', title: 'Inquiries', href: '/admin/inquiries', icon: icon(TrayIcon) },
  { id: 'p-cust', title: 'Customers', href: '/admin/customers', icon: icon(UserCircleIcon) },
  { id: 'p-tours', title: 'Tours', href: '/admin/tours', icon: icon(MountainsIcon) },
  { id: 'p-dep', title: 'Departures', href: '/admin/departures', icon: icon(CalendarDotsIcon) },
  { id: 'p-dest', title: 'Destinations', href: '/admin/destinations', icon: icon(MountainsIcon) },
  { id: 'p-guides', title: 'Guides', href: '/admin/guides', icon: icon(UserCircleIcon) },
  { id: 'p-gear', title: 'Gear & Inventory', href: '/admin/gear', icon: icon(BackpackIcon) },
  { id: 'p-blog', title: 'Blog', href: '/admin/blog', icon: icon(ChatCircleDotsIcon) },
  { id: 'p-reviews', title: 'Reviews', href: '/admin/reviews', icon: icon(ChatCircleDotsIcon) },
  { id: 'p-activity', title: 'Activity log', href: '/admin/activity', icon: icon(GaugeIcon) },
  { id: 'p-settings', title: 'Settings', href: '/admin/settings', icon: icon(GaugeIcon) },
];

const HIT_GROUPS: { kind: SearchHit['kind']; label: string; icon: React.ReactNode }[] = [
  { kind: 'booking', label: 'Bookings', icon: icon(TicketIcon) },
  { kind: 'customer', label: 'Customers', icon: icon(UserCircleIcon) },
  { kind: 'inquiry', label: 'Inquiries', icon: icon(TrayIcon) },
  { kind: 'tour', label: 'Tours', icon: icon(MountainsIcon) },
];

const match = (q: string, e: Entry) => `${e.title} ${e.keywords ?? ''}`.toLowerCase().includes(q.toLowerCase());

/** ⌘K / Ctrl+K: jump to any page, booking, customer, inquiry or tour. */
export function CommandMenu() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [isMac, setIsMac] = useState(true);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setHits([]);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      searchAdmin(q)
        .then((r) => live && setHits(r))
        .catch(() => live && setHits([]));
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const groups = useMemo<Group[]>(() => {
    const q = query.trim();
    const out: Group[] = [];
    for (const g of HIT_GROUPS) {
      const items = hits.filter((h) => h.kind === g.kind).map((h) => ({ id: h.id, title: h.title, description: h.description, href: h.href, icon: g.icon }));
      if (items.length) out.push({ label: g.label, items });
    }
    const actions = q ? ACTIONS.filter((a) => match(q, a)) : ACTIONS;
    const pages = q ? PAGES.filter((p) => match(q, p)) : PAGES;
    if (actions.length) out.push({ label: 'Actions', items: actions });
    if (pages.length) out.push({ label: 'Go to', items: pages });
    return out;
  }, [hits, query]);

  function go(entry: Entry, newTab = false) {
    setOpen(false);
    if (newTab) window.open(entry.href, '_blank', 'noopener');
    else router.push(entry.href);
  }

  return (
    <>
      <Button variant="secondary" size="sm" icon={<MagnifyingGlassIcon />} onClick={() => setOpen(true)} className="w-9 justify-center px-0 sm:w-56 sm:justify-start sm:px-2.5" aria-label="Search">
        <span className="hidden flex-1 text-left text-kumo-subtle sm:inline">Search…</span>
        <kbd className="hidden rounded border border-kumo-line px-1 font-sans text-[11px] text-kumo-subtle sm:inline">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </Button>

      <CommandPalette.Root<Group, Entry>
        open={open}
        onOpenChange={setOpen}
        items={groups}
        value={query}
        onValueChange={setQuery}
        itemToStringValue={(g) => g.label}
        filter={() => true}
        getSelectableItems={(gs) => gs.flatMap((g) => g.items)}
        onSelect={(item, { newTab }) => go(item, newTab)}
      >
        <CommandPalette.Input placeholder="Search bookings, customers, inquiries, tours… or type a page" />
        <CommandPalette.List>
          <CommandPalette.Results>
            {(group: Group) => (
              <CommandPalette.Group key={group.label} items={group.items}>
                <CommandPalette.GroupLabel>{group.label}</CommandPalette.GroupLabel>
                <CommandPalette.Items>
                  {(item: Entry) => (
                    <CommandPalette.ResultItem key={item.id} title={item.title} description={item.description} icon={item.icon} value={item} onClick={(e) => go(item, e.metaKey || e.ctrlKey)} />
                  )}
                </CommandPalette.Items>
              </CommandPalette.Group>
            )}
          </CommandPalette.Results>
          <CommandPalette.Empty>{query.trim().length >= 2 ? 'Nothing found' : 'Type to search'}</CommandPalette.Empty>
        </CommandPalette.List>
        <CommandPalette.Footer>
          <span className="text-xs text-kumo-subtle">↑↓ to move · Enter to open · {isMac ? '⌘' : 'Ctrl'}+Enter for a new tab · Esc to close</span>
        </CommandPalette.Footer>
      </CommandPalette.Root>
    </>
  );
}
