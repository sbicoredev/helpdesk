"use client";

import { useAttachmentUploads } from "~/features/attachments/hooks/use-attachment-uploads";

import {
  discardCustomerAttachmentAction,
  uploadCustomerAttachmentAction,
} from "../actions/portal-action";

async function uploadForLink(token: string, file: File) {
  const form = new FormData();
  form.set("token", token);
  form.set("file", file);
  const result = await uploadCustomerAttachmentAction(form);
  if (result?.data) {
    return result.data;
  }
  throw new Error(result?.serverError ?? "Upload failed.");
}

/** The files a customer is attaching to a reply on their ticket page. */
export const useCustomerAttachments = (token: string) =>
  useAttachmentUploads({
    upload: (file) => uploadForLink(token, file),
    discard: (attachmentId) => {
      // Best effort: a file that is not given up is removed by the job anyway.
      discardCustomerAttachmentAction({ token, attachmentId }).catch(
        () => undefined
      );
    },
  });
