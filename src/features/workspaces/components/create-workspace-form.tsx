"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon } from "lucide-react";
import { useRef } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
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
import { Input } from "~/components/ui/input";
import { ErrorMessage } from "~/constants/error-message";
import { clientEnv } from "~/env/client";
import { useSignOut } from "~/features/auth";
import { mapToFormError } from "~/utils/form";

import { useCreateWorkspace } from "../hooks/use-create-workspace";
import { createWorkspaceSchema, suggestSlug } from "../schemas";

export const CreateWorkspaceForm = () => {
  const { mutateAsync, isSuccess } = useCreateWorkspace();
  const { mutate: signOut } = useSignOut();
  // Once the person edits the address themselves, stop overwriting it.
  const slugEdited = useRef<boolean>(false);

  const form = useForm({
    defaultValues: { name: "", slug: "" },
    validators: { onSubmit: createWorkspaceSchema },
    onSubmit: async ({ value, formApi }) => {
      const { validationErrors, serverError } = await mutateAsync(value);
      if (validationErrors) {
        formApi.setErrorMap({
          onSubmit: {
            form: ErrorMessage.validation.failed,
            fields: mapToFormError(validationErrors.fieldErrors),
          },
        });
      } else if (serverError) {
        formApi.setErrorMap({ onSubmit: { form: serverError, fields: {} } });
      }
    },
  });

  return (
    <div className="w-full max-w-lg place-self-center p-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Create your workspace</CardTitle>
          <CardDescription>
            A workspace is your company&apos;s help desk. Your customers send
            requests to its public page, and you and your team answer them here.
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
            <FieldGroup>
              <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                {(errors) =>
                  errors && isSuccess ? (
                    <Alert className="border border-red-500/20 bg-red-500/10">
                      <AlertTriangleIcon />
                      <AlertTitle>Request Error</AlertTitle>
                      <AlertDescription>{errors.toString()}</AlertDescription>
                    </Alert>
                  ) : null
                }
              </form.Subscribe>

              <form.Field name="name">
                {(field) => {
                  const isInvalid =
                    field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor={field.name}>Company name</FieldLabel>
                      <Input
                        aria-invalid={isInvalid}
                        autoComplete="organization"
                        id={field.name}
                        name={field.name}
                        onBlur={field.handleBlur}
                        onChange={(e) => {
                          field.handleChange(e.target.value);
                          if (!slugEdited.current) {
                            form.setFieldValue(
                              "slug",
                              suggestSlug(e.target.value)
                            );
                          }
                        }}
                        required
                        value={field.state.value}
                      />
                      <FieldError errors={field.state.meta.errors} />
                      <FieldDescription>
                        Shown to your customers and in the emails we send them.
                      </FieldDescription>
                    </Field>
                  );
                }}
              </form.Field>

              <form.Field name="slug">
                {(field) => {
                  const isInvalid =
                    field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor={field.name}>Page address</FieldLabel>
                      <Input
                        aria-invalid={isInvalid}
                        autoCapitalize="none"
                        autoCorrect="off"
                        id={field.name}
                        name={field.name}
                        onBlur={field.handleBlur}
                        onChange={(e) => {
                          slugEdited.current = true;
                          field.handleChange(e.target.value);
                        }}
                        required
                        spellCheck={false}
                        value={field.state.value}
                      />
                      <FieldError errors={field.state.meta.errors} />
                      <FieldDescription>
                        Your public page will be at{" "}
                        {clientEnv.NEXT_PUBLIC_APP_URL}
                        /support/{field.state.value || "your-address"}
                      </FieldDescription>
                    </Field>
                  );
                }}
              </form.Field>

              <form.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
              >
                {([canSubmit, isSubmitting]) => (
                  <ButtonSpinner disabled={!canSubmit} spin={isSubmitting}>
                    {isSubmitting ? "Creating…" : "Create workspace"}
                  </ButtonSpinner>
                )}
              </form.Subscribe>

              <FieldDescription className="text-center">
                Joining a colleague&apos;s company? Ask them to invite you, then
                come back here.{" "}
                <Button
                  className="h-auto p-0"
                  onClick={() => signOut()}
                  type="button"
                  variant="link"
                >
                  Sign out
                </Button>
              </FieldDescription>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};
