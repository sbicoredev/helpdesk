import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { storePendingFile } from "./store-pending-file";

const putTicketFile = vi.hoisted(() => vi.fn());
const reportError = vi.hoisted(() => vi.fn());
vi.mock("~/server/storage/ticket-files", () => ({ putTicketFile }));
vi.mock("~/lib/error-reporter", () => ({ reportError }));

const pdf = () => new File(["%PDF-1.7\n"], "invoice.pdf");

const setup = () => {
  const reserve = vi
    .fn()
    .mockResolvedValue({ id: "file-1", objectPath: "org/ticket/file-1.pdf" });
  const discard = vi.fn().mockResolvedValue(undefined);
  return { reserve, discard };
};

describe("storePendingFile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    putTicketFile.mockResolvedValue(undefined);
  });

  it("reserves a row with what the bytes prove, then stores the object", async () => {
    const { reserve, discard } = setup();

    const summary = await storePendingFile(pdf(), { reserve, discard });

    expect(reserve).toHaveBeenCalledExactlyOnceWith({
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: 9,
    });
    expect(putTicketFile).toHaveBeenCalledExactlyOnceWith(
      "org/ticket/file-1.pdf",
      expect.any(Uint8Array),
      "application/pdf"
    );
    expect(summary).toEqual({
      id: "file-1",
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: 9,
    });
    expect(discard).not.toHaveBeenCalled();
  });

  it("reserves nothing for a file that is not an accepted type", async () => {
    const { reserve, discard } = setup();
    const html = new File(["<!doctype html>"], "a.png", { type: "image/png" });

    await expect(storePendingFile(html, { reserve, discard })).rejects.toThrow(
      ActionError
    );

    expect(reserve).not.toHaveBeenCalled();
    expect(putTicketFile).not.toHaveBeenCalled();
  });

  it("stores nothing when the row cannot be reserved", async () => {
    const { reserve, discard } = setup();
    reserve.mockRejectedValue(new ActionError("That ticket no longer exists."));

    await expect(storePendingFile(pdf(), { reserve, discard })).rejects.toThrow(
      "That ticket no longer exists."
    );

    expect(putTicketFile).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
  });

  it("gives the row up at once when Storage fails", async () => {
    const { reserve, discard } = setup();
    putTicketFile.mockRejectedValue(new Error("storage down"));

    await expect(storePendingFile(pdf(), { reserve, discard })).rejects.toThrow(
      "Upload failed. Please try again."
    );

    expect(discard).toHaveBeenCalledExactlyOnceWith("file-1");
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      scope: "attachment-upload",
    });
  });

  it("still reports the upload failure when giving the row up fails too", async () => {
    const { reserve, discard } = setup();
    putTicketFile.mockRejectedValue(new Error("storage down"));
    discard.mockRejectedValue(new Error("db down"));

    await expect(storePendingFile(pdf(), { reserve, discard })).rejects.toThrow(
      "Upload failed. Please try again."
    );

    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      scope: "attachment-discard",
    });
  });
});
