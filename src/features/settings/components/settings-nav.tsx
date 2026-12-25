"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { JSX } from "react";

import { buttonVariants } from "~/components/ui/button";
import { ScrollArea, ScrollBar } from "~/components/ui/scroll-area";
import { cn } from "~/lib/utils";

type Props = React.HTMLAttributes<HTMLElement> & {
  items: {
    href: string;
    title: string;
    icon: JSX.Element;
  }[];
};

export const SettingsNav = ({ className, items, ...props }: Props) => {
  const pathname = usePathname();

  return (
    <ScrollArea className="w-full min-w-40">
      <nav
        className={cn("flex gap-1 pb-2 lg:flex-col lg:pb-0", className)}
        {...props}
      >
        {items.map((item) => (
          <Link
            className={cn(
              buttonVariants({ variant: "ghost" }),
              pathname === item.href
                ? "bg-accent text-accent-foreground hover:bg-accent"
                : "text-muted-foreground",
              "justify-start"
            )}
            href={item.href}
            key={item.href}
          >
            <span className="me-2">{item.icon}</span>
            {item.title}
          </Link>
        ))}
      </nav>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  );
};
