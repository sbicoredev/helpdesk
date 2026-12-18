import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TicketFilterBar } from "./ticket-filter-bar";

const hrefOf = (name: string) =>
  screen.getByRole("link", { name }).getAttribute("href");

describe("TicketFilterBar", () => {
  it("marks the unfiltered options as current when no filter is set", () => {
    render(<TicketFilterBar filters={{}} />);

    expect(screen.getByRole("link", { name: "Any status" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(screen.getByRole("link", { name: "Anyone" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(screen.getByRole("link", { name: "Open" })).not.toHaveAttribute(
      "aria-current"
    );
  });

  it("marks the chosen filters as current", () => {
    render(<TicketFilterBar filters={{ status: "pending", assignee: "me" }} />);

    expect(
      screen.getByRole("link", { name: "Waiting for reply" })
    ).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Mine" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(
      screen.getByRole("link", { name: "Any status" })
    ).not.toHaveAttribute("aria-current");
  });

  it("changes one filter and keeps the other", () => {
    render(<TicketFilterBar filters={{ status: "open", assignee: "me" }} />);

    expect(hrefOf("Resolved")).toBe(
      "/dashboard/tickets?status=resolved&assignee=me"
    );
    expect(hrefOf("Unassigned")).toBe(
      "/dashboard/tickets?status=open&assignee=unassigned"
    );
    expect(hrefOf("Any status")).toBe("/dashboard/tickets?assignee=me");
    expect(hrefOf("Anyone")).toBe("/dashboard/tickets?status=open");
  });

  it("offers the target filter and the order, with the plain list current", () => {
    render(<TicketFilterBar filters={{}} />);

    expect(screen.getByRole("link", { name: "Any" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(
      screen.getByRole("link", { name: "Latest activity" })
    ).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Overdue" })).not.toHaveAttribute(
      "aria-current"
    );
    expect(hrefOf("Overdue")).toBe("/dashboard/tickets?targets=overdue");
    expect(hrefOf("Due soonest")).toBe("/dashboard/tickets?sort=due");
  });

  it("marks the chosen target filter and order, and keeps every other choice", () => {
    render(
      <TicketFilterBar
        filters={{ status: "open", targets: "overdue", sort: "due" }}
      />
    );

    expect(screen.getByRole("link", { name: "Overdue" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(screen.getByRole("link", { name: "Due soonest" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(hrefOf("Any")).toBe("/dashboard/tickets?status=open&sort=due");
    expect(hrefOf("Latest activity")).toBe(
      "/dashboard/tickets?status=open&targets=overdue"
    );
    expect(hrefOf("Resolved")).toBe(
      "/dashboard/tickets?status=resolved&targets=overdue&sort=due"
    );
  });

  it("is one labelled navigation with a group for each choice", () => {
    render(<TicketFilterBar filters={{}} />);

    const nav = screen.getByRole("navigation", { name: "Filter tickets" });
    expect(within(nav).getAllByRole("group")).toHaveLength(4);
  });
});
