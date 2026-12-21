import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SEARCH_MAX_LENGTH } from "../search-query";
import { TicketSearch } from "./ticket-search";

const hiddenFields = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll<HTMLInputElement>('input[type="hidden"]')
  ).map(({ name, value }) => [name, value]);

describe("TicketSearch", () => {
  it("is a search form that submits to the ticket list", () => {
    const { container } = render(<TicketSearch filters={{}} />);

    const form = screen.getByRole("button", { name: "Search" }).closest("form");
    expect(form?.parentElement).toBe(container.querySelector("search"));
    expect(form).toHaveAttribute("action", "/dashboard/tickets");
    expect(form).toHaveAttribute("method", "get");
    expect(screen.getByRole("button", { name: "Search" })).toHaveAttribute(
      "type",
      "submit"
    );
  });

  it("is empty, with nothing to clear, before anyone searches", () => {
    render(<TicketSearch filters={{}} />);

    expect(
      screen.getByRole("searchbox", { name: "Search tickets" })
    ).toHaveValue("");
    expect(screen.queryByRole("link", { name: "Clear search" })).toBeNull();
  });

  it("shows the current query in a box named q and limits its length", () => {
    render(<TicketSearch filters={{ query: "broken lamp" }} />);

    const box = screen.getByRole("searchbox", { name: "Search tickets" });
    expect(box).toHaveValue("broken lamp");
    expect(box).toHaveAttribute("name", "q");
    expect(box).toHaveAttribute("maxlength", String(SEARCH_MAX_LENGTH));
  });

  it("carries the filters and the order along, and not the query twice", () => {
    const { container } = render(
      <TicketSearch
        filters={{
          query: "lamp",
          status: "open",
          assignee: "me",
          targets: "overdue",
          sort: "due",
        }}
      />
    );

    expect(hiddenFields(container)).toEqual([
      ["status", "open"],
      ["assignee", "me"],
      ["targets", "overdue"],
      ["sort", "due"],
    ]);
  });

  it("clears the search and keeps the filters", () => {
    render(<TicketSearch filters={{ query: "lamp", status: "pending" }} />);

    expect(screen.getByRole("link", { name: "Clear search" })).toHaveAttribute(
      "href",
      "/dashboard/tickets?status=pending"
    );
  });
});
