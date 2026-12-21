import { FileTextIcon, ImageIcon } from "lucide-react";

import { formatFileSize } from "../format-file-size";
import type { AttachmentSummary } from "../types";

/**
 * The files of one message, each a download. A customer has no session, so on
 * their page each link carries the ticket link's token; staff pass none.
 */
export const AttachmentList = ({
  attachments,
  token,
}: {
  attachments: AttachmentSummary[];
  token?: string;
}) =>
  attachments.length === 0 ? null : (
    <ul aria-label="Attachments" className="flex flex-wrap gap-2">
      {attachments.map((attachment) => (
        <li key={attachment.id}>
          <a
            className="inline-flex max-w-full items-center gap-2 rounded-md border px-2 py-1 text-sm hover:bg-muted"
            href={
              token
                ? `/api/attachments/${attachment.id}?token=${encodeURIComponent(token)}`
                : `/api/attachments/${attachment.id}`
            }
          >
            {attachment.mimeType === "application/pdf" ? (
              <FileTextIcon aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <ImageIcon aria-hidden="true" className="size-4 shrink-0" />
            )}
            <span className="truncate">{attachment.fileName}</span>
            <span className="shrink-0 text-muted-foreground">
              {formatFileSize(attachment.sizeBytes)}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
