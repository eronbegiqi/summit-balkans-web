import { Banner } from '@cloudflare/kumo';
import { SidebarProvider } from '@/components/admin/kumo-parts';
import { WifiSlashIcon } from '@phosphor-icons/react/ssr';
import { AdminSidebar } from '@/components/admin/sidebar';
import { AdminTopbar } from '@/components/admin/topbar';
import { KumoProvider } from '@/components/admin/kumo-provider';
import { getNewBookingsCount, getNewInquiriesCount } from '@/lib/db/queries/dashboard';
import { isDbOffline } from '@/lib/db/cache';

// Admin routes must never be statically prerendered — they require auth + live DB
export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [newBookingsCount, newInquiriesCount] = await Promise.all([
    getNewBookingsCount(),
    getNewInquiriesCount(),
  ]);

  // The count queries above just hit the DB; if they failed to connect, we're
  // serving cached snapshots and should tell the admin the data may be stale.
  const offline = isDbOffline();

  return (
    <div className="kumo-admin min-h-screen bg-kumo-recessed font-inter text-base text-kumo-default">
      <KumoProvider>
        <SidebarProvider defaultOpen collapsible="icon" mobileBreakpoint={1024}>
          <AdminSidebar newBookingsCount={newBookingsCount} newInquiriesCount={newInquiriesCount} />
          <div className="flex min-w-0 flex-1 flex-col">
            <AdminTopbar />
            {offline && (
              <Banner
                variant="alert"
                icon={<WifiSlashIcon weight="bold" />}
                title="You're offline"
                description="Showing the last data loaded while connected. Changes can't be saved until the connection is back."
                className="rounded-none border-x-0 border-t-0"
              />
            )}
            <main id="main-content" className="mx-auto w-full max-w-[1400px] flex-1 p-4 lg:p-8">
              {children}
            </main>
          </div>
        </SidebarProvider>
      </KumoProvider>
    </div>
  );
}
