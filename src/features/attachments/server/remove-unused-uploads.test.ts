import { beforeEach, describe, expect, it, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
const removeTicketFiles = vi.hoisted(() => vi.fn());
vi.mock("~/server/db/client", () => ({
  asServer: (run: (db: unknown) => unknown) => run({ execute }),
}));
vi.mock("~/server/storage/ticket-files", () => ({ removeTicketFiles }));

const { removeUnusedUploads } = await import("./remove-unused-uploads");

const claimed = [
  { id: "a8000000-0000-4000-8000-000000000001", object_path: "o/t/one.png" },
  { id: "a8000000-0000-4000-8000-000000000002", object_path: "o/t/two.pdf" },
];

beforeEach(() => {
  vi.resetAllMocks();
});

describe("removeUnusedUploads", () => {
  it("removes the claimed objects, then their rows", async () => {
    execute
      .mockResolvedValueOnce({ rows: claimed })
      .mockResolvedValueOnce({ rows: [{ removed: 2 }] });

    expect(await removeUnusedUploads()).toEqual({ removed: 2 });
    expect(removeTicketFiles).toHaveBeenCalledExactlyOnceWith([
      "o/t/one.png",
      "o/t/two.pdf",
    ]);
    expect(execute).toHaveBeenCalledTimes(2);
    const [claimedAt = 0, deletedAt = 0] = execute.mock.invocationCallOrder;
    const [removedAt = 0] = removeTicketFiles.mock.invocationCallOrder;
    expect(removedAt).toBeGreaterThan(claimedAt);
    expect(removedAt).toBeLessThan(deletedAt);
  });

  it("does nothing more when there is nothing to remove", async () => {
    execute.mockResolvedValue({ rows: [] });

    expect(await removeUnusedUploads()).toEqual({ removed: 0 });
    expect(removeTicketFiles).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledOnce();
  });

  it("keeps the rows when Storage fails, so they are tried again", async () => {
    execute.mockResolvedValue({ rows: claimed });
    removeTicketFiles.mockRejectedValue(new Error("storage down"));

    await expect(removeUnusedUploads()).rejects.toThrow("storage down");
    expect(execute).toHaveBeenCalledOnce();
  });
});
