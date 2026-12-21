import {
  attachFirstFilesAction,
  uploadCustomerAttachmentAction,
} from "./actions/portal-action";

const uploadOne = async (token: string, file: File) => {
  const form = new FormData();
  form.set("token", token);
  form.set("file", file);
  const result = await uploadCustomerAttachmentAction(form);
  return result?.data?.id ?? null;
};

/**
 * Sends the files of a ticket that has just been filed, one request each, and
 * puts them on its first message. The ticket exists whatever happens here, so a
 * file that fails does not stop the others, and the names of every file that
 * did not make it are returned for the person to see.
 */
export async function sendFirstFiles(token: string, files: File[]) {
  const stored: { id: string; name: string }[] = [];
  const failed: string[] = [];
  for (const file of files) {
    try {
      // biome-ignore lint/performance/noAwaitInLoops: one at a time, so a slow connection never has several 4 MB requests open and the upload limit is met in order
      const id = await uploadOne(token, file);
      if (id) {
        stored.push({ id, name: file.name });
      } else {
        failed.push(file.name);
      }
    } catch {
      failed.push(file.name);
    }
  }
  if (stored.length === 0) {
    return failed;
  }
  try {
    const result = await attachFirstFilesAction({
      token,
      attachmentIds: stored.map((file) => file.id),
    });
    if (result?.serverError || result?.validationErrors) {
      failed.push(...stored.map((file) => file.name));
    }
  } catch {
    failed.push(...stored.map((file) => file.name));
  }
  return failed;
}
