import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { deleteWorkspace } from "./workspace-service";

const withRls = vi.hoisted(() => vi.fn());
vi.mock("~/server/db/client", () => ({ withRls, asServer: vi.fn() }));

const claims = { sub: "user-id" } as JwtPayload;

describe("deleteWorkspace", () => {
  beforeEach(() => withRls.mockReset());

  it.each(["", "acme", "Acme Support Desk", "Other"])(
    "refuses %j before touching the database",
    async (typed) => {
      await expect(
        deleteWorkspace(claims, "Acme Support", typed)
      ).rejects.toBeInstanceOf(ActionError);
      expect(withRls).not.toHaveBeenCalled();
    }
  );

  it("deletes when the name matches, ignoring surrounding spaces", async () => {
    withRls.mockResolvedValue(undefined);
    await deleteWorkspace(claims, "Acme Support", "  Acme Support ");
    expect(withRls).toHaveBeenCalledOnce();
  });
});
