"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon } from "lucide-react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";
import { ErrorMessage } from "~/constants/error-message";

import { MAX_FRAME_ORIGINS } from "../frame-origin";
import { useUpdateAllowedOrigins } from "../hooks/use-update-allowed-origins";
import { widgetScriptTag } from "../public-page-url";
import { updateAllowedOriginsSchema } from "../schemas";

export const AllowedOriginsForm = ({
  origins,
  slug,
}: {
  origins: string[];
  slug: string;
}) => {
  const { mutateAsync } = useUpdateAllowedOrigins();

  const form = useForm({
    defaultValues: { sites: origins.join("\n") },
    validators: { onSubmit: updateAllowedOriginsSchema },
    onSubmit: async ({ value, formApi }) => {
      const { validationErrors, serverError } = await mutateAsync(value);
      if (validationErrors) {
        formApi.setErrorMap({
          onSubmit: { form: ErrorMessage.validation.failed, fields: {} },
        });
      } else if (serverError) {
        formApi.setErrorMap({ onSubmit: { form: serverError, fields: {} } });
      } else {
        toast.add({ type: "success", description: "Allowed sites saved." });
        // Show the list as it was stored.
        const { sites } = updateAllowedOriginsSchema.parse(value);
        formApi.reset({ sites: sites.join("\n") });
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Website widget</CardTitle>
        <CardDescription>
          Your request form can appear on your own website, behind a button in
          the corner. Only the sites listed here may show it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Field className="mb-5">
          <FieldLabel htmlFor="widget-tag">Script tag</FieldLabel>
          <Textarea
            className="font-mono text-xs"
            id="widget-tag"
            readOnly
            value={widgetScriptTag(slug)}
          />
          <FieldDescription>
            Paste it into the pages that should have the button.
          </FieldDescription>
        </Field>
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
                errors && typeof errors === "string" ? (
                  <Alert className="border border-red-500/20 bg-red-500/10">
                    <AlertTriangleIcon />
                    <AlertTitle>Request Error</AlertTitle>
                    <AlertDescription>{errors}</AlertDescription>
                  </Alert>
                ) : null
              }
            </form.Subscribe>

            <form.Field name="sites">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="allowed-sites">Allowed sites</FieldLabel>
                  <Textarea
                    aria-invalid={!field.state.meta.isValid}
                    id="allowed-sites"
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="https://www.example.com"
                    rows={MAX_FRAME_ORIGINS}
                    spellCheck={false}
                    value={field.state.value}
                  />
                  <FieldDescription>
                    Up to {MAX_FRAME_ORIGINS}, one per line, without a path.
                    With none listed, no site may show the form.
                  </FieldDescription>
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.Field>

            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
            >
              {([canSubmit, isSubmitting]) => (
                <ButtonSpinner
                  className="w-fit"
                  disabled={!canSubmit}
                  spin={isSubmitting}
                >
                  {isSubmitting ? "Saving…" : "Save sites"}
                </ButtonSpinner>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
};
