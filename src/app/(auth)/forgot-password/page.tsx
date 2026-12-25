import type { Metadata } from "next";

import { ForgotPasswordForm } from "~/features/auth";
import { redirectIfSignedIn } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Forgot password",
};

export default async function ForgotPasswordPage() {
  await redirectIfSignedIn();
  return <ForgotPasswordForm className="max-w-md" />;
}
