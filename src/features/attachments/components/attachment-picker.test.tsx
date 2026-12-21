import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AttachmentUploads } from "../hooks/use-attachment-uploads";
import { AttachmentPicker } from "./attachment-picker";

const LIMITS_HINT = /Up to 3 files of 4 MB or less: PNG, JPEG, WebP or PDF/u;

const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("~/components/ui/toast", () => ({ toast }));

const uploads = (overrides: Partial<AttachmentUploads> = {}) =>
  ({
    items: [],
    add: vi.fn(() => 0),
    remove: vi.fn(),
    reset: vi.fn(),
    attachmentIds: [],
    isUploading: false,
    isFull: false,
    ...overrides,
  }) as AttachmentUploads;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("AttachmentPicker", () => {
  it("states what it takes", () => {
    render(<AttachmentPicker uploads={uploads()} />);

    expect(screen.getByLabelText("Attachments")).toHaveAttribute("multiple");
    expect(screen.getByLabelText("Attachments")).toHaveAttribute(
      "accept",
      "image/png,image/jpeg,image/webp,application/pdf"
    );
    expect(screen.getByText(LIMITS_HINT)).toBeVisible();
  });

  it("hands the chosen files over and tells the person when some were left out", async () => {
    const state = uploads({ add: vi.fn(() => 1) });
    const user = userEvent.setup();
    render(<AttachmentPicker uploads={state} />);

    await user.upload(screen.getByLabelText("Attachments"), [
      new File(["a"], "a.png", { type: "image/png" }),
      new File(["b"], "b.png", { type: "image/png" }),
    ]);

    expect(state.add).toHaveBeenCalledOnce();
    expect(vi.mocked(state.add).mock.calls[0]?.[0]).toHaveLength(2);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Attach up to 3 files to a message.",
      })
    );
  });

  it("stays quiet when every file had room", async () => {
    const user = userEvent.setup();
    render(<AttachmentPicker uploads={uploads()} />);

    await user.upload(
      screen.getByLabelText("Attachments"),
      new File(["a"], "a.png", { type: "image/png" })
    );

    expect(toast.add).not.toHaveBeenCalled();
  });

  it("lists each file with its size and state, and removes the one asked for", async () => {
    const state = uploads({
      items: [
        { key: "0", name: "scan.pdf", sizeBytes: 2048, state: "uploading" },
        { key: "1", name: "shot.png", sizeBytes: 100, state: "ready", id: "x" },
        {
          key: "2",
          name: "huge.png",
          sizeBytes: 9_000_000,
          state: "failed",
          error: "Larger than 4 MB.",
        },
      ],
    });
    const user = userEvent.setup();
    render(<AttachmentPicker uploads={state} />);

    expect(screen.getByText("scan.pdf")).toBeVisible();
    expect(screen.getByText("2 KB")).toBeVisible();
    expect(screen.getByText("Uploading…")).toBeVisible();
    expect(screen.getByText("Ready")).toBeVisible();
    expect(screen.getByText("Larger than 4 MB.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Remove shot.png" }));

    expect(state.remove).toHaveBeenCalledExactlyOnceWith("1");
  });

  it("stops taking files once three are listed or while disabled", () => {
    const { rerender } = render(
      <AttachmentPicker uploads={uploads({ isFull: true })} />
    );
    expect(screen.getByLabelText("Attachments")).toBeDisabled();

    rerender(<AttachmentPicker disabled uploads={uploads()} />);
    expect(screen.getByLabelText("Attachments")).toBeDisabled();
  });

  it("says a queued file goes with the message", () => {
    render(
      <AttachmentPicker
        uploads={uploads({
          items: [{ key: "1", name: "a.png", sizeBytes: 10, state: "queued" }],
        })}
      />
    );

    expect(screen.getByText("Sent with your message")).toBeVisible();
  });
});
