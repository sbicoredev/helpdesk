"use client";

import {
  discardAttachmentAction,
  uploadAttachmentAction,
} from "../actions/attachment-action";
import { useAttachmentUploads } from "./use-attachment-uploads";

async function uploadForTicket(ticketId: string, file: File) {
  const form = new FormData();
  form.set("ticketId", ticketId);
  form.set("file", file);
  const result = await uploadAttachmentAction(form);
  if (result?.data) {
    return result.data;
  }
  throw new Error(result?.serverError ?? "Upload failed.");
}

/** The files an agent is attaching to a reply or note on this ticket. */
export const useReplyAttachments = (ticketId: string) =>
  useAttachmentUploads({
    upload: (file) => uploadForTicket(ticketId, file),
    discard: (id) => {
      // Best effort: a file that is not given up is removed by the job anyway.
      discardAttachmentAction(id).catch(() => undefined);
    },
  });
