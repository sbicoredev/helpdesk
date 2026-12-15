import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";

import { withRls } from "~/server/db/client";

import type { CreateWorkspaceInput } from "../schemas";
import type { Membership } from "../types";
import { toCreateWorkspaceError } from "./create-workspace-error";
// biome-ignore lint/performance/noNamespaceImport: repository functions read as `repository.x()` at call sites, which keeps the data-access layer visible.
import * as repository from "./repository";

export function getMembership(claims: JwtPayload): Promise<Membership | null> {
  return withRls(claims, (tx) => repository.findMembership(tx, claims.sub));
}

export async function createWorkspace(
  claims: JwtPayload,
  { name, slug }: CreateWorkspaceInput
) {
  try {
    await withRls(claims, (tx) =>
      tx.execute(sql`select private.create_workspace(${name}, ${slug})`)
    );
  } catch (error) {
    throw toCreateWorkspaceError(error) ?? error;
  }
}
