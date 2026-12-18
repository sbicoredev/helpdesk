import { beforeEach, describe, expect, it, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
vi.mock("~/server/db/client", () => ({
  asServer: (run: (db: unknown) => unknown) => run({ execute }),
}));

const { notifyMissedTargets } = await import("./notify-missed-targets");

beforeEach(() => {
  vi.resetAllMocks();
});

describe("notifyMissedTargets", () => {
  it("runs the database function and reports how many it announced", async () => {
    execute.mockResolvedValue({ rows: [{ notified: 3 }] });

    expect(await notifyMissedTargets()).toEqual({ notified: 3 });
    expect(execute).toHaveBeenCalledOnce();
  });

  it("does not accept an answer it does not understand", async () => {
    execute.mockResolvedValue({ rows: [{ notified: "many" }] });

    await expect(notifyMissedTargets()).rejects.toThrow();
  });
});
