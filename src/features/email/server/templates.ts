import { siteConfig } from "~/configs/site-config";

import type { EmailKind } from "../types";
import type { ClaimedEmail } from "./repository";
import type { OutgoingEmail } from "./transport";

/**
 * Fixed text. The only values put into it are the company name, which the
 * database refuses to store with a link or a line break in it, and addresses
 * this app owns. Nothing a stranger typed ends up in a message, so a form or
 * an invitation cannot be turned into a way to send spam.
 */
const templates: Record<
  EmailKind,
  (email: ClaimedEmail) => Omit<OutgoingEmail, "to">
> = {
  invitation: ({ organizationName }) => ({
    subject: `You are invited to join ${organizationName} on ${siteConfig.name}`,
    text: [
      `You have been invited to join ${organizationName} on ${siteConfig.name}.`,
      "",
      'To accept, sign in or create an account with this email address, then choose "Join" on the page that opens:',
      `${siteConfig.url}/onboarding`,
      "",
      "If you were not expecting this, you can ignore it.",
    ].join("\n"),
  }),
};

export function renderEmail(email: ClaimedEmail): OutgoingEmail {
  return { to: email.recipient, ...templates[email.kind](email) };
}
