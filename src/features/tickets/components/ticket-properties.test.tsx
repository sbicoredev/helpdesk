import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "~/components/ui/toast";

import type { Assignee } from "../types";
import { TicketProperties } from "./ticket-properties";

const mutateAsync = vi.hoisted(() => vi.fn());
vi.mock("../hooks/use-update-ticket", () => ({
  useUpdateTicket: () => ({
    mutateAsync,
    isPending: false,
    variables: undefined,
  }),
}));
vi.mock("~/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

const TICKET_ID = "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42";
const ME = "3d2f8a6c-91b4-4c7e-8a15-6e0b7d94c2f1";
const COLLEAGUE = "9b1c5e7a-2d84-4a63-b0f9-1e6c3a8d7b25";

const assignees: Assignee[] = [
  { userId: ME, name: "Alice" },
  { userId: COLLEAGUE, name: "Bob" },
];

const setup = (assigneeId: string | null = null) => {
  const user = userEvent.setup();
  render(
    <TicketProperties
      assigneeId={assigneeId}
      assignees={assignees}
      currentUserId={ME}
      priority="normal"
      status="open"
      ticketId={TICKET_ID}
    />
  );
  return user;
};

const pick = async (
  user: ReturnType<typeof userEvent.setup>,
  field: string,
  option: string
) => {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
};

beforeEach(() => {
  vi.resetAllMocks();
  mutateAsync.mockResolvedValue({});
});

describe("TicketProperties", () => {
  it("shows the ticket's current values", () => {
    setup(COLLEAGUE);

    expect(screen.getByRole("combobox", { name: "Status" })).toHaveTextContent(
      "Open"
    );
    expect(
      screen.getByRole("combobox", { name: "Priority" })
    ).toHaveTextContent("Normal");
    expect(
      screen.getByRole("combobox", { name: "Assigned to" })
    ).toHaveTextContent("Bob");
  });

  it("shows Unassigned when nobody has the ticket", () => {
    setup();

    expect(
      screen.getByRole("combobox", { name: "Assigned to" })
    ).toHaveTextContent("Unassigned");
  });

  it("saves a status on its own", async () => {
    const user = setup();

    await pick(user, "Status", "Resolved");

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        status: "resolved",
      })
    );
    expect(toast.add).toHaveBeenCalledWith({
      type: "success",
      description: "Status updated.",
    });
  });

  it("saves a priority on its own", async () => {
    const user = setup();

    await pick(user, "Priority", "Urgent");

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        priority: "urgent",
      })
    );
  });

  it("assigns to a member by id and marks the signed-in user", async () => {
    const user = setup();

    await user.click(screen.getByRole("combobox", { name: "Assigned to" }));
    expect(
      await screen.findByRole("option", { name: "Alice (you)" })
    ).toBeVisible();
    await user.click(screen.getByRole("option", { name: "Bob" }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        assigneeId: COLLEAGUE,
      })
    );
  });

  it("sends null for Unassigned", async () => {
    const user = setup(COLLEAGUE);

    await pick(user, "Assigned to", "Unassigned");

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        assigneeId: null,
      })
    );
    expect(toast.add).toHaveBeenCalledWith({
      type: "success",
      description: "Ticket unassigned.",
    });
  });

  it("sends nothing when the current value is picked again", async () => {
    const user = setup();

    await pick(user, "Status", "Open");

    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("shows what the server refused", async () => {
    mutateAsync.mockResolvedValue({
      serverError: "That person is not in your workspace.",
    });
    const user = setup();

    await pick(user, "Assigned to", "Bob");

    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith({
        type: "error",
        description: "That person is not in your workspace.",
      })
    );
  });
});
