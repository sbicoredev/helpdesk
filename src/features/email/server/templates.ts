import { siteConfig } from "~/configs/site-config";

import type { ClaimedEmail } from "./repository";
import type { OutgoingEmail } from "./transport";

type Content = Omit<OutgoingEmail, "to">;

/**
 * Fixed text. The values put into it are the company name, which the database
 * refuses to store with a link or a line break in it, a ticket number, a link
 * token the database made, and addresses this app owns. A reply also carries
 * what a signed-in member of the company wrote in it. Nothing a stranger typed
 * ends up in a message, so a form or an invitation cannot be turned into a way
 * to send spam. The renewal of a link only goes to the address of the ticket.
 */
const invitation = ({
  organizationName,
}: Extract<ClaimedEmail, { kind: "invitation" }>): Content => ({
  subject: `You are invited to join ${organizationName} on ${siteConfig.name}`,
  text: [
    `You have been invited to join ${organizationName} on ${siteConfig.name}.`,
    "",
    'To accept, sign in or create an account with this email address, then choose "Join" on the page that opens:',
    `${siteConfig.url}/onboarding`,
    "",
    "If you were not expecting this, you can ignore it.",
  ].join("\n"),
});

const ticketConfirmation = ({
  organizationName,
  ticketNumber,
  linkToken,
}: Extract<ClaimedEmail, { kind: "ticket_confirmation" }>): Content => ({
  subject: `${organizationName} received your request (#${ticketNumber})`,
  text: [
    `${organizationName} received your request. Your ticket number is #${ticketNumber}.`,
    "",
    "You can follow it and reply here. Anyone with this link can read and reply, so keep it to yourself:",
    `${siteConfig.url}/ticket/${linkToken}`,
    "",
    "The link works for 30 days. If you did not send this request, you can ignore this message.",
  ].join("\n"),
});

const linkRenewal = ({
  organizationName,
  ticketNumber,
  linkToken,
}: Extract<ClaimedEmail, { kind: "link_renewal" }>): Content => ({
  subject: `Your new link to request #${ticketNumber} at ${organizationName}`,
  text: [
    `Someone asked for a new link to your request (#${ticketNumber}) at ${organizationName}.`,
    "",
    "You can follow it and reply here. Anyone with this link can read and reply, so keep it to yourself:",
    `${siteConfig.url}/ticket/${linkToken}`,
    "",
    "The link works for 30 days. If you did not ask for it, you can ignore this message.",
  ].join("\n"),
});

const ticketReply = ({
  organizationName,
  ticketNumber,
  linkToken,
  authorName,
  body,
}: Extract<ClaimedEmail, { kind: "ticket_reply" }>): Content => ({
  subject: `${organizationName} replied to your request (#${ticketNumber})`,
  text: [
    `${authorName} from ${organizationName} replied to your request (#${ticketNumber}):`,
    "",
    body,
    "",
    "You can read the whole conversation and answer here. Anyone with this link can read and answer, so keep it to yourself:",
    `${siteConfig.url}/ticket/${linkToken}`,
    "",
    "The link works for 30 days.",
  ].join("\n"),
});

export function renderEmail(email: ClaimedEmail): OutgoingEmail {
  switch (email.kind) {
    case "invitation":
      return { to: email.recipient, ...invitation(email) };
    case "ticket_confirmation":
      return { to: email.recipient, ...ticketConfirmation(email) };
    case "ticket_reply":
      return { to: email.recipient, ...ticketReply(email) };
    case "link_renewal":
      return { to: email.recipient, ...linkRenewal(email) };
    default:
      return email satisfies never;
  }
}
