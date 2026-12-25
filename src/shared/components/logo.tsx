import { siteConfig } from "~/configs/site-config";
import { cn } from "~/lib/utils";

/** A speech bubble cut like a ticket stub. Also drawn in public/icon.svg. */
export const LogoMark = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={cn("size-8 shrink-0 text-primary", className)}
    viewBox="0 0 32 32"
  >
    <rect fill="currentColor" height="32" rx="8" width="32" />
    <path
      className="fill-primary-foreground"
      d="M9 7h14a2 2 0 0 1 2 2v3.5a2.5 2.5 0 0 0 0 5V20a2 2 0 0 1-2 2h-8l-5 4v-4H9a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5V9a2 2 0 0 1 2-2Z"
    />
  </svg>
);

/** The mark beside the product's name, wherever the product names itself. */
export const Logo = ({ className }: { className?: string }) => (
  <span className={cn("inline-flex items-center gap-2.5", className)}>
    <LogoMark />
    <span className="text-lg font-bold tracking-tight text-foreground">
      {siteConfig.name}
    </span>
  </span>
);
