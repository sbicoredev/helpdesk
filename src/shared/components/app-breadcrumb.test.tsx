import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppBreadcrumbs } from "./app-breadcrumb";

const usePathname = vi.hoisted(() => vi.fn<() => string>());
vi.mock("next/navigation", () => ({ usePathname }));

describe("AppBreadcrumbs", () => {
  it("names a ticket page instead of showing its id", () => {
    usePathname.mockReturnValue(
      "/dashboard/tickets/a3bb8a5c-e891-43e7-8a10-ba9baca463c6"
    );

    render(<AppBreadcrumbs />);

    expect(screen.getByText("Ticket")).toBeInTheDocument();
    expect(
      screen.queryByText("a3bb8a5c", { exact: false })
    ).not.toBeInTheDocument();
  });

  it("spells out a hyphenated segment", () => {
    usePathname.mockReturnValue("/dashboard/response-targets");

    render(<AppBreadcrumbs />);

    expect(screen.getByText("response targets")).toBeInTheDocument();
  });
});
