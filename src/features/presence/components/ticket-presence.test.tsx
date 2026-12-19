import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PresenceResponse } from "../schemas";
import { TicketPresence, useReportReplying } from "./ticket-presence";

type PresenceState = {
  data: PresenceResponse | undefined;
  isError: boolean;
};

const useTicketPresence = vi.hoisted(() => vi.fn());
vi.mock("../hooks/use-ticket-presence", () => ({ useTicketPresence }));

const TICKET_ID = "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42";

const answer = (viewers: PresenceResponse["viewers"]): PresenceState => ({
  data: { viewers, updatedAt: "2026-12-19T10:00:00.000Z" },
  isError: false,
});

const bob = {
  userId: "0b8e0f6e-62c6-4a0c-8d3b-6f2d1f0b9a11",
  name: "Bob",
  isReplying: true,
};
const fay = {
  userId: "5d0c7b1e-3f0a-4a52-9a9f-1c2b3d4e5f60",
  name: "Fay",
  isReplying: false,
};

const Typing = () => {
  const report = useReportReplying();
  const start = () => report(true);
  return (
    <button onClick={start} type="button">
      start reply
    </button>
  );
};

const setup = (state: PresenceState) => {
  useTicketPresence.mockReturnValue(state);
  render(
    <TicketPresence ticketId={TICKET_ID}>
      <Typing />
    </TicketPresence>
  );
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("TicketPresence", () => {
  it("keeps an empty status region, rendering the page, when nobody else is here", () => {
    setup(answer([]));

    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "start reply" })).toBeVisible();
  });

  it("warns, in words, that a colleague is replying", () => {
    setup(answer([bob, fay]));

    const region = screen.getByRole("status");
    expect(region).toHaveTextContent(
      "Bob is replying. Check with them before you send yours."
    );
    expect(region).toHaveTextContent("Fay is also viewing this ticket.");
  });

  it("only mentions a colleague who is reading, without the warning", () => {
    setup(answer([fay]));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Fay is also viewing this ticket."
    );
    expect(screen.getByRole("status")).not.toHaveTextContent("Check with them");
  });

  it("says it cannot check, instead of looking like nobody is here", () => {
    setup({ data: undefined, isError: true });

    expect(screen.getByRole("status")).toHaveTextContent(
      "Cannot check who else is on this ticket right now."
    );
  });

  it("does not show stale colleagues after a failed poll", () => {
    setup({ ...answer([bob]), isError: true });

    expect(screen.getByRole("status")).not.toHaveTextContent("Bob");
  });

  it("starts out not replying and reports a started reply to the query", async () => {
    const user = userEvent.setup();
    setup(answer([]));
    expect(useTicketPresence).toHaveBeenLastCalledWith(TICKET_ID, false);

    await user.click(screen.getByRole("button", { name: "start reply" }));

    expect(useTicketPresence).toHaveBeenLastCalledWith(TICKET_ID, true);
  });
});
