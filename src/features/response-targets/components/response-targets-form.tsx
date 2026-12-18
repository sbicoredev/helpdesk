"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { FieldError } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { toast } from "~/components/ui/toast";
import { ErrorMessage } from "~/constants/error-message";
import { formatDuration } from "~/features/tickets/format-duration";
import { TICKET_PRIORITY_LABELS } from "~/features/tickets/types";

import { useUpdateResponseTargets } from "../hooks/use-update-response-targets";
import { updateResponseTargetsSchema } from "../schemas";
import type { ResponseTarget } from "../types";
import { TARGET_MINUTES_MAX, TARGET_MINUTES_MIN } from "../types";

const readable = (minutes: number) =>
  Number.isFinite(minutes) && minutes >= TARGET_MINUTES_MIN
    ? formatDuration(minutes * 60)
    : "";

const MinutesInput = ({
  errors,
  id,
  isValid,
  label,
  onBlur,
  onChange,
  value,
}: {
  errors: ComponentProps<typeof FieldError>["errors"];
  id: string;
  isValid: boolean;
  label: string;
  onBlur: () => void;
  onChange: (minutes: number) => void;
  value: number;
}) => (
  <div className="space-y-1">
    <Input
      aria-invalid={!isValid}
      aria-label={label}
      className="w-28"
      id={id}
      inputMode="numeric"
      max={TARGET_MINUTES_MAX}
      min={TARGET_MINUTES_MIN}
      name={id}
      onBlur={onBlur}
      onChange={(e) => onChange(e.target.valueAsNumber)}
      type="number"
      value={Number.isNaN(value) ? "" : value}
    />
    <p className="text-xs text-muted-foreground">{readable(value)}</p>
    <FieldError errors={errors} />
  </div>
);

export const ResponseTargetsForm = ({
  targets,
}: {
  /** One for each priority, most urgent first. */
  targets: ResponseTarget[];
}) => {
  const { mutateAsync } = useUpdateResponseTargets();

  const form = useForm({
    defaultValues: { targets },
    validators: { onSubmit: updateResponseTargetsSchema },
    onSubmit: async ({ value, formApi }) => {
      const { validationErrors, serverError } = await mutateAsync(value);
      if (validationErrors) {
        formApi.setErrorMap({
          onSubmit: { form: ErrorMessage.validation.failed, fields: {} },
        });
      } else if (serverError) {
        formApi.setErrorMap({ onSubmit: { form: serverError, fields: {} } });
      } else {
        toast.add({ type: "success", description: "Response targets saved." });
        formApi.reset(value);
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Response targets</CardTitle>
        <CardDescription>
          How soon your team promises to reply to a ticket and to resolve it,
          counted round the clock. The resolution clock stops while a ticket
          waits for the customer or is resolved. A change applies to tickets
          filed afterwards and to tickets whose priority changes; it does not
          move the times of tickets already open.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            form.handleSubmit();
          }}
        >
          <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
            {(errors) =>
              errors && typeof errors === "string" ? (
                <Alert className="mb-4 border border-red-500/20 bg-red-500/10">
                  <AlertTriangleIcon />
                  <AlertTitle>Request Error</AlertTitle>
                  <AlertDescription>{errors}</AlertDescription>
                </Alert>
              ) : null
            }
          </form.Subscribe>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pe-3 font-medium" scope="col">
                    Priority
                  </th>
                  <th className="py-2 pe-3 font-medium" scope="col">
                    First reply (minutes)
                  </th>
                  <th className="py-2 font-medium" scope="col">
                    Resolution (minutes)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {targets.map(({ priority }, index) => (
                  <tr key={priority}>
                    <th className="py-3 pe-3 align-top font-medium" scope="row">
                      {TICKET_PRIORITY_LABELS[priority]}
                    </th>
                    <td className="py-3 pe-3 align-top">
                      <form.Field
                        name={`targets[${index}].firstResponseMinutes` as const}
                      >
                        {(field) => (
                          <MinutesInput
                            errors={field.state.meta.errors}
                            id={field.name}
                            isValid={field.state.meta.isValid}
                            label={`${TICKET_PRIORITY_LABELS[priority]}: first reply, in minutes`}
                            onBlur={field.handleBlur}
                            onChange={field.handleChange}
                            value={field.state.value}
                          />
                        )}
                      </form.Field>
                    </td>
                    <td className="py-3 align-top">
                      <form.Field
                        name={`targets[${index}].resolutionMinutes` as const}
                      >
                        {(field) => (
                          <MinutesInput
                            errors={field.state.meta.errors}
                            id={field.name}
                            isValid={field.state.meta.isValid}
                            label={`${TICKET_PRIORITY_LABELS[priority]}: resolution, in minutes`}
                            onBlur={field.handleBlur}
                            onChange={field.handleChange}
                            value={field.state.value}
                          />
                        )}
                      </form.Field>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form.Subscribe
            selector={(state) => [state.canSubmit, state.isSubmitting]}
          >
            {([canSubmit, isSubmitting]) => (
              <ButtonSpinner
                className="mt-4 w-fit"
                disabled={!canSubmit}
                spin={isSubmitting}
              >
                {isSubmitting ? "Saving…" : "Save targets"}
              </ButtonSpinner>
            )}
          </form.Subscribe>
        </form>
      </CardContent>
    </Card>
  );
};
