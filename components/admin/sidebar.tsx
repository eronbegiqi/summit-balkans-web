"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Sidebar, useSidebar } from "@cloudflare/kumo";
import {
  BackpackIcon,
  CalendarBlankIcon,
  CalendarDotsIcon,
  FileTextIcon,
  GaugeIcon,
  GearSixIcon,
  GlobeHemisphereWestIcon,
  ImageIcon,
  MountainsIcon,
  PulseIcon,
  StarIcon,
  TrayIcon,
  UserCircleIcon,
  UsersIcon,
  type Icon,
} from "@phosphor-icons/react";

type NavItem = { label: string; href: string; icon: Icon; badge?: number };
type NavGroup = { title?: string; items: NavItem[] };

type Props = {
  newBookingsCount: number;
  newInquiriesCount: number;
};

export function AdminSidebar({ newBookingsCount, newInquiriesCount }: Props) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  // The mobile sheet stays open across client navigations; close it once the new page is showing.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);

  const groups: NavGroup[] = [
    {
      items: [
        { label: "Dashboard", href: "/admin/dashboard", icon: GaugeIcon },
      ],
    },
    {
      title: "Sales",
      items: [
        {
          label: "Bookings",
          href: "/admin/bookings",
          icon: CalendarBlankIcon,
          badge: newBookingsCount,
        },
        {
          label: "Inquiries",
          href: "/admin/inquiries",
          icon: TrayIcon,
          badge: newInquiriesCount,
        },
        { label: "Customers", href: "/admin/customers", icon: UserCircleIcon },
      ],
    },
    {
      title: "Trips",
      items: [
        { label: "Tours", href: "/admin/tours", icon: MountainsIcon },
        {
          label: "Departures",
          href: "/admin/departures",
          icon: CalendarDotsIcon,
        },
        {
          label: "Destinations",
          href: "/admin/destinations",
          icon: GlobeHemisphereWestIcon,
        },
        { label: "Guides", href: "/admin/guides", icon: UsersIcon },
        { label: "Gear & Inventory", href: "/admin/gear", icon: BackpackIcon },
      ],
    },
    {
      title: "Website",
      items: [
        { label: "Blog", href: "/admin/blog", icon: FileTextIcon },
        { label: "Gallery", href: "/admin/gallery", icon: ImageIcon },
        { label: "Reviews", href: "/admin/reviews", icon: StarIcon },
      ],
    },
    {
      title: "Admin",
      items: [
        { label: "Activity Log", href: "/admin/activity", icon: PulseIcon },
        { label: "Settings", href: "/admin/settings", icon: GearSixIcon },
      ],
    },
  ];

  const isActive = (href: string) =>
    pathname === href ||
    (href !== "/admin/dashboard" && pathname.startsWith(`${href}/`));

  return (
    // Dark mode is scoped to the sidebar only: Kumo tokens flip under data-mode="dark".
    <Sidebar
      data-mode="dark"
      className="admin-sidebar lg:sticky lg:top-0 lg:h-svh lg:self-start"
    >
      <Sidebar.Header>
        <a
          href="/admin/dashboard"
          className="flex h-10 items-center px-2"
          aria-label="Summit Balkans admin home"
        >
          <img
            src="/logo-white.svg"
            alt="Summit Balkans"
            className="h-7 w-auto group-data-[state=collapsed]/sidebar-wrapper:hidden"
          />
        </a>
      </Sidebar.Header>
      <Sidebar.Content>
        {groups.map((group, i) => (
          <Sidebar.Group key={group.title ?? i}>
            {group.title && (
              <Sidebar.GroupLabel>{group.title}</Sidebar.GroupLabel>
            )}
            <Sidebar.Menu>
              {group.items.map(({ label, href, icon: Icon, badge }) => {
                const active = isActive(href);
                return (
                  <Sidebar.MenuItem key={href}>
                    <Sidebar.MenuButton
                      href={href}
                      active={active}
                      tooltip={label}
                      icon={
                        <Icon
                          weight={active ? "fill" : "regular"}
                          className={
                            active
                              ? "size-4 shrink-0 text-[#9be3b6]"
                              : "size-4 shrink-0 text-[#6cc391]"
                          }
                        />
                      }
                    >
                      {label}
                      {badge !== undefined && badge > 0 && (
                        <Sidebar.MenuBadge className="ml-auto">
                          {badge > 99 ? "99+" : badge}
                        </Sidebar.MenuBadge>
                      )}
                    </Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                );
              })}
            </Sidebar.Menu>
          </Sidebar.Group>
        ))}
      </Sidebar.Content>
      <Sidebar.Footer>
        <Sidebar.Rail />
      </Sidebar.Footer>
    </Sidebar>
  );
}
