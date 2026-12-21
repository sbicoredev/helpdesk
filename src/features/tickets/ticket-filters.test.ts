import { describe, expect, it } from "vitest";

import {
  hasTicketFilters,
  parseTicketFilters,
  ticketListHref,
} from "./ticket-filters";

describe("parseTicketFilters", () => {
  it("reads a status and an assignee filter, alone or together", () => {
    expect(parseTicketFilters({ status: "pending" })).toEqual({
      status: "pending",
    });
    expect(parseTicketFilters({ assignee: "me" })).toEqual({ assignee: "me" });
    expect(
      parseTicketFilters({ status: "open", assignee: "unassigned" })
    ).toEqual({ status: "open", assignee: "unassigned" });
  });

  it("reads the target filter and the order", () => {
    expect(parseTicketFilters({ targets: "overdue" })).toEqual({
      targets: "overdue",
    });
    expect(parseTicketFilters({ sort: "due" })).toEqual({ sort: "due" });
    expect(
      parseTicketFilters({ status: "open", targets: "overdue", sort: "due" })
    ).toEqual({ status: "open", targets: "overdue", sort: "due" });
  });

  it("reads the search, tidied, alone or with the filters", () => {
    expect(parseTicketFilters({ q: "  broken   lamp " })).toEqual({
      query: "broken lamp",
    });
    expect(
      parseTicketFilters({ q: "#42", status: "open", sort: "due" })
    ).toEqual({ query: "#42", status: "open", sort: "due" });
  });

  it("has no filters when none are given", () => {
    expect(parseTicketFilters({})).toEqual({});
  });

  it.each([
    ["an unknown status", { status: "closed" }],
    ["a status in the wrong case", { status: "Open" }],
    ["an empty status", { status: "" }],
    ["a repeated status", { status: ["open", "pending"] }],
    ["an unknown assignee", { assignee: "everyone" }],
    ["an assignee id", { assignee: "3d2f8a6c-91b4-4c7e-8a15-6e0b7d94c2f1" }],
    ["a repeated assignee", { assignee: ["me", "unassigned"] }],
    ["an unknown target filter", { targets: "soon" }],
    ["a target filter in the wrong case", { targets: "Overdue" }],
    ["a repeated target filter", { targets: ["overdue", "overdue"] }],
    ["an unknown order", { sort: "oldest" }],
    ["a repeated order", { sort: ["due", "due"] }],
    ["an empty search", { q: "" }],
    ["a blank search", { q: "   " }],
    ["a repeated search", { q: ["a", "b"] }],
  ])("ignores %s", (_name, params) => {
    expect(parseTicketFilters(params)).toEqual({});
  });

  it("keeps the valid filter when the other is not", () => {
    expect(parseTicketFilters({ status: "nope", assignee: "me" })).toEqual({
      assignee: "me",
    });
  });
});

describe("ticketListHref", () => {
  it("is the plain list without filters or a page", () => {
    expect(ticketListHref({})).toBe("/dashboard/tickets");
    expect(ticketListHref({}, 1)).toBe("/dashboard/tickets");
  });

  it("keeps the target filter and the order, in a fixed order", () => {
    expect(ticketListHref({ targets: "overdue" })).toBe(
      "/dashboard/tickets?targets=overdue"
    );
    expect(ticketListHref({ sort: "due" })).toBe("/dashboard/tickets?sort=due");
    expect(
      ticketListHref(
        { sort: "due", targets: "overdue", assignee: "me", status: "open" },
        2
      )
    ).toBe(
      "/dashboard/tickets?status=open&assignee=me&targets=overdue&sort=due&page=2"
    );
  });

  it("puts the search first and encodes it", () => {
    expect(ticketListHref({ query: "broken lamp" })).toBe(
      "/dashboard/tickets?q=broken+lamp"
    );
    expect(ticketListHref({ query: "a&b=c#d", status: "open" }, 2)).toBe(
      "/dashboard/tickets?q=a%26b%3Dc%23d&status=open&page=2"
    );
  });

  it("keeps the filters and the page", () => {
    expect(ticketListHref({ status: "open" })).toBe(
      "/dashboard/tickets?status=open"
    );
    expect(ticketListHref({ status: "open", assignee: "me" }, 3)).toBe(
      "/dashboard/tickets?status=open&assignee=me&page=3"
    );
    expect(ticketListHref({}, 2)).toBe("/dashboard/tickets?page=2");
  });
});

describe("hasTicketFilters", () => {
  it("tells whether any filter is set", () => {
    expect(hasTicketFilters({})).toBe(false);
    expect(hasTicketFilters({ assignee: "unassigned" })).toBe(true);
    expect(hasTicketFilters({ status: "resolved" })).toBe(true);
    expect(hasTicketFilters({ targets: "overdue" })).toBe(true);
  });

  it("counts a search as one", () => {
    expect(hasTicketFilters({ query: "lamp" })).toBe(true);
  });

  it("does not count the order as a filter", () => {
    expect(hasTicketFilters({ sort: "due" })).toBe(false);
  });
});
