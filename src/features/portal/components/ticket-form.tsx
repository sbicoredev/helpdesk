"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon, CircleCheckIcon } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { FieldGroup } from "~/components/ui/field";
import { ErrorMessage } from "~/constants/error-message";
import { AttachmentPicker } from "~/features/attachments/components/attachment-picker";
import { useQueuedFiles } from "~/features/attachments/hooks/use-queued-files";
import { MESSAGE_MAX_LENGTH } from "~/features/tickets/types";
import { mapToFormError } from "~/utils/form";

import { useSubmitTicket } from "../hooks/use-submit-ticket";
import {
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  ticketFormSchema,
} from "../schemas";
import { TextField } from "./text-field";

export const TicketForm = ({
  slug,
  workspaceName,
}: {
  slug: string;
  workspaceName: string;
}) => {
  const { mutateAsync } = useSubmitTicket();
  const [submitted, setSubmitted] = useState(false);
  const [failedFiles, setFailedFiles] = useState<string[]>([]);
  const queued = useQueuedFiles();

  const form = useForm({
    defaultValues: {
      slug,
      name: "",
      email: "",
      subject: "",
      message: "",
      website: "",
    },
    validators: { onSubmit: ticketFormSchema },
    onSubmit: async ({ value, formApi }) => {
      const { result, failedFiles: notSent } = await mutateAsync({
        input: value,
        files: queued.files,
      });
      const { validationErrors, serverError } = result ?? {};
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
        setFailedFiles(notSent);
        setSubmitted(true);
      }
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    form.handleSubmit();
  };

  if (submitted) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="flex items-center gap-2 text-2xl font-medium whitespace-normal lg:text-2xl">
              <CircleCheckIcon className="size-6 text-green-600" />
              Request received
            </h1>
          </CardTitle>
          <CardDescription>
            Thank you. {workspaceName} has your request. We are sending a
            message with a private link to follow it, and the answer will come
            by email.
          </CardDescription>
        </CardHeader>
        {failedFiles.length > 0 ? (
          <CardContent>
            <Alert className="border border-amber-500/20 bg-amber-500/10">
              <AlertTriangleIcon />
              <AlertTitle>Some files did not arrive</AlertTitle>
              <AlertDescription>
                Your request was sent without {failedFiles.join(", ")}. You can
                add files by replying on the page the link in our message opens.
              </AlertDescription>
            </Alert>
          </CardContent>
        ) : null}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl font-medium wrap-break-word whitespace-normal lg:text-2xl">
            Contact {workspaceName}
          </h1>
        </CardTitle>
        <CardDescription>
          Tell us what you need. We answer by email, so check the address you
          give us.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" onSubmit={handleSubmit}>
          <FieldGroup>
            <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
              {(errors) =>
                typeof errors === "string" ? (
                  <Alert className="border border-red-500/20 bg-red-500/10">
                    <AlertTriangleIcon />
                    <AlertTitle>Request Error</AlertTitle>
                    <AlertDescription>{errors}</AlertDescription>
                  </Alert>
                ) : null
              }
            </form.Subscribe>

            <form.Field name="name">
              {(field) => (
                <TextField
                  autoComplete="name"
                  field={field}
                  label="Your name"
                  maxLength={NAME_MAX_LENGTH}
                />
              )}
            </form.Field>

            <form.Field name="email">
              {(field) => (
                <TextField
                  autoComplete="email"
                  description="Our answer is sent here. We do not check the address, so make sure it is yours."
                  field={field}
                  label="Email address"
                  maxLength={EMAIL_MAX_LENGTH}
                  type="email"
                />
              )}
            </form.Field>

            <form.Field name="subject">
              {(field) => (
                <TextField
                  autoComplete="off"
                  field={field}
                  label="Subject"
                  maxLength={SUBJECT_MAX_LENGTH}
                />
              )}
            </form.Field>

            <form.Field name="message">
              {(field) => (
                <TextField
                  field={field}
                  label="Message"
                  maxLength={MESSAGE_MAX_LENGTH}
                  multiline
                />
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <AttachmentPicker disabled={isSubmitting} uploads={queued} />
              )}
            </form.Subscribe>

            {/* The trap field. Off screen, out of the tab order and hidden from
                screen readers, so only a script that fills every input finds it. */}
            <div
              aria-hidden="true"
              className="absolute -start-[9999px] h-0 w-0 overflow-hidden"
            >
              <form.Field name="website">
                {(field) => (
                  <label htmlFor={field.name}>
                    Leave this empty
                    <input
                      autoComplete="off"
                      id={field.name}
                      name={field.name}
                      onChange={(e) => field.handleChange(e.target.value)}
                      tabIndex={-1}
                      type="text"
                      value={field.state.value}
                    />
                  </label>
                )}
              </form.Field>
            </div>

            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
            >
              {([canSubmit, isSubmitting]) => (
                <ButtonSpinner disabled={!canSubmit} spin={isSubmitting}>
                  {isSubmitting ? "Sending…" : "Send request"}
                </ButtonSpinner>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
};
