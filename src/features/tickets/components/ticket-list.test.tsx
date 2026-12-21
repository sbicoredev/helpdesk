import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TicketList } from "./ticket-list";

const renderEmpty = (props: Partial<Parameters<typeof TicketList>[0]> = {}) =>
  render(
    <TicketList
      filters={{}}
      hasOlder={false}
      page={1}
      publicPageUrl="https://helpdesk.example/support/acme"
      tickets={[]}
      {...props}
    />
  );

describe("TicketList with nothing to show", () => {
  it("says where requests come from when there are no tickets at all", () => {
    renderEmpty();

    expect(screen.getByText("No tickets yet")).toBeInTheDocument();
    expect(
      screen.getByText("helpdesk.example/support/acme", { exact: false })
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("offers to clear the filters", () => {
    renderEmpty({ filters: { status: "resolved", sort: "due" } });

    expect(
      screen.getByText("No ticket matches these filters")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/dashboard/tickets"
    );
  });

  it("says nothing matched a search, and clears only the search", () => {
    renderEmpty({ filters: { query: "teapot", status: "open" } });

    expect(
      screen.getByText("No ticket matches your search")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear search" })).toHaveAttribute(
      "href",
      "/dashboard/tickets?status=open"
    );
  });

  it("goes back to the first page from one past the end, keeping the search", () => {
    renderEmpty({ page: 4, filters: { query: "teapot" } });

    expect(screen.getByText("No more tickets")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to the latest" })
    ).toHaveAttribute("href", "/dashboard/tickets?q=teapot");
  });
});
