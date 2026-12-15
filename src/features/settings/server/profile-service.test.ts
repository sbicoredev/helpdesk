import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { deleteAccount } from "./profile-service";

const getMembership = vi.hoisted(() => vi.fn());
const createAuthClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
const removeAllAvatars = vi.hoisted(() => vi.fn());

vi.mock("~/features/workspaces/server/workspace-service", () => ({
  getMembership,
}));
vi.mock("~/server/supabase/clients", () => ({
  createAuthClient,
  createAdminClient,
}));
vi.mock("~/server/storage/avatars", () => ({ removeAllAvatars }));
vi.mock("~/server/db/client", () => ({ withRls: vi.fn(), asServer: vi.fn() }));

const claims = { sub: "user-id" } as JwtPayload;
const membership = (role: string) => ({
  organizationId: "org-id",
  organizationName: "Acme",
  organizationSlug: "acme",
  role,
});

describe("deleteAccount", () => {
  beforeEach(() => {
    for (const mock of [
      getMembership,
      createAuthClient,
      createAdminClient,
      removeAllAvatars,
    ]) {
      mock.mockReset();
    }
  });

  it("refuses an owner before touching Auth or Storage", async () => {
    getMembership.mockResolvedValue(membership("owner"));

    const attempt = deleteAccount({ password: "Password123" }, claims);

    await expect(attempt).rejects.toBeInstanceOf(ActionError);
    await expect(attempt).rejects.toThrow(
      "Delete it under Settings, Workspace"
    );
    expect(createAuthClient).not.toHaveBeenCalled();
    expect(removeAllAvatars).not.toHaveBeenCalled();
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each([null, membership("admin"), membership("agent")])(
    "lets %j go on to the sign-in check",
    async (found) => {
      getMembership.mockResolvedValue(found);
      const stop = new Error("stop here");
      createAuthClient.mockResolvedValue({
        auth: { getUser: () => Promise.resolve({ data: null, error: stop }) },
      });

      await expect(
        deleteAccount({ password: "Password123" }, claims)
      ).rejects.toBe(stop);
      expect(removeAllAvatars).not.toHaveBeenCalled();
    }
  );
});
