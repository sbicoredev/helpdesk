/**
 * What a ticket accepts, as the database, Storage and the forms all enforce it.
 * `extension` is the one the object is stored under, whatever the client called
 * the file.
 */
export const ATTACHMENT_TYPES = [
  { mime: "image/png", extension: "png" },
  { mime: "image/jpeg", extension: "jpg" },
  { mime: "image/webp", extension: "webp" },
  { mime: "application/pdf", extension: "pdf" },
] as const;

export type AttachmentMimeType = (typeof ATTACHMENT_TYPES)[number]["mime"];

export const ATTACHMENT_MIME_TYPES = ATTACHMENT_TYPES.map(
  (type) => type.mime
) as [AttachmentMimeType, ...AttachmentMimeType[]];

/**
 * 4 MiB. A Vercel function takes a request body of 4.5 MB at most, and the
 * multipart envelope around the file takes some of that.
 */
export const ATTACHMENT_MAX_BYTES = 4 * 1024 * 1024;

/** The limit of `attachments_file_name_plain`. */
export const ATTACHMENT_NAME_MAX_LENGTH = 255;

export const ATTACHMENTS_PER_MESSAGE = 3;

/** A file as a conversation lists it. */
export type AttachmentSummary = {
  id: string;
  fileName: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
};
