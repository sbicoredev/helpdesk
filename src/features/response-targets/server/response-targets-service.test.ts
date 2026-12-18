import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

const listTargets = vi.hoisted(() => vi.fn());
const updateTarget = vi.hoisted(() => vi.fn());
vi.mock("./repository", () => ({ listTargets, updateTarget }));
vi.mock("~/server/db/client", () => ({
  withRls: (_claims: unknown, run: (tx: unknown) => unknown) => run({}),
}));

const { getResponseTargets, saveResponseTargets } = await import(
  "./response-targets-service"
);

const claims = { sub: "user-id" } as JwtPayload;
const targets = [
  { priority: "urgent", firstResponseMinutes: 60, resolutionMinutes: 480 },
  { priority: "high", firstResponseMinutes: 240, resolutionMinutes: 1440 },
  { priority: "normal", firstResponseMinutes: 480, resolutionMinutes: 4320 },
  { priority: "low", firstResponseMinutes: 1440, resolutionMinutes: 10_080 },
] as const;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getResponseTargets", () => {
  it("reads the targets of the company", async () => {
    listTargets.mockResolvedValue([...targets]);

    expect(await getResponseTargets(claims, "org")).toEqual([...targets]);
    expect(listTargets).toHaveBeenCalledWith({}, "org");
  });
});

describe("saveResponseTargets", () => {
  it("writes the four targets for the company", async () => {
    updateTarget.mockResolvedValue(true);

    await saveResponseTargets(claims, "org", { targets: [...targets] });

    expect(updateTarget).toHaveBeenCalledTimes(4);
    expect(updateTarget).toHaveBeenCalledWith({}, "org", targets[0]);
    expect(updateTarget).toHaveBeenCalledWith({}, "org", targets[3]);
  });

  it("refuses, and so rolls back, when the database changed no row", async () => {
    updateTarget.mockResolvedValue(false);

    await expect(
      saveResponseTargets(claims, "org", { targets: [...targets] })
    ).rejects.toThrow(ActionError);
  });

  it("explains a constraint the database refused", async () => {
    updateTarget.mockRejectedValue(
      Object.assign(new Error("Failed query"), {
        cause: Object.assign(new Error("check"), {
          code: "23514",
          constraint: "response_targets_first_before_resolution",
        }),
      })
    );

    await expect(
      saveResponseTargets(claims, "org", { targets: [...targets] })
    ).rejects.toThrow("after the resolution");
  });

  it("does not hide a failure it cannot explain", async () => {
    const failure = new Error("connection lost");
    updateTarget.mockRejectedValue(failure);

    await expect(
      saveResponseTargets(claims, "org", { targets: [...targets] })
    ).rejects.toBe(failure);
  });
});
