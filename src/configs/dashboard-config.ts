import type { LucideIcon } from "lucide-react";
import {
  InboxIcon,
  LucideLayoutDashboard,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";

export type SidebarNav = {
  label: string;
  items: Array<
    | {
        title: string;
        icon: LucideIcon;
        parentUrl: string;
        items: { title: string; url: string }[];
      }
    | {
        title: string;
        icon: LucideIcon;
        url: string;
        disabled?: boolean;
        external?: boolean;
        description?: string;
      }
  >;
};

export const dashboardNav: SidebarNav[] = [
  {
    label: "Main Menus",
    items: [
      {
        title: "Dashboard",
        icon: LucideLayoutDashboard,
        url: "/dashboard",
      },
      {
        title: "Tickets",
        icon: InboxIcon,
        url: "/dashboard/tickets",
      },
      {
        title: "Team",
        icon: UsersIcon,
        url: "/dashboard/team",
      },
      {
        title: "Settings",
        icon: SettingsIcon,
        parentUrl: "/dashboard/settings",
        items: [
          { title: "Account", url: "/dashboard/settings/account" },
          { title: "Security", url: "/dashboard/settings/security" },
          { title: "Workspace", url: "/dashboard/settings/workspace" },
        ],
      },
    ],
  },
];
