import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

const reserveCustomerAttachment = vi.fn();
const discardCustomerAttachment = vi.fn();
const attachFirstMessageFiles = vi.fn();
const findCustomerAttachment = vi.fn();
vi.mock("./repository", () => ({
  attachFirstMessageFiles,
  discardCustomerAttachment,
  findCustomerAttachment,
  reserveCustomerAttachment,
}));

const putTicketFile = vi.fn();
const getTicketFile = vi.fn();
vi.mock("~/server/storage/ticket-files", () => ({
  getTicketFile,
  putTicketFile,
}));
vi.mock("~/lib/error-reporter", () => ({ reportError: vi.fn() }));

const {
  attachFirstFiles,
  discardCustomerAttachment: discard,
  openCustomerAttachment,
  uploadCustomerAttachment,
} = await import("./file-service");
const { LINK_CLOSED_MESSAGE } = await import("./reply-error");

const TOKEN = "A".repeat(43);
const SHA256_HEX = /^[0-9a-f]{64}$/u;
const FILE_ID = "a8000000-0000-4000-8000-000000000001";
const closedLink = () =>
  new Error("Failed query", { cause: { code: "P0002" } });

describe("uploadCustomerAttachment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    reserveCustomerAttachment.mockResolvedValue({
      id: FILE_ID,
      objectPath: "org/ticket/file.pdf",
    });
    putTicketFile.mockResolvedValue(undefined);
  });

  it("reserves under the hash of the token, then stores the object", async () => {
    const summary = await uploadCustomerAttachment({
      token: TOKEN,
      file: new File(["%PDF-1.7\n"], "invoice.pdf"),
    });

    const [hash, details] = reserveCustomerAttachment.mock.calls[0] ?? [];
    expect(hash).toMatch(SHA256_HEX);
    expect(details).toEqual({
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: 9,
    });
    expect(putTicketFile).toHaveBeenCalledExactlyOnceWith(
      "org/ticket/file.pdf",
      expect.any(Uint8Array),
      "application/pdf"
    );
    expect(summary).toMatchObject({ id: FILE_ID, fileName: "invoice.pdf" });
  });

  it("refuses a token that cannot be a link without asking the database", async () => {
    await expect(
      uploadCustomerAttachment({
        token: "short",
        file: new File(["%PDF-1.7\n"], "a.pdf"),
      })
    ).rejects.toMatchObject({ message: LINK_CLOSED_MESSAGE });
    expect(reserveCustomerAttachment).not.toHaveBeenCalled();
    expect(putTicketFile).not.toHaveBeenCalled();
  });

  it("stores nothing for a link that no longer works", async () => {
    reserveCustomerAttachment.mockRejectedValue(closedLink());

    const failure = await uploadCustomerAttachment({
      token: TOKEN,
      file: new File(["%PDF-1.7\n"], "a.pdf"),
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ActionError);
    expect((failure as ActionError).message).toBe(LINK_CLOSED_MESSAGE);
    expect(putTicketFile).not.toHaveBeenCalled();
  });

  it("gives the row up under the same link when Storage fails", async () => {
    putTicketFile.mockRejectedValue(new Error("storage down"));
    discardCustomerAttachment.mockResolvedValue(undefined);

    await expect(
      uploadCustomerAttachment({
        token: TOKEN,
        file: new File(["%PDF-1.7\n"], "a.pdf"),
      })
    ).rejects.toThrow("Upload failed. Please try again.");

    const [hash, id] = discardCustomerAttachment.mock.calls[0] ?? [];
    expect(hash).toBe(reserveCustomerAttachment.mock.calls[0]?.[0]);
    expect(id).toBe(FILE_ID);
  });
});

describe("discardCustomerAttachment", () => {
  beforeEach(() => vi.resetAllMocks());

  it("gives up the file under the hash of the token", async () => {
    discardCustomerAttachment.mockResolvedValue(undefined);
    await discard({ token: TOKEN, attachmentId: FILE_ID });
    const [hash, id] = discardCustomerAttachment.mock.calls[0] ?? [];
    expect(hash).toMatch(SHA256_HEX);
    expect(id).toBe(FILE_ID);
  });

  it("does nothing for a token that cannot be a link", async () => {
    await discard({ token: "short", attachmentId: FILE_ID });
    expect(discardCustomerAttachment).not.toHaveBeenCalled();
  });

  it("turns a closed link into a message the customer can act on", async () => {
    discardCustomerAttachment.mockRejectedValue(closedLink());
    await expect(
      discard({ token: TOKEN, attachmentId: FILE_ID })
    ).rejects.toMatchObject({ message: LINK_CLOSED_MESSAGE });
  });
});

describe("attachFirstFiles", () => {
  beforeEach(() => vi.resetAllMocks());

  it("attaches the files under the hash of the token", async () => {
    attachFirstMessageFiles.mockResolvedValue(undefined);
    await attachFirstFiles({ token: TOKEN, attachmentIds: [FILE_ID] });
    const [hash, ids] = attachFirstMessageFiles.mock.calls[0] ?? [];
    expect(hash).toMatch(SHA256_HEX);
    expect(hash).not.toContain(TOKEN);
    expect(ids).toEqual([FILE_ID]);
  });

  it("refuses a token that cannot be a link without asking the database", async () => {
    await expect(
      attachFirstFiles({ token: "short", attachmentIds: [FILE_ID] })
    ).rejects.toMatchObject({ message: LINK_CLOSED_MESSAGE });
    expect(attachFirstMessageFiles).not.toHaveBeenCalled();
  });

  it("explains a file that is no longer available", async () => {
    attachFirstMessageFiles.mockRejectedValue(
      new Error("Failed query", {
        cause: { code: "P0002", constraint: "attachments_unavailable" },
      })
    );
    await expect(
      attachFirstFiles({ token: TOKEN, attachmentIds: [FILE_ID] })
    ).rejects.toMatchObject({
      message:
        "One of the files is no longer available. Remove it and attach it again.",
    });
  });

  it("lets an unexpected failure through to be reported", async () => {
    const boom = new Error("boom");
    attachFirstMessageFiles.mockRejectedValue(boom);
    await expect(
      attachFirstFiles({ token: TOKEN, attachmentIds: [FILE_ID] })
    ).rejects.toBe(boom);
  });
});

describe("openCustomerAttachment", () => {
  beforeEach(() => vi.resetAllMocks());

  it("asks Storage for the path the database returned, and only then", async () => {
    const file = new Blob(["x"]);
    findCustomerAttachment.mockResolvedValue({
      objectPath: "org/ticket/file.pdf",
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
    });
    getTicketFile.mockResolvedValue(file);

    const opened = await openCustomerAttachment(TOKEN, FILE_ID);

    const [hash, id] = findCustomerAttachment.mock.calls[0] ?? [];
    expect(hash).toMatch(SHA256_HEX);
    expect(id).toBe(FILE_ID);
    expect(getTicketFile).toHaveBeenCalledExactlyOnceWith(
      "org/ticket/file.pdf"
    );
    expect(opened).toEqual({
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
      file,
    });
  });

  it("never touches Storage when the database has no such file for the link", async () => {
    findCustomerAttachment.mockResolvedValue(null);
    expect(await openCustomerAttachment(TOKEN, FILE_ID)).toBeNull();
    expect(getTicketFile).not.toHaveBeenCalled();
  });

  it("answers null for a token that cannot be a link, without a query", async () => {
    expect(await openCustomerAttachment("short", FILE_ID)).toBeNull();
    expect(findCustomerAttachment).not.toHaveBeenCalled();
  });

  it("answers null for an object that is missing", async () => {
    findCustomerAttachment.mockResolvedValue({
      objectPath: "org/ticket/gone.pdf",
      fileName: "gone.pdf",
      mimeType: "application/pdf",
    });
    getTicketFile.mockResolvedValue(null);
    expect(await openCustomerAttachment(TOKEN, FILE_ID)).toBeNull();
  });
});
