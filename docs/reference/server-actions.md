# Server actions catalogue

Every server action in the template, with the client it is built on and the Zod
schema that validates its input. For how the clients behave, read
[Server actions](../architecture/server-actions.md).

Legend for clients:

- **auth-routes** = `authRoutesActionClient`: logging, then the auth limiter keyed
  by client IP. No session needed.
- **user** = `rateLimitedAuthenticatedAction`: a verified session that is still
  alive in the database, then a per-user, per-action limit.
- **ticket form** = `ticketSubmissionAction`: no session, the general limiter, then
  a stricter limiter of 5 submissions per IP address per 10 minutes.
- **ticket page** = `ticketReplyAction`: no session, the general limiter, then
  limits per IP address and per ticket link.
- **ticket files** = `ticketFileAction`: as **ticket page**, with its own two
  limits for a customer's files.
- **member** = `memberAction`: everything **user** does, plus membership of a
  company. `ctx.organizationId`, `ctx.organizationName` and `ctx.role` come from
  the database.

## Authentication (`src/features/auth/actions/auth-action.ts`)

| Action                          | Client      | Input                               | Behaviour                                                                                                                                                                                                        |
| ------------------------------- | ----------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signInWithPasswordAction`      | auth-routes | `signInSchema` + bound `redirectTo` | Signs in and records the device. If the address is not verified yet, sends a code, sets the `sign-up-email` cookie and redirects to `/verify-email`. Otherwise redirects to a safe target (default `/dashboard`) |
| `signUpWithPasswordAction`      | auth-routes | `signUpSchema`                      | Throws "Sign-up is currently disabled." when `authConfig.enableSignUp` is false. Creates the user, sets the `sign-up-email` cookie, redirects to `/verify-email`                                                 |
| `verifyEmailOtpAction`          | auth-routes | `verifyEmailSchema`                 | Checks the per-address code limit, verifies the emailed code (which signs the user in), clears the limit, redirects to `/dashboard`                                                                              |
| `sendVerificationOtpAction`     | auth-routes | `sendVerificationOtpSchema`         | Resends the sign-up code. Supabase answers the same way for unknown addresses                                                                                                                                    |
| `requestPasswordResetOtpAction` | auth-routes | `forgotPasswordSchema`              | Sends a reset code, sets the `email-otp` cookie, redirects to `/reset-password`. An error from Supabase is reported, never shown, so the answer does not reveal accounts                                         |
| `resetPasswordAction`           | auth-routes | `resetPasswordSchema`               | Checks the per-address code limit, verifies the code, sets the password, then ends **every** session (only the temporary one if setting the password failed). Redirects to `/signin`                             |
| `signOutAction`                 | auth-routes | none                                | Ends this browser's session only (`scope: "local"`)                                                                                                                                                              |
| `oauthSignInAction`             | auth-routes | `{ provider, redirectTo? }`         | Throws unless the provider is in `AUTH_OAUTH_PROVIDERS`. Redirects the browser to the provider (PKCE). `redirectTo` goes through `getSafeRedirectPath`                                                           |

## Settings (`src/features/settings/actions`)

| Action                      | Client | Input                        | Behaviour                                                                                                                                                                                                                                                                                   |
| --------------------------- | ------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `updateProfileAction`       | user   | `updateProfileSchema`        | Changes the name, under RLS (the grant allows only `name`, avatar columns and `updated_at`)                                                                                                                                                                                                 |
| `uploadAvatarAction`        | user   | `FormData` with field `file` | Rejects files over 2 MiB and anything whose first bytes are not PNG, JPEG or WebP. Stores it in the private bucket under `<user id>/<random>.<ext>`, points the profile at it, deletes the previous object                                                                                  |
| `removeAvatarAction`        | user   | none                         | Clears the profile picture and deletes the object                                                                                                                                                                                                                                           |
| `changePasswordAction`      | user   | `updatePasswordSchema`       | Re-checks the current password (limited to 5 guesses per 15 minutes per user), sets the new one, then ends all other sessions                                                                                                                                                               |
| `deleteAccountAction`       | user   | `deleteAccountSchema`        | With a password on the account: the password is required and re-checked (same guess limit). Without one (OAuth only): the sign-in must be less than 24 hours old. Deletes the avatars, then the user. Refused with a clear message for the owner of a workspace, before anything is deleted |
| `requestEmailChangeAction`  | user   | `requestEmailChangeSchema`   | Asks Supabase to change the address. It sends one code to the current address and one to the new address, and changes nothing until both are confirmed                                                                                                                                      |
| `confirmEmailCodeAction`    | user   | `confirmEmailCodeSchema`     | Confirms one of the two codes (`address: "current"` or `"new"`). The current address is read from the session, never from the input. Uses the per-address code limit                                                                                                                        |
| `listSessionsAction`        | user   | none                         | The caller's live sessions (id, user agent, IP, created) from `private.list_my_sessions()`                                                                                                                                                                                                  |
| `revokeSessionAction`       | user   | `sessionIdSchema`            | Deletes one session by id; the function only deletes the caller's own                                                                                                                                                                                                                       |
| `revokeOtherSessionsAction` | user   | none                         | Ends every session except this one                                                                                                                                                                                                                                                          |

## Notifications (`src/features/notification/actions/notification-action.ts`)

| Action                           | Client | Input                  | Behaviour                                                                               |
| -------------------------------- | ------ | ---------------------- | --------------------------------------------------------------------------------------- |
| `listNotificationsAction`        | user   | none                   | Latest 50 notifications and the total unread count                                      |
| `markNotificationReadAction`     | user   | `notificationIdSchema` | Marks one read; "Notification not found." when it is not the caller's or does not exist |
| `markAllNotificationsReadAction` | user   | none                   | Marks all unread as read                                                                |
| `deleteNotificationAction`       | user   | `notificationIdSchema` | Deletes one; same "not found" rule                                                      |

There is deliberately **no** client-facing action to create a notification. Create
them from server code with `createNotification(userId, { title, body, actions })`
(`src/features/notification/server/notification-service.ts`). The database
function it calls is executable by `app_server` only.
Each action `href` must be a path on this site, or `createNotification` throws.

## Workspaces (`src/features/workspaces/actions/workspace-action.ts`)

| Action                       | Client | Input                        | Behaviour                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createWorkspaceAction`      | user   | `createWorkspaceSchema`      | Calls `private.create_workspace(name, slug)` as the caller, which makes them the owner, then redirects to `/dashboard`. Answers "That address is already taken", "You already belong to a workspace" and "Sign in with a verified email address" from the database's own errors (`toCreateWorkspaceError`) |
| `deleteWorkspaceAction`      | member | `deleteWorkspaceSchema`      | Owner only (checked here and again by `private.delete_workspace()`). The typed name must match the workspace name exactly. Deletes the company and, by cascade, its memberships, then removes its files from Storage (a failure there is reported, not returned) and redirects to `/onboarding`            |
| `updateAllowedOriginsAction` | member | `updateAllowedOriginsSchema` | Replaces the sites that may frame the company’s form. The database lets only the owner and admins change it; anyone else is told so                                                                                                                                                                        |
| `acceptInvitationAction`     | user   | `invitationIdSchema`         | Calls `private.accept_invitation(id)` for the signed-in address, then redirects to `/dashboard`                                                                                                                                                                                                            |

## Team (`src/features/workspaces/actions/team-action.ts`)

The role rules are inside the `private` functions these call; the actions do not
repeat them.

| Action                   | Client | Input                    | Behaviour                                                                   |
| ------------------------ | ------ | ------------------------ | --------------------------------------------------------------------------- |
| `inviteMemberAction`     | member | `inviteMemberSchema`     | Writes the invitation and its mail, then sends due mail after the response  |
| `revokeInvitationAction` | member | `invitationIdSchema`     | Takes an open invitation back                                               |
| `changeMemberRoleAction` | member | `changeMemberRoleSchema` | Owner only: moves a member between admin and agent                          |
| `removeMemberAction`     | member | `removeMemberSchema`     | The owner removes anyone else; an admin removes agents. The account is kept |

## Response targets (`src/features/response-targets/actions/response-targets-action.ts`)

| Action                        | Client | Input                         | Behaviour                                                                                                                                                                                                                                                          |
| ----------------------------- | ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `updateResponseTargetsAction` | member | `updateResponseTargetsSchema` | Saves the first-reply and resolution target of all four priorities in one transaction. The owner and admins only: for an agent the database changes no row, which is reported as "Only the owner and admins can change response targets" and rolls everything back |

## Portal (`src/features/portal/actions/portal-action.ts`)

| Action                            | Client       | Input                             | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ------------ | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `submitTicketAction`              | ticket form  | `submitTicketSchema`              | Calls `private.submit_ticket(...)`, which numbers the ticket and stores it with the first message. When the hidden `website` field is filled it stores nothing and answers as if it worked. Queues the confirmation mail and sends it after the response. Answers "This support page does not exist" for an unknown address and asks the person to wait when the address has had three confirmations in an hour. Returns `{ uploadToken }`: with `withFiles`, the token of a 15-minute upload link for the first message; otherwise, and for the trap field, null |
| `replyToTicketAction`             | ticket page  | `replyToTicketSchema`             | Calls `private.post_customer_reply(...)` with the hash of the link's token, the text and the ids of the stored files. The ticket reopens when it was waiting or resolved and its assignee is notified. Limited per IP address and per link. Answers "This link has expired or was taken back" for a link that is unknown, expired or revoked, whichever it is                                                                                                                                                                                                     |
| `renewTicketLinkAction`           | ticket page  | `renewTicketLinkSchema`           | Calls `private.renew_ticket_link(...)` with the hash of the old link's token: queues a mail with a new link to the ticket's own address and sends it after the response. A link that works or does not exist answers like a success and queues nothing. Asks the person to wait when the ticket has had three new links in an hour. Uses the ticket form's limiter                                                                                                                                                                                                |
| `uploadCustomerAttachmentAction`  | ticket files | `uploadCustomerAttachmentSchema`  | Stores one file for a message that is not sent yet, with a view or an upload link: reserves a row with `private.reserve_customer_attachment(...)`, stores the object and returns `{ id, fileName, mimeType, sizeBytes }`. Type and size are checked as for an agent's file                                                                                                                                                                                                                                                                                        |
| `discardCustomerAttachmentAction` | ticket files | `discardCustomerAttachmentSchema` | Calls `private.discard_customer_attachment(...)`: a pending customer file of the link's ticket is given up; anything else changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `attachFirstFilesAction`          | ticket files | `attachFirstFilesSchema`          | Calls `private.attach_first_message_files(...)` with the upload link: puts the stored files on the first message of the new ticket, all or none. Repeating it is not an error                                                                                                                                                                                                                                                                                                                                                                                     |

## Tickets (`src/features/tickets/actions/ticket-action.ts`)

| Action                    | Client | Input                     | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postMessageAction`       | member | `postMessageSchema`       | Calls `private.post_message(...)`: a reply to the customer, or a private note when `isInternal` is true. A reply leaves the ticket in `status`, or waiting for the customer when none is given, and its mail to the customer is sent after the response; a note takes no status and sends nothing. The author is always the caller. Answers "That ticket no longer exists" for a ticket that is gone or belongs to another company |
| `updateTicketAction`      | member | `updateTicketSchema`      | Changes the status, priority or assignee of a ticket of the caller's company, any of them alone; an `assigneeId` of null takes the ticket off its assignee. The company is taken from the session. Answers "That ticket no longer exists" when no ticket of the company matches and "That person is not in your workspace" for an assignee from elsewhere                                                                          |
| `revokeTicketLinksAction` | member | `revokeTicketLinksSchema` | Calls `private.revoke_ticket_links(...)`: every link of the ticket stops working. Answers "That ticket no longer exists" for a ticket that is gone or belongs to another company                                                                                                                                                                                                                                                   |

## Attachments (`src/features/attachments/actions/attachment-action.ts`)

| Action                    | Client | Input                    | Behaviour                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uploadAttachmentAction`  | member | `uploadAttachmentSchema` | Stores one file for a reply that has not been sent: reserves a row with `private.reserve_attachment(...)`, stores the object, and returns `{ id, fileName, mimeType, sizeBytes }` to send with the message. The type is read from the bytes (PNG, JPEG, WebP or PDF; never from the name or the declared type) and the size must be 4 MB or less. If Storage fails the row is given up at once |
| `discardAttachmentAction` | member | `attachmentIdSchema`     | Calls `private.discard_attachment(...)`: the caller's own pending file is given up; anything else changes nothing and answers the same                                                                                                                                                                                                                                                         |

Request bodies are limited to 4.5 MB (`serverActions.bodySizeLimit`, which is also the limit of a Vercel function): one file of up to 4 MB per request, plus the form envelope.

## Schemas

| Schema                            | Fields                                                                                                                                                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signInSchema`                    | `email`, `password`, `rememberMe?` (accepted but not used anywhere)                                                                                                                                                                                                                      |
| `signUpSchema`                    | `name` (trimmed, 3 to 30 characters), `email`, `password`, `confirmPassword`                                                                                                                                                                                                             |
| `verifyEmailSchema`               | `email`, `otp` (exactly six digits)                                                                                                                                                                                                                                                      |
| `sendVerificationOtpSchema`       | `email`                                                                                                                                                                                                                                                                                  |
| `forgotPasswordSchema`            | `email`                                                                                                                                                                                                                                                                                  |
| `resetPasswordSchema`             | `email`, `otp` (six digits), `password`, `confirmPassword`                                                                                                                                                                                                                               |
| OAuth input                       | `provider` (`google` or `github`), `redirectTo?` (at most 2000 characters)                                                                                                                                                                                                               |
| `updateProfileSchema`             | `name` (trimmed, 2 to 30 characters)                                                                                                                                                                                                                                                     |
| `updatePasswordSchema`            | `currentPassword` (1 to 128 characters, no strength rules), `newPassword`, `confirmPassword`                                                                                                                                                                                             |
| `deleteAccountSchema`             | `password?` (at most 128)                                                                                                                                                                                                                                                                |
| `requestEmailChangeSchema`        | `newEmail`                                                                                                                                                                                                                                                                               |
| `confirmEmailCodeSchema`          | `newEmail`, `otp` (six digits), `address` (`current` or `new`)                                                                                                                                                                                                                           |
| `sessionIdSchema`                 | `sessionId` (UUID)                                                                                                                                                                                                                                                                       |
| `notificationIdSchema`            | `id` (UUID)                                                                                                                                                                                                                                                                              |
| `createWorkspaceSchema`           | `name` (trimmed, 2 to 60 characters, no web address), `slug` (3 to 40 characters, lowercase letters, digits and single hyphens)                                                                                                                                                          |
| `deleteWorkspaceSchema`           | `confirmName` (at most 100 characters)                                                                                                                                                                                                                                                   |
| `updateAllowedOriginsSchema`      | `sites` (at most 2000 characters, one per line, at most 5 after removing repeats). Each is `https://` with a host name and optionally a port; `http://localhost` in development only                                                                                                     |
| `inviteMemberSchema`              | `email` (trimmed, lower-cased), `role` (`admin` or `agent`)                                                                                                                                                                                                                              |
| `invitationIdSchema`              | `invitationId` (UUID)                                                                                                                                                                                                                                                                    |
| `changeMemberRoleSchema`          | `userId` (UUID), `role` (`admin` or `agent`)                                                                                                                                                                                                                                             |
| `removeMemberSchema`              | `userId` (UUID)                                                                                                                                                                                                                                                                          |
| `postMessageSchema`               | `ticketId` (UUID), `body` (trimmed, 1 to 5000 characters, no null character), `isInternal`, `status?` (`open`, `pending` or `resolved`; not allowed with `isInternal`), `attachmentIds` (up to 3 UUIDs, required; empty for none)                                                        |
| `updateTicketSchema`              | `ticketId` (UUID), and at least one of `status`, `priority` and `assigneeId` (UUID or null)                                                                                                                                                                                              |
| `submitTicketSchema`              | `slug` (3 to 40 characters), `name` (trimmed, 1 to 100), `email` (trimmed, lower-cased, at most 254), `subject` (1 to 150), `message` (trimmed, 1 to 5000), `website` (the trap field, at most 200), `withFiles` (boolean; the form itself uses `ticketFormSchema`, which leaves it out) |
| `updateResponseTargetsSchema`     | `targets`: one for each priority (`urgent`, `high`, `normal`, `low`), each with `firstResponseMinutes` and `resolutionMinutes` (whole numbers from 1 to 43200; the first not above the second)                                                                                           |
| `uploadAttachmentSchema`          | a `FormData` with `ticketId` (UUID) and `file`; size and type are checked from the bytes in the service                                                                                                                                                                                  |
| `attachmentIdSchema`              | a UUID                                                                                                                                                                                                                                                                                   |
| `replyToTicketSchema`             | `token` (at most 100), `body` (trimmed, 1 to 5000 characters, no null character), `attachmentIds` (up to 3 UUIDs, required; empty for none)                                                                                                                                              |
| `uploadCustomerAttachmentSchema`  | a `FormData` with `token` (at most 100) and `file`; size and type are checked from the bytes in the service                                                                                                                                                                              |
| `discardCustomerAttachmentSchema` | `token` (at most 100), `attachmentId` (UUID)                                                                                                                                                                                                                                             |
| `attachFirstFilesSchema`          | `token` (at most 100), `attachmentIds` (up to 3 UUIDs)                                                                                                                                                                                                                                   |

Password rules wherever a password is chosen or checked at sign-in
(`passwordValidator` in `src/shared/lib/validators/common.ts`): 8 to 30
characters, with a lowercase letter, an uppercase letter and a digit. The upper
limit of 30 also applies at sign-in, so a longer password can neither be set nor
used; see [Security](../operations/security.md#known-limits). Email addresses use
Zod's email validator.

No schema has a field for the current user's id or role. Those come from
`ctx.user` and `ctx.claims`.

## Result shape

Actions return next-safe-action's result object:

```ts
{
  data?: ...,
  serverError?: string,                       // a fixed Auth message, an ActionError message, or "Internal server error."
  validationErrors?: { formErrors: string[], fieldErrors: Record<string, string[]> },
}
```

Actions that `redirect()` do not return on success.
