"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Card, CardContent } from "~/components/ui/card";
import { FieldGroup } from "~/components/ui/field";
import { toast } from "~/components/ui/toast";
import { ErrorMessage } from "~/constants/error-message";
import { AttachmentPicker } from "~/features/attachments/components/attachment-picker";
import type { TicketStatus } from "~/features/tickets/types";
import { MESSAGE_MAX_LENGTH } from "~/features/tickets/types";
import { mapToFormError } from "~/utils/form";

import { useCustomerAttachments } from "../hooks/use-customer-attachments";
import { useReplyToTicket } from "../hooks/use-reply-to-ticket";
import { replyToTicketSchema } from "../schemas";
import { TextField } from "./text-field";

type FormState = {
  errorMap: { onSubmit?: unknown };
  canSubmit: boolean;
  isSubmitting: boolean;
};

const selectSubmitError = (state: FormState) => state.errorMap.onSubmit;
const selectSubmitState = (state: FormState) =>
  [state.canSubmit, state.isSubmitting] as const;

export const TicketReplyForm = ({
  token,
  status,
}: {
  token: string;
  status: TicketStatus;
}) => {
  const { mutateAsync } = useReplyToTicket();
  const router = useRouter();
  const uploads = useCustomerAttachments(token);

  const form = useForm({
    defaultValues: { token, body: "", attachmentIds: [] as string[] },
    validators: { onSubmit: replyToTicketSchema },
    onSubmit: async ({ value, formApi }) => {
      const { validationErrors, serverError } = await mutateAsync({
        ...value,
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
        toast.add({ type: "success", description: "Reply sent." });
        formApi.reset();
        uploads.reset();
        router.refresh();
      }
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    form.handleSubmit();
  };

  return (
    <Card>
      <CardContent>
        <form method="post" onSubmit={handleSubmit}>
          <FieldGroup>
            <form.Subscribe selector={selectSubmitError}>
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

            <form.Field name="body">
              {(field) => (
                <TextField
                  description={
                    status === "resolved"
                      ? "This request is marked resolved. Replying reopens it."
                      : "Your reply goes to the team and appears above."
                  }
                  field={field}
                  label="Your reply"
                  maxLength={MESSAGE_MAX_LENGTH}
                  multiline
                />
              )}
            </form.Field>

            <AttachmentPicker uploads={uploads} />

            <form.Subscribe selector={selectSubmitState}>
              {([canSubmit, isSubmitting]) => (
                <ButtonSpinner
                  className="w-fit"
                  disabled={!canSubmit || uploads.isUploading}
                  spin={isSubmitting}
                >
                  {isSubmitting ? "Sending…" : "Send reply"}
                </ButtonSpinner>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
};
