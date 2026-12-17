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
  });
});
