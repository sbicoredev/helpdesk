export type EmailConfig =
  | { transport: "brevo"; apiKey: string; from: string }
  | { transport: "mailpit"; url: string; from: string };

type EmailEnv = {
  NODE_ENV: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM_ADDRESS?: string;
  MAILPIT_URL?: string;
};

// What the local Supabase stack starts. Only ever a fallback outside production:
// a deployment that forgot its mail settings must fail, not post to localhost.
const LOCAL_MAILPIT_URL = "http://127.0.0.1:54324";
const LOCAL_FROM_ADDRESS = "helpdesk@example.com";

export function resolveEmailConfig(env: EmailEnv): EmailConfig {
  const production = env.NODE_ENV === "production";

  const from =
    env.EMAIL_FROM_ADDRESS ?? (production ? undefined : LOCAL_FROM_ADDRESS);
  if (!from) {
    throw new Error("EMAIL_FROM_ADDRESS is not set.");
  }

  if (env.BREVO_API_KEY) {
    return { transport: "brevo", apiKey: env.BREVO_API_KEY, from };
  }

  const url = env.MAILPIT_URL ?? (production ? undefined : LOCAL_MAILPIT_URL);
  if (!url) {
    throw new Error("Neither BREVO_API_KEY nor MAILPIT_URL is set.");
  }
  return { transport: "mailpit", url, from };
}
