import type { ReactNode } from "react";

/** The title of a dashboard page, with room for one line about it. */
export const PageHeader = ({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div className="space-y-1">
      <h1 className="text-2xl lg:text-2xl">{title}</h1>
      {description ? (
        <p className="text-sm text-muted-foreground">{description}</p>
      ) : null}
    </div>
    {actions}
  </div>
);
