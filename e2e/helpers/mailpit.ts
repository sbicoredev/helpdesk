// Supabase's local stack ships Mailpit on port 54324.
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type MailpitMessage = { HTML: string; Text: string };

/**
 * Polls Mailpit for the newest mail to `email` whose subject contains
 * `subject`. Passing the subject avoids picking up an older mail while the new
 * one is still in flight.
 */
export async function getLatestMessageFor(
  email: string,
  subject: string,
  { timeoutMs = 10_000, intervalMs = 300 } = {}
): Promise<MailpitMessage> {
  const deadline = Date.now() + timeoutMs;
  const query = encodeURIComponent(`to:"${email}" subject:"${subject}"`);

  while (Date.now() < deadline) {
    const search = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`);
    if (search.ok) {
      const { messages } = (await search.json()) as {
        messages: { ID: string }[];
      };
      const latest = messages.at(0);
      if (latest) {
        const response = await fetch(
          `${MAILPIT_URL}/api/v1/message/${latest.ID}`
        );
        return (await response.json()) as MailpitMessage;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(
    `No "${subject}" mail arrived for ${email}. Is the local stack running (pnpm supabase:start)?`
  );
}

/** Extracts the 6-digit code from the newest matching mail. */
export async function getLatestOtpFor(
  email: string,
  subject: string,
  options?: { timeoutMs?: number; intervalMs?: number }
): Promise<string> {
  const message = await getLatestMessageFor(email, subject, options);
  const code = message.HTML.match(/>\s*(\d{6})\s*</u)?.[1];
  if (!code) {
    throw new Error(`The "${subject}" mail for ${email} has no code in it.`);
  }
  return code;
}

export const SUBJECT = {
  signUp: "Verify your email",
  reset: "Reset your password",
  emailChange: "Confirm your email change",
  invitation: "You are invited to join",
} as const;
