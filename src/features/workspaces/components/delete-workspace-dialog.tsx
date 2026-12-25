"use client";

import { useForm } from "@tanstack/react-form";
import { AlertTriangleIcon } from "lucide-react";
import { useState } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";

import { useDeleteWorkspace } from "../hooks/use-delete-workspace";

export const DeleteWorkspaceDialog = ({
  organizationName,
}: {
  organizationName: string;
}) => {
  const { mutateAsync } = useDeleteWorkspace();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const form = useForm({
    defaultValues: { confirmName: "" },
    onSubmit: async ({ value }) => {
      const { serverError } = await mutateAsync(value);
      setError(serverError);
    },
  });

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger
        render={<Button variant="destructive">Delete workspace</Button>}
      />

      <DialogContent>
        <DialogTitle>Delete {organizationName}?</DialogTitle>
        <DialogDescription className="text-justify">
          This removes the workspace and everything in it for every member, and
          it cannot be undone. Type the workspace name to confirm.
        </DialogDescription>
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            {error ? (
              <Alert className="border border-destructive/30 bg-destructive/10">
                <AlertTriangleIcon />
                <AlertTitle>Request Error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <form.Field name="confirmName">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>Workspace name</FieldLabel>
                  <Input
                    autoComplete="off"
                    id={field.name}
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder={organizationName}
                    value={field.state.value}
                  />
                </Field>
              )}
            </form.Field>
          </FieldGroup>
          <DialogFooter className="mt-4 gap-2">
            <DialogClose render={<Button variant="secondary" />}>
              Cancel
            </DialogClose>

            <form.Subscribe
              selector={(state) => [
                state.values.confirmName.trim() === organizationName,
                state.isSubmitting,
              ]}
            >
              {([matches, isSubmitting]) => (
                <ButtonSpinner
                  disabled={!matches}
                  spin={isSubmitting}
                  variant="destructive"
                >
                  {isSubmitting ? "Deleting..." : "Delete workspace"}
                </ButtonSpinner>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
