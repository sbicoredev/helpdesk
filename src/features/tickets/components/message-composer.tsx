"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon, LockIcon } from "lucide-react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Card, CardContent } from "~/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { ErrorMessage } from "~/constants/error-message";
import { AttachmentPicker } from "~/features/attachments/components/attachment-picker";
import { useReplyAttachments } from "~/features/attachments/hooks/use-reply-attachments";
import { useReportReplying } from "~/features/presence";
import { cn } from "~/lib/utils";
import { mapToFormError } from "~/utils/form";

import { usePostMessage } from "../hooks/use-post-message";
import type { ComposerMode } from "../schemas";
import { composeMessageSchema } from "../schemas";
import type { TicketStatus } from "../types";
import {
  isTicketStatus,
  MESSAGE_MAX_LENGTH,
  TICKET_STATUS_LABELS,
  TICKET_STATUSES,
} from "../types";

const isMode = (value: unknown): value is ComposerMode =>
  value === "reply" || value === "note";

export const MessageComposer = ({
  ticketId,
  requesterName,
}: {
  ticketId: string;
  requesterName: string;
}) => {
  const { mutateAsync } = usePostMessage();
  const reportReplying = useReportReplying();
  const uploads = useReplyAttachments(ticketId);

  const form = useForm({
    defaultValues: {
      mode: "reply" as ComposerMode,
      body: "",
      // A reply leaves the ticket waiting for the customer unless told otherwise.
      status: "pending" as TicketStatus,
    },
    listeners: {
      // Only a reply with text in it counts as replying; a note is private.
      onChange: ({ formApi }) => {
        const { mode, body } = formApi.state.values;
        reportReplying(mode === "reply" && body.trim() !== "");
      },
    },
    validators: { onSubmit: composeMessageSchema },
    onSubmit: async ({ value, formApi }) => {
      const isNote = value.mode === "note";
      const { validationErrors, serverError } = await mutateAsync({
        ticketId,
        body: value.body,
        isInternal: isNote,
        status: isNote ? undefined : value.status,
        attachmentIds: uploads.attachmentIds,
      });
      if (validationErrors) {
        formApi.setErrorMap({
          onSubmit: {
            form: ErrorMessage.validation.failed,
            fields: mapToFormError(validationErrors.fieldErrors),
          },
        });
      } else if (serverError) {
        formApi.setErrorMap({ onSubmit: { form: serverError, fields: {} } });
      } else {
        toast.add({
          type: "success",
          description: isNote ? "Private note added." : "Reply sent.",
        });
        // Back to a reply: a note is a deliberate choice, every time.
        formApi.reset();
        uploads.reset();
        reportReplying(false);
      }
    },
  });

  return (
    <form.Subscribe selector={(state) => state.values.mode === "note"}>
      {(isNoteCard) => (
        <Card
          className={cn(
            isNoteCard && "bg-note ring-note-border transition-colors"
          )}
        >
          <CardContent>
            <form
              method="post"
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                form.handleSubmit();
              }}
            >
              <FieldGroup>
                <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                  {(errors) =>
                    typeof errors === "string" ? (
                      <Alert className="border border-destructive/30 bg-destructive/10">
                        <AlertTriangleIcon />
                        <AlertTitle>Request Error</AlertTitle>
                        <AlertDescription>{errors}</AlertDescription>
                      </Alert>
                    ) : null
                  }
                </form.Subscribe>

                <form.Field name="mode">
                  {(field) => (
                    <ToggleGroup
                      aria-label="What to write"
                      className="self-start"
                      onValueChange={(value) => {
                        const [next] = value;
                        if (isMode(next)) {
                          field.handleChange(next);
                        }
                      }}
                      value={[field.state.value]}
                      variant="outline"
                    >
                      <ToggleGroupItem
                        className="aria-pressed:border-primary/50 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                        value="reply"
                      >
                        Reply to customer
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        className="aria-pressed:border-primary/50 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                        value="note"
                      >
                        <LockIcon aria-hidden="true" data-icon="inline-start" />
                        Private note
                      </ToggleGroupItem>
                    </ToggleGroup>
                  )}
                </form.Field>

                <form.Subscribe selector={(state) => state.values.mode}>
                  {(mode) => {
                    const isNote = mode === "note";
                    return (
                      <>
                        <form.Field name="body">
                          {(field) => {
                            const isInvalid =
                              field.state.meta.isTouched &&
                              !field.state.meta.isValid;
                            return (
                              <Field data-invalid={isInvalid}>
                                <FieldLabel htmlFor={field.name}>
                                  {isNote
                                    ? "Private note"
                                    : `Reply to ${requesterName}`}
                                </FieldLabel>
                                <Textarea
                                  aria-invalid={isInvalid}
                                  className={cn(
                                    "min-h-28",
                                    isNote && "border-dashed border-note-border"
                                  )}
                                  id={field.name}
                                  maxLength={MESSAGE_MAX_LENGTH}
                                  name={field.name}
                                  onBlur={field.handleBlur}
                                  onChange={(e) =>
                                    field.handleChange(e.target.value)
                                  }
                                  required
                                  rows={5}
                                  value={field.state.value}
                                />
                                <FieldError errors={field.state.meta.errors} />
                                <FieldDescription>
                                  {isNote
                                    ? "Only your team can see this. The customer cannot."
                                    : "The customer sees this on their ticket page."}
                                </FieldDescription>
                              </Field>
                            );
                          }}
                        </form.Field>

                        <AttachmentPicker uploads={uploads} />

                        {isNote ? null : (
                          <form.Field name="status">
                            {(field) => (
                              <Field>
                                <FieldLabel htmlFor={field.name}>
                                  After sending, set the ticket to
                                </FieldLabel>
                                <Select
                                  items={TICKET_STATUSES.map((status) => ({
                                    label: TICKET_STATUS_LABELS[status],
                                    value: status,
                                  }))}
                                  onValueChange={(value) => {
                                    if (isTicketStatus(value)) {
                                      field.handleChange(value);
                                    }
                                  }}
                                  value={field.state.value}
                                >
                                  <SelectTrigger
                                    className="w-52"
                                    id={field.name}
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {TICKET_STATUSES.map((status) => (
                                      <SelectItem key={status} value={status}>
                                        {TICKET_STATUS_LABELS[status]}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </Field>
                            )}
                          </form.Field>
                        )}

                        <form.Subscribe
                          selector={(state) => [
                            state.canSubmit,
                            state.isSubmitting,
                          ]}
                        >
                          {([canSubmit, isSubmitting]) => {
                            let label = isNote
                              ? "Add private note"
                              : "Send reply";
                            if (isSubmitting) {
                              label = "Sending…";
                            }
                            return (
                              <ButtonSpinner
                                className="w-fit self-end"
                                disabled={!canSubmit || uploads.isUploading}
                                spin={isSubmitting}
                                variant="default"
                              >
                                {label}
                              </ButtonSpinner>
                            );
                          }}
                        </form.Subscribe>
                      </>
                    );
                  }}
                </form.Subscribe>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      )}
    </form.Subscribe>
  );
};
