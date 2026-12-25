import { siteConfig } from "~/configs/site-config";

import { renderLayout } from "./layout";
import type { ClaimedEmail } from "./repository";
import type { OutgoingEmail } from "./transport";

type Content = Omit<OutgoingEmail, "to">;

type Message = {
  subject: string;
  heading: string;
  intro: string;
  instruction: string;
  url: string;
  buttonLabel: string;
  footnote: string;
};

/** The plain text and the HTML of a mail are made from the same words. */
const compose = ({
  subject,
  heading,
  intro,
  instruction,
  url,
  buttonLabel,
  footnote,
}: Message): Content => ({
  subject,
  text: [intro, "", instruction, url, "", footnote].join("\n"),
  html: renderLayout({
    appName: siteConfig.name,
    heading,
    paragraphs: [intro, instruction],
    action: { label: buttonLabel, url },
    footnote,
  }),
});

/**
 * Fixed text. The values put into it are the company name, which the database
 * refuses to store with a link or a line break in it, a ticket number, a link
 * token the database made, and addresses this app owns. Nothing else a stranger
 * typed ends up in a message: anyone can sign up and reply to a ticket filed
 * with someone else's address, so a reply mail says that there is a reply and
 * never quotes it or names its author. The renewal of a link only goes to the
 * address of the ticket.
 */
const invitation = ({
  organizationName,
}: Extract<ClaimedEmail, { kind: "invitation" }>): Content =>
  compose({
    subject: `You are invited to join ${organizationName} on ${siteConfig.name}`,
    heading: "You are invited",
    intro: `You have been invited to join ${organizationName} on ${siteConfig.name}.`,
    instruction:
      'To accept, sign in or create an account with this email address, then choose "Join" on the page that opens:',
    url: `${siteConfig.url}/onboarding`,
    buttonLabel: "Accept invitation",
    footnote: "If you were not expecting this, you can ignore it.",
  });

const ticketConfirmation = ({
  organizationName,
  ticketNumber,
  linkToken,
}: Extract<ClaimedEmail, { kind: "ticket_confirmation" }>): Content =>
  compose({
    subject: `${organizationName} received your request (#${ticketNumber})`,
    heading: "We received your request",
    intro: `${organizationName} received your request. Your ticket number is #${ticketNumber}.`,
    instruction:
      "You can follow it and reply here. Anyone with this link can read and reply, so keep it to yourself:",
    url: `${siteConfig.url}/ticket/${linkToken}`,
    buttonLabel: "View your request",
    footnote:
      "The link works for 30 days. If you did not send this request, you can ignore this message.",
  });

const linkRenewal = ({
  organizationName,
  ticketNumber,
  linkToken,
}: Extract<ClaimedEmail, { kind: "link_renewal" }>): Content =>
  compose({
    subject: `Your new link to request #${ticketNumber} at ${organizationName}`,
    heading: "Your new link",
    intro: `Someone asked for a new link to your request (#${ticketNumber}) at ${organizationName}.`,
    instruction:
      "You can follow it and reply here. Anyone with this link can read and reply, so keep it to yourself:",
    url: `${siteConfig.url}/ticket/${linkToken}`,
    buttonLabel: "View your request",
    footnote:
      "The link works for 30 days. If you did not ask for it, you can ignore this message.",
  });

const ticketReply = ({
  organizationName,
  ticketNumber,
  linkToken,
}: Extract<ClaimedEmail, { kind: "ticket_reply" }>): Content =>
  compose({
    subject: `${organizationName} replied to your request (#${ticketNumber})`,
    heading: "You have a new reply",
    intro: `${organizationName} replied to your request (#${ticketNumber}).`,
    instruction:
      "You can read the reply and answer here. Anyone with this link can read and answer, so keep it to yourself:",
    url: `${siteConfig.url}/ticket/${linkToken}`,
    buttonLabel: "Read the reply",
    footnote: "The link works for 30 days.",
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
