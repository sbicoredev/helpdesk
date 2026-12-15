/**
 * Creates a confirmed user, so a local stack has an account to sign in with.
 *
 *   pnpm db:seed                                # dev@example.com
 *   SEED_EMAIL=me@co.com SEED_PASSWORD='...' pnpm db:seed
 *
 * Uses the secret key (the Auth admin API). The account has no company: signing
 * in leads to the page that creates one.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ quiet: true });

const { SUPABASE_URL = "", SUPABASE_SECRET_KEY = "" } = process.env;

const isLocal = /\/\/(127\.0\.0\.1|localhost)[:/]/u.test(SUPABASE_URL);
const email = process.env.SEED_EMAIL ?? "dev@example.com";
const password = process.env.SEED_PASSWORD ?? "Password123!";

// The default password is public (it's in this file): local stacks only.
if (!(isLocal || process.env.SEED_PASSWORD)) {
  console.error(
    "Refusing to use the default password on a non-local project. Set SEED_EMAIL and SEED_PASSWORD."
  );
  process.exit(1);
}

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: "Dev" },
  });
  if (error && error.code !== "email_exists") {
    throw error;
  }
  console.log(error ? `${email} already exists.` : `Created ${email}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
