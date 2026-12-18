import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";

import { ActionError } from "~/server/actions/action-error";
import { withRls } from "~/server/db/client";

import type { UpdateResponseTargetsInput } from "../schemas";
import { listTargets, updateTarget } from "./repository";
import { toResponseTargetError } from "./response-targets-error";

export function getResponseTargets(claims: JwtPayload, organizationId: string) {
  return withRls(claims, (tx) => listTargets(tx, organizationId));
}

/**
 * Saves all four targets or none: they are written in one transaction, and a
 * caller the database does not let edit them (an agent) changes no row, which
 * is reported and rolls everything back.
 */
export async function saveResponseTargets(
  claims: JwtPayload,
  organizationId: string,
  { targets }: UpdateResponseTargetsInput
) {
  try {
    await withRls(claims, async (tx) => {
      const saved = await Promise.all(
        targets.map((target) => updateTarget(tx, organizationId, target))
      );
      if (saved.includes(false)) {
        throw new ActionError(
          "Only the owner and admins can change response targets."
        );
      }
    });
  } catch (error) {
    throw toResponseTargetError(error) ?? error;
  }
}
