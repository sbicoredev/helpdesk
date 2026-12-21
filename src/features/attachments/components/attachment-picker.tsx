"use client";

import { FileTextIcon, ImageIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { Button } from "~/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { toast } from "~/components/ui/toast";

import { formatFileSize } from "../format-file-size";
import type {
  AttachmentUploads,
  UploadItem,
} from "../hooks/use-attachment-uploads";
import { ATTACHMENT_TYPES, ATTACHMENTS_PER_MESSAGE } from "../types";

const ACCEPT = ATTACHMENT_TYPES.map((type) => type.mime).join(",");

const statusText = (item: UploadItem) => {
  switch (item.state) {
    case "queued":
      return "Sent with your message";
    case "uploading":
      return "Uploading…";
    case "failed":
      return item.error;
    default:
      return "Ready";
  }
};

/** All the picker needs, so files stored at once and files queued both fit. */
type PickedFiles = Pick<
  AttachmentUploads,
  "items" | "add" | "remove" | "isFull"
>;

export const AttachmentPicker = ({
  uploads,
  disabled = false,
}: {
  uploads: PickedFiles;
  disabled?: boolean;
}) => {
  const id = useId();

  return (
    <Field>
      <FieldLabel htmlFor={id}>Attachments</FieldLabel>
      <Input
        accept={ACCEPT}
        disabled={disabled || uploads.isFull}
        id={id}
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          // Clear the input so the same file can be chosen again.
          event.target.value = "";
          if (uploads.add(files) > 0) {
            toast.add({
              type: "error",
              description: `Attach up to ${ATTACHMENTS_PER_MESSAGE} files to a message.`,
            });
          }
        }}
        type="file"
      />
      <FieldDescription>
        Up to {ATTACHMENTS_PER_MESSAGE} files of 4 MB or less: PNG, JPEG, WebP
        or PDF.
      </FieldDescription>
      {uploads.items.length > 0 ? (
        <ul aria-label="Files to attach" className="flex flex-col gap-1.5">
          {uploads.items.map((item) => (
            <li
              className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-sm"
              key={item.key}
            >
              <span className="flex min-w-0 items-center gap-2">
                {item.name.toLowerCase().endsWith(".pdf") ? (
                  <FileTextIcon
                    aria-hidden="true"
                    className="size-4 shrink-0"
                  />
                ) : (
                  <ImageIcon aria-hidden="true" className="size-4 shrink-0" />
                )}
                <span className="truncate">{item.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {formatFileSize(item.sizeBytes)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span
                  aria-live="polite"
                  className={
                    item.state === "failed"
                      ? "text-destructive"
                      : "text-muted-foreground"
                  }
                >
                  {statusText(item)}
                </span>
                <Button
                  aria-label={`Remove ${item.name}`}
                  onClick={() => uploads.remove(item.key)}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Field>
  );
};
