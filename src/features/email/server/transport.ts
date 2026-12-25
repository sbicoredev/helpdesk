import "server-only";

import { siteConfig } from "~/configs/site-config";
import { serverEnv } from "~/env/server";

import type { EmailConfig } from "./email-config";
import { resolveEmailConfig } from "./email-config";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/** Carries a reason that is safe to store and log: no address, no body. */
export class EmailSendError extends Error {}

const SEND_TIMEOUT_MS = 10_000;
const MAX_CODE_LENGTH = 60;

const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";
const TRAILING_SLASHES = /\/+$/u;

/**
 * Brevo: https://developers.brevo.com/reference/send-transac-email. Both bodies
 * are sent, so a client that shows no HTML still gets the whole message.
 * Mailpit: POST /api/v1/send, which the Supabase stack's Mailpit (v1.31) serves.
 */
export function buildRequest(
  config: EmailConfig,
  senderName: string,
  email: OutgoingEmail
): { url: string; init: RequestInit } {
  if (config.transport === "brevo") {
    return {
      url: BREVO_SEND_URL,
      init: {
        method: "POST",
        headers: {
          accept: "application/json",
          "api-key": config.apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: senderName, email: config.from },
          to: [{ email: email.to }],
          subject: email.subject,
          htmlContent: email.html,
          textContent: email.text,
        }),
      },
    };
  }
  return {
    url: `${config.url.replace(TRAILING_SLASHES, "")}/api/v1/send`,
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        From: { Email: config.from, Name: senderName },
        To: [{ Email: email.to }],
        Subject: email.subject,
        HTML: email.html,
        Text: email.text,
      }),
    },
  };
}

/**
 * Only the status and Brevo's error code are kept. The message that comes with
 * it can quote the address the mail was meant for.
 */
async function describeFailure(config: EmailConfig, response: Response) {
  const provider = config.transport === "brevo" ? "Brevo" : "Mailpit";
  let code = "";
  if (config.transport === "brevo") {
    const body: unknown = await response.json().catch(() => null);
    const value =
      typeof body === "object" && body !== null
        ? (body as { code?: unknown }).code
        : undefined;
    code =
      typeof value === "string" ? ` ${value.slice(0, MAX_CODE_LENGTH)}` : "";
  }
  return `${provider} HTTP ${response.status}${code}`;
}

export async function sendEmail(email: OutgoingEmail) {
  const config = resolveEmailConfig(serverEnv);
  const { url, init } = buildRequest(config, siteConfig.name, email);
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new EmailSendError(await describeFailure(config, response));
  }
}
