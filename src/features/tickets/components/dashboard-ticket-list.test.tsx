import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DashboardTicketList } from "./dashboard-ticket-list";

const link = { href: "/dashboard/tickets", label: "All tickets" };

describe("DashboardTicketList", () => {
  it("says why the list is empty and still links to the full one", () => {
    render(
      <DashboardTicketList
        empty="No tickets yet."
        link={link}
        tickets={[]}
        title="Recent activity"
      />
    );

    expect(screen.getByText("No tickets yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All tickets" })).toHaveAttribute(
      "href",
      "/dashboard/tickets"
    );
  });

  it("links each ticket and shows where its targets stand", () => {
    render(
      <DashboardTicketList
        empty="No tickets yet."
        link={link}
        tickets={[
          {
            id: "abc",
            number: 7,
            subject: "Flat tyre",
            requesterName: "Pat",
            status: "open",
            firstReply: { kind: "met" },
            resolution: { kind: "missed", lateSeconds: 7200 },
          },
        ]}
        title="Recent activity"
      />
    );

    expect(screen.getByRole("link", { name: "#7 Flat tyre" })).toHaveAttribute(
      "href",
      "/dashboard/tickets/abc"
    );
    expect(screen.getByText("Met")).toBeInTheDocument();
    expect(screen.getByText("Missed by 2 h")).toBeInTheDocument();
  });
});
