import "server-only";

import { notFound, redirect } from "next/navigation";

import { AUTH_ROUTES } from "~/constants/auth";

import { getCurrentMembership } from "./get-current-membership";
import { getCurrentSession } from "./get-current-session";

export const requireSession = async () => {
  const session = await getCurrentSession();
  if (!session) {
    return redirect(AUTH_ROUTES.signIn);
  }
  return session;
};

export const requireUser = async () => (await requireSession()).user;

/**
 * For pages that belong to a company. Signed-in users who have not created or
 * joined one yet are sent to onboarding.
 */
export const requireMembership = async () => {
  const session = await requireSession();
  const membership = await getCurrentMembership();
  if (!membership) {
    return redirect(AUTH_ROUTES.onboarding);
  }
  return { ...session, membership };
};

/**
 * For admin-only pages. Non-admins get a 404 rather than a 403 so the
 * existence of admin routes isn't revealed.
 */
export const requireAdmin = async () => {
  const session = await requireSession();
  if (session.user.role !== "admin") {
    return notFound();
  }
  return session;
};

/** For sign-in style pages: signed-in visitors are sent to the app. */
export const redirectIfSignedIn = async () => {
  if (await getCurrentSession()) {
    redirect("/dashboard");
  }
};
