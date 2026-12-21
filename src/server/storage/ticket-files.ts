import "server-only";

import { StorageApiError } from "@supabase/supabase-js";

import { createAdminClient } from "~/server/supabase/clients";

export const TICKET_FILES_BUCKET = "ticket-files";

/**
 * The bucket has no policy for any browser role, so the secret key is the only
 * way in. Every caller must have had the database authorize the request first,
 * and must take the path from a row, never from the request.
 */
const bucket = () => createAdminClient().storage.from(TICKET_FILES_BUCKET);

export async function putTicketFile(
  path: string,
  data: Uint8Array,
  contentType: string
) {
  const { error } = await bucket().upload(path, data, {
    contentType,
    upsert: false,
  });
  if (error) {
    throw error;
  }
}

// Storage reports a missing object as 404 in `statusCode`, and in `status` on
// some routes; anything else is a failure to reach it.
const isMissing = (error: unknown) =>
  error instanceof StorageApiError &&
  (error.status === 404 ||
    error.statusCode === "404" ||
    error.code === "NoSuchKey");

/** The object's bytes, or null when there is no such object. */
export async function getTicketFile(path: string) {
  const { data, error } = await bucket().download(path);
  if (error) {
    if (isMissing(error)) {
      return null;
    }
    throw error;
  }
  return data;
}

/** Removing an object that is not there is not an error. */
export async function removeTicketFiles(paths: string[]) {
  if (paths.length === 0) {
    return;
  }
  const { error } = await bucket().remove(paths);
  if (error) {
    throw error;
  }
}
