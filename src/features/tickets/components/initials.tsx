import { cn } from "~/lib/utils";

const SPACES = /\s+/u;

/**
 * A person as their initials. Decoration only: the name is always written
 * beside it, so screen readers skip this.
 */
export const Initials = ({
  name,
  className,
}: {
  name: string;
  className?: string;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground uppercase",
      className
    )}
  >
    {name
      .trim()
      .split(SPACES)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")}
  </span>
);
