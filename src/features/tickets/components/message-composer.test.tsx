import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MessageComposer } from "./message-composer";

const mutateAsync = vi.hoisted(() => vi.fn());
vi.mock("../hooks/use-post-message", () => ({
  usePostMessage: () => ({ mutateAsync }),
}));
vi.mock("~/components/ui/toast", () => ({ toast: { add: vi.fn() } }));
const reportReplying = vi.hoisted(() => vi.fn());
vi.mock("~/features/presence", () => ({
  useReportReplying: () => reportReplying,
}));

const uploads = vi.hoisted(() => ({
  items: [] as unknown[],
  add: vi.fn(),
  remove: vi.fn(),
  reset: vi.fn(),
  attachmentIds: [] as string[],
  isUploading: false,
  isFull: false,
}));
vi.mock("~/features/attachments/hooks/use-reply-attachments", () => ({
  useReplyAttachments: () => uploads,
}));

const TICKET_ID = "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42";

const setup = () => {
  const user = userEvent.setup();
  render(<MessageComposer requesterName="Pat" ticketId={TICKET_ID} />);
  return user;
};

beforeEach(() => {
  vi.resetAllMocks();
  mutateAsync.mockResolvedValue({});
  uploads.items = [];
  uploads.attachmentIds = [];
  uploads.isUploading = false;
  uploads.isFull = false;
});

describe("MessageComposer", () => {
  it("starts as a reply that leaves the ticket waiting for the customer", () => {
    setup();

    expect(screen.getByLabelText("Reply to Pat")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send reply" })).toBeVisible();
    expect(screen.getByText("Waiting for reply")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Reply to customer" })
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("turns into a private note that says so and has no status to set", async () => {
    const user = setup();

    await user.click(screen.getByRole("button", { name: "Private note" }));

    expect(screen.getByLabelText("Private note")).toBeInTheDocument();
    expect(
      screen.getByText("Only your team can see this. The customer cannot.")
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Add private note" })
    ).toBeVisible();
    expect(screen.queryByText("After sending, set the ticket to")).toBeNull();
    expect(screen.queryByRole("button", { name: "Send reply" })).toBeNull();
  });

  it("sends a reply, trimmed by the server, with the chosen status", async () => {
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Unplug it.");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        body: "Unplug it.",
        isInternal: false,
        status: "pending",
        attachmentIds: [],
      })
    );
  });

  it("sends a note as internal and without a status, then goes back to a reply", async () => {
    const user = setup();

    await user.click(screen.getByRole("button", { name: "Private note" }));
    await user.type(
      screen.getByLabelText("Private note"),
      "Check the warranty."
    );
    await user.click(screen.getByRole("button", { name: "Add private note" }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        body: "Check the warranty.",
        isInternal: true,
        status: undefined,
        attachmentIds: [],
      })
    );
    const box = await screen.findByLabelText("Reply to Pat");
    expect(box).toHaveValue("");
  });

  it("does not send an empty message", async () => {
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "   ");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("shows what the server refused and keeps the text", async () => {
    mutateAsync.mockResolvedValue({
      serverError: "That ticket no longer exists.",
    });
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    expect(
      await screen.findByText("That ticket no longer exists.")
    ).toBeVisible();
    expect(screen.getByLabelText("Reply to Pat")).toHaveValue("Hello");
  });

  it("reports a reply in progress, and stops when the text is cleared", async () => {
    const user = setup();
    const box = screen.getByLabelText("Reply to Pat");

    await user.type(box, "Hi");
    expect(reportReplying).toHaveBeenLastCalledWith(true);

    await user.clear(box);
    expect(reportReplying).toHaveBeenLastCalledWith(false);
  });

  it("does not report whitespace or a private note as replying", async () => {
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "   ");
    expect(reportReplying).toHaveBeenLastCalledWith(false);

    await user.type(screen.getByLabelText("Reply to Pat"), "Draft");
    expect(reportReplying).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole("button", { name: "Private note" }));
    expect(reportReplying).toHaveBeenLastCalledWith(false);
  });

  it("stops reporting once the reply is sent", async () => {
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Unplug it.");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
    await waitFor(() => expect(reportReplying).toHaveBeenLastCalledWith(false));
  });

  it("keeps reporting a reply the server refused, since the text is still there", async () => {
    mutateAsync.mockResolvedValue({ serverError: "Nope." });
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    await screen.findByText("Nope.");
    expect(reportReplying).toHaveBeenLastCalledWith(true);
  });

  it("sends the files that are ready with the message, then forgets them", async () => {
    uploads.attachmentIds = ["a8000000-0000-4000-8000-000000000001"];
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Here it is.");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
        ticketId: TICKET_ID,
        body: "Here it is.",
        isInternal: false,
        status: "pending",
        attachmentIds: ["a8000000-0000-4000-8000-000000000001"],
      })
    );
    await waitFor(() => expect(uploads.reset).toHaveBeenCalledOnce());
  });

  it("keeps the files when the message is refused", async () => {
    mutateAsync.mockResolvedValue({ serverError: "No longer available." });
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Here it is.");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    expect(await screen.findByText("No longer available.")).toBeVisible();
    expect(uploads.reset).not.toHaveBeenCalled();
  });

  it("cannot be sent while a file is still uploading", async () => {
    uploads.isUploading = true;
    const user = setup();

    await user.type(screen.getByLabelText("Reply to Pat"), "Wait for it.");

    expect(screen.getByRole("button", { name: "Send reply" })).toBeDisabled();
  });
});
