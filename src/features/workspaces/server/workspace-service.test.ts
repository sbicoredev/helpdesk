import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import {
  acceptInvitation,
  changeMemberRole,
  deleteWorkspace,
  getTeam,
  inviteMember,
  removeMember,
} from "./workspace-service";

const withRls = vi.hoisted(() => vi.fn());
const removeTicketFiles = vi.hoisted(() => vi.fn());
const reportError = vi.hoisted(() => vi.fn());
vi.mock("~/server/db/client", () => ({ withRls, asServer: vi.fn() }));
vi.mock("~/server/storage/ticket-files", () => ({ removeTicketFiles }));
vi.mock("~/lib/error-reporter", () => ({ reportError }));

const claims = { sub: "user-id" } as JwtPayload;

describe("deleteWorkspace", () => {
  const remove = () => deleteWorkspace(claims, "Acme Support", "Acme Support");

  beforeEach(() => {
    vi.resetAllMocks();
    removeTicketFiles.mockResolvedValue(undefined);
  });

  it.each(["", "acme", "Acme Support Desk", "Other"])(
    "refuses %j before touching the database",
    async (typed) => {
      await expect(
        deleteWorkspace(claims, "Acme Support", typed)
      ).rejects.toBeInstanceOf(ActionError);
      expect(withRls).not.toHaveBeenCalled();
      expect(removeTicketFiles).not.toHaveBeenCalled();
    }
  );

  it("deletes when the name matches, ignoring surrounding spaces", async () => {
    withRls.mockResolvedValue({ rows: [{ paths: [] }] });
    await deleteWorkspace(claims, "Acme Support", "  Acme Support ");
    expect(withRls).toHaveBeenCalledOnce();
    expect(removeTicketFiles).not.toHaveBeenCalled();
  });

  it("removes the files the database names, after it has deleted", async () => {
    const paths = ["org/t/one.png", "org/t/two.pdf"];
    withRls.mockResolvedValue({ rows: [{ paths }] });

    await remove();

    expect(removeTicketFiles).toHaveBeenCalledExactlyOnceWith(paths);
    expect(removeTicketFiles).toHaveBeenCalledAfter(withRls);
  });

  it("touches no file when the database refuses", async () => {
    const refused = pgError("42501");
    withRls.mockRejectedValue(refused);

    await expect(remove()).rejects.toBe(refused);
    expect(removeTicketFiles).not.toHaveBeenCalled();
  });

  it("removes a thousand at a time and reports a batch that fails", async () => {
    const paths = Array.from({ length: 2001 }, (_, n) => `org/t/${n}.png`);
    withRls.mockResolvedValue({ rows: [{ paths }] });
    removeTicketFiles.mockRejectedValueOnce(new Error("storage down"));

    await expect(remove()).resolves.toBeUndefined();

    expect(removeTicketFiles.mock.calls.map(([batch]) => batch.length)).toEqual(
      [1000, 1000, 1]
    );
    expect(reportError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      scope: "workspace-files",
      folder: "org",
    });
  });
});

const pgError = (code: string, constraint?: string) =>
  Object.assign(new Error("database error"), { code, constraint });

describe("inviteMember", () => {
  beforeEach(() => {
    withRls.mockReset();
  });

  it("turns a limit into a message the person can act on", async () => {
    withRls.mockRejectedValue(pgError("54000", "invitations_open_limit"));
    await expect(
      inviteMember(claims, { email: "erin@example.test", role: "agent" })
    ).rejects.toBeInstanceOf(ActionError);
  });

  it("lets an unexpected failure through to be reported", async () => {
    const failure = pgError("08006");
    withRls.mockRejectedValue(failure);
    await expect(
      inviteMember(claims, { email: "erin@example.test", role: "agent" })
    ).rejects.toBe(failure);
  });
});

describe("acceptInvitation", () => {
  beforeEach(() => {
    withRls.mockReset();
  });

  it("explains that the invitee already has a company in its own words", async () => {
    withRls.mockRejectedValue(pgError("23505", "memberships_pkey"));
    await expect(
      acceptInvitation(claims, "0b5f2d1c-6c44-4a3e-9d52-7a1d3c2b1a90")
    ).rejects.toThrow("You already belong to a workspace.");
  });
});

describe("changeMemberRole", () => {
  beforeEach(() => {
    withRls.mockReset();
  });

  it("explains a refusal in terms of roles", async () => {
    withRls.mockRejectedValue(pgError("42501"));
    await expect(
      changeMemberRole(claims, {
        userId: "0b5f2d1c-6c44-4a3e-9d52-7a1d3c2b1a90",
        role: "admin",
      })
    ).rejects.toThrow("Only the owner can change roles.");
  });
});

describe("removeMember", () => {
  beforeEach(() => {
    withRls.mockReset();
  });

  it("says that the member has already gone", async () => {
    withRls.mockRejectedValue(pgError("P0002"));
    await expect(
      removeMember(claims, "0b5f2d1c-6c44-4a3e-9d52-7a1d3c2b1a90")
    ).rejects.toThrow("That member is no longer in your workspace.");
  });
});

describe("getTeam", () => {
  beforeEach(() => {
    withRls.mockReset();
  });

  it("does not look for invitations when the caller is an agent", async () => {
    const select = vi.fn();
    withRls.mockImplementation((_claims, run) => run({ select }));
    select.mockReturnValue({
      from: () => ({
        innerJoin: () => ({
          where: () => ({ orderBy: () => Promise.resolve([]) }),
        }),
      }),
    });

    const team = await getTeam(claims, "org-id", false);

    expect(team).toEqual({ members: [], invitations: [] });
    expect(select).toHaveBeenCalledOnce();
  });
});
