import { serverEnv } from "~/env/server";
import { attachmentDisposition } from "~/features/attachments/content-disposition";
import { attachmentIdSchema } from "~/features/attachments/schemas";
import { openAttachment } from "~/features/attachments/server/attachment-service";
import { getCurrentMembership } from "~/server/auth/get-current-membership";
import { getCurrentSession } from "~/server/auth/get-current-session";
import { getIP } from "~/server/get-ip";
import { getApiRateLimit } from "~/server/rate-limit/policies";
import { rateLimitResponse } from "~/server/rate-limit/respond";

const notFound = () => new Response("Not found", { status: 404 });

/**
 * Sends a ticket's file to a signed-in member of the company it belongs to. The
 * database decides who may have it; the file itself is only fetched afterwards.
 * It is always a download, never shown inside the page: the stricter
 * Content-Security-Policy for this path is in next.config.ts.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = attachmentIdSchema.safeParse((await params).id);
  if (!id.success) {
    return notFound();
  }
  // Outside the proxy matcher, so it limits itself. Each request costs a
  // session check, a database query and a Storage download.
  if (serverEnv.RATE_LIMIT_ENABLED) {
    const blocked = await rateLimitResponse(
      getApiRateLimit(),
      `ip:${await getIP()}`
    );
    if (blocked) {
      return blocked;
    }
  }
  const session = await getCurrentSession();
  if (!session) {
    return notFound();
  }
  if (serverEnv.RATE_LIMIT_ENABLED) {
    const blocked = await rateLimitResponse(
      getApiRateLimit(),
      `user:${session.user.id}`
    );
    if (blocked) {
      return blocked;
    }
  }
  const membership = await getCurrentMembership();
  if (!membership) {
    return notFound();
  }
  const attachment = await openAttachment(
    session.claims,
    membership.organizationId,
    id.data
  );
  if (!attachment) {
    return notFound();
  }
  return new Response(attachment.file.stream(), {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Length": attachment.file.size.toString(),
      "Content-Disposition": attachmentDisposition(attachment.fileName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
