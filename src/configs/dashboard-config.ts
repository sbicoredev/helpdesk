import type { LucideIcon } from "lucide-react";
import { LucideLayoutDashboard, SettingsIcon } from "lucide-react";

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
