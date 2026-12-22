import { z } from "zod";

import { emailValidator } from "~/lib/validators/common";

import { isFrameOrigin, MAX_FRAME_ORIGINS } from "./frame-origin";
import { INVITABLE_ROLES } from "./types";

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/u;
// Mirrors organizations_name_plain in the database: the name is put into
// email, so it may not look like a link.
const LINK_PATTERN = /:\/\/|www\.|[a-z0-9]\.[a-z]{2,}/iu;
const CONTROL_PATTERN = /\p{Cc}/u;
const MARKS_PATTERN = /\p{M}/gu;
const NON_SLUG_PATTERN = /[^a-z0-9]+/gu;
const LEADING_HYPHENS = /^-+/u;
const TRAILING_HYPHENS = /-+$/u;

export const SLUG_MAX_LENGTH = 40;

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters")
    .max(60, "Use at most 60 characters")
    .refine((name) => !LINK_PATTERN.test(name), "Leave out web addresses")
    .refine(
      (name) => !CONTROL_PATTERN.test(name),
      "Leave out control characters"
    ),
  slug: z
    .string()
    .min(3, "Use at least 3 characters")
    .max(SLUG_MAX_LENGTH, `Use at most ${SLUG_MAX_LENGTH} characters`)
    .regex(
      SLUG_PATTERN,
      "Use lowercase letters, numbers and single hyphens between them"
    ),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const deleteWorkspaceSchema = z.object({
  confirmName: z.string().max(100),
});
export type DeleteWorkspaceInput = z.infer<typeof deleteWorkspaceSchema>;

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(emailValidator),
  role: z.enum(INVITABLE_ROLES),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const invitationIdSchema = z.object({ invitationId: z.uuid() });
export type InvitationIdInput = z.infer<typeof invitationIdSchema>;

export const changeMemberRoleSchema = z.object({
  userId: z.uuid(),
  role: z.enum(INVITABLE_ROLES),
});
export type ChangeMemberRoleInput = z.infer<typeof changeMemberRoleSchema>;

export const removeMemberSchema = z.object({ userId: z.uuid() });
export type RemoveMemberInput = z.infer<typeof removeMemberSchema>;

const TRAILING_SLASH = /\/$/u;

/** One site per line, as typed into the settings; parsed to a list of origins. */
export const updateAllowedOriginsSchema = z.object({
  sites: z
    .string()
    .max(2000, "That is too long")
    .transform((text) => {
      const lines = text
        .split("\n")
        .map((line) => line.trim().toLowerCase().replace(TRAILING_SLASH, ""));
      return [...new Set(lines.filter(Boolean))];
    })
    .superRefine((origins, context) => {
      if (origins.length > MAX_FRAME_ORIGINS) {
        context.addIssue({
          code: "custom",
          message: `List at most ${MAX_FRAME_ORIGINS} sites`,
        });
      }
      const allowLocalhost = process.env.NODE_ENV === "development";
      const refused = origins.find(
        (origin) => !isFrameOrigin(origin, allowLocalhost)
      );
      if (refused) {
        context.addIssue({
          code: "custom",
          message: `"${refused}" is not a site address. Use https://, the host name and, if needed, a port`,
        });
      }
    }),
});
export type UpdateAllowedOriginsInput = z.input<
  typeof updateAllowedOriginsSchema
>;

/** A slug a company name would naturally lead to. May still be too short. */
export function suggestSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(MARKS_PATTERN, "")
    .toLowerCase()
    .replace(NON_SLUG_PATTERN, "-")
    .replace(LEADING_HYPHENS, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(TRAILING_HYPHENS, "");
}
