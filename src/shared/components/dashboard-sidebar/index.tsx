"use client";

import Link from "next/link";

import { LogoMark } from "~/components/logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "~/components/ui/sidebar";
import { siteConfig } from "~/configs/site-config";
import { useAuth } from "~/contexts/auth-context";

import { CommandMenu } from "./command-menu";
import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";

export const DashboardSidebar = () => {
  const { user } = useAuth();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 p-3 group-data-[collapsible=icon]:p-2">
        <Link className="flex items-center gap-2.5" href="/dashboard">
          <LogoMark />
          <span className="truncate text-lg font-bold tracking-tight text-foreground group-data-[collapsible=icon]:hidden">
            {siteConfig.name}
          </span>
        </Link>
        <CommandMenu />
      </SidebarHeader>
      <SidebarContent>
        <NavMain />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
};
