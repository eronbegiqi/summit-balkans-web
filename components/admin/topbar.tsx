import { headers } from 'next/headers';
import { Button, LinkButton } from '@cloudflare/kumo';
import { SidebarTrigger } from '@/components/admin/kumo-parts';
import { ArrowSquareOutIcon, SignOutIcon } from '@phosphor-icons/react/ssr';
import { logout } from '@/lib/auth/actions';
import { AdminBreadcrumbs } from './breadcrumbs';
import { CommandMenu } from './command-menu';

export async function AdminTopbar() {
  const h = await headers();
  const adminName = h.get('x-admin-name') ?? 'Admin';
  const initials = adminName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-black/5 bg-kumo-recessed/85 px-4 backdrop-blur lg:px-6">
      <SidebarTrigger />
      <AdminBreadcrumbs />

      <div className="ml-auto flex items-center gap-2">
        <CommandMenu />
        <LinkButton href="/" external variant="ghost" size="sm" icon={<ArrowSquareOutIcon />} className="hidden sm:inline-flex">
          View site
        </LinkButton>
        <div className="mx-1 hidden h-5 w-px bg-kumo-line sm:block" />
        <div
          className="flex h-7 w-7 items-center justify-center rounded-full bg-kumo-brand text-[11px] font-semibold text-white"
          aria-hidden
        >
          {initials}
        </div>
        <span className="hidden text-sm font-medium text-kumo-default md:block">{adminName}</span>
        <form action={logout}>
          <Button type="submit" variant="ghost" size="sm" icon={<SignOutIcon />}>
            Sign out
          </Button>
        </form>
      </div>
    </header>
  );
}
