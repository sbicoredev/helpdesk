import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  TICKET_LIST_REFRESH_MS,
  TicketListRefresh,
} from "./ticket-list-refresh";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("TicketListRefresh", () => {
  it("refreshes every 30 seconds while the tab is visible", () => {
    render(<TicketListRefresh />);
    expect(refresh).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TICKET_LIST_REFRESH_MS);
    expect(refresh).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(TICKET_LIST_REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("skips the refresh while the tab is hidden and resumes when it is shown", () => {
    render(<TicketListRefresh />);

    setVisibility("hidden");
    vi.advanceTimersByTime(TICKET_LIST_REFRESH_MS * 2);
    expect(refresh).not.toHaveBeenCalled();

    setVisibility("visible");
    vi.advanceTimersByTime(TICKET_LIST_REFRESH_MS);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("stops when the list is left", () => {
    const { unmount } = render(<TicketListRefresh />);
    unmount();

    vi.advanceTimersByTime(TICKET_LIST_REFRESH_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
  });
});
