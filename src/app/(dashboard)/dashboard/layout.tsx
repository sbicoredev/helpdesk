import { AppBreadcrumbs } from "~/components/app-breadcrumb";
import { DashboardSidebar } from "~/components/dashboard-sidebar";
import { ThemeToggle } from "~/components/theme-toggle";
import { Separator } from "~/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "~/components/ui/sidebar";
import { AuthContext } from "~/contexts/auth-context";
import { NotificationTrigger } from "~/features/notification";
import { getNotificationSummary } from "~/features/notification/server/notification-service";
import { requireMembership } from "~/server/auth/guards";

type Props = {
  children: React.ReactNode;
};

export default async function DashboardLayout({ children }: Props) {
  const auth = await requireMembership();
  const notifications = await getNotificationSummary(auth.claims);

  return (
    <AuthContext value={{ user: auth.user, session: auth.session }}>
      <SidebarProvider className="h-svh overflow-hidden">
        <DashboardSidebar />
        <SidebarInset className="overflow-hidden">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-background px-4 lg:px-6">
            <SidebarTrigger className="-ms-1" />
            <Separator
              className="me-1 data-vertical:h-5 data-vertical:self-center"
              orientation="vertical"
            />
            <AppBreadcrumbs />
            <div className="ms-auto inline-flex items-center gap-1">
              <NotificationTrigger
                initialData={notifications}
                size="icon-sm"
                variant="ghost"
              />
              <ThemeToggle />
            </div>
          </header>
          <div
            className="@container/main flex-1 overflow-auto bg-muted/50"
            data-slot="dashboard-main"
          >
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AuthContext>
  );
}
