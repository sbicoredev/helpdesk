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
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { toast } from "~/components/ui/toast";
import { ErrorMessage } from "~/constants/error-message";
import { mapToFormError } from "~/utils/form";

import { useInviteMember } from "../hooks/use-invite-member";
import { inviteMemberSchema } from "../schemas";
import type { InvitableRole } from "../types";
import { INVITABLE_ROLES, ROLE_LABELS } from "../types";

const isInvitableRole = (value: unknown): value is InvitableRole =>
  INVITABLE_ROLES.some((role) => role === value);

export const InviteMemberForm = ({
  canInviteAdmins,
}: {
  /** The owner can invite admins; an admin can only invite agents. */
  canInviteAdmins: boolean;
}) => {
  const { mutateAsync, isSuccess } = useInviteMember();

  const form = useForm({
    defaultValues: { email: "", role: "agent" as InvitableRole },
    validators: { onSubmit: inviteMemberSchema },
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
      } else {
        toast.add({
          type: "success",
          description: `Invitation sent to ${value.email.trim().toLowerCase()}.`,
        });
        formApi.reset();
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite a colleague</CardTitle>
        <CardDescription>
          We email them to say they are invited. They sign in or create an
          account with that address and choose &quot;Join&quot;. The invitation
          is valid for 7 days.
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
                typeof errors === "string" && isSuccess ? (
                  <Alert className="border border-destructive/30 bg-destructive/10">
                    <AlertTriangleIcon />
                    <AlertTitle>Request Error</AlertTitle>
                    <AlertDescription>{errors}</AlertDescription>
                  </Alert>
                ) : null
              }
            </form.Subscribe>

            <form.Field name="email">
              {(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>Email address</FieldLabel>
                    <Input
                      aria-invalid={isInvalid}
                      autoComplete="off"
                      id={field.name}
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                      type="email"
                      value={field.state.value}
                    />
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                );
              }}
            </form.Field>

            {canInviteAdmins ? (
              <form.Field name="role">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor={field.name}>Role</FieldLabel>
                    <Select
                      items={INVITABLE_ROLES.map((role) => ({
                        label: ROLE_LABELS[role],
                        value: role,
                      }))}
                      onValueChange={(value) => {
                        if (isInvitableRole(value)) {
                          field.handleChange(value);
                        }
                      }}
                      value={field.state.value}
                    >
                      <SelectTrigger className="w-40" id={field.name}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INVITABLE_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      Admins can invite and remove agents and set up the help
                      desk. Agents work on tickets.
                    </FieldDescription>
                  </Field>
                )}
              </form.Field>
            ) : null}

            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
            >
              {([canSubmit, isSubmitting]) => (
                <ButtonSpinner
                  className="w-fit"
                  disabled={!canSubmit}
                  spin={isSubmitting}
                >
                  {isSubmitting ? "Sending…" : "Send invitation"}
                </ButtonSpinner>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
};
