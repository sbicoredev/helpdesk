import { beforeEach, describe, expect, it, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
vi.mock("~/server/db/client", () => ({
  asServer: (run: (db: unknown) => unknown) => run({ execute }),
}));

const { deleteStaleViewers } = await import("./delete-stale-viewers");

beforeEach(() => {
  vi.resetAllMocks();
});

describe("deleteStaleViewers", () => {
  it("runs the database function and reports how many rows it removed", async () => {
    execute.mockResolvedValue({ rows: [{ removed: 2 }] });

    expect(await deleteStaleViewers()).toEqual({ removed: 2 });
    expect(execute).toHaveBeenCalledOnce();
  });

  it("does not accept an answer it does not understand", async () => {
    execute.mockResolvedValue({ rows: [{ removed: "some" }] });

    await expect(deleteStaleViewers()).rejects.toThrow();
  });
});
