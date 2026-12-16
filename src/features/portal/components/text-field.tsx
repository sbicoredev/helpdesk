"use client";

import type { AnyFieldApi } from "@tanstack/react-form";
import type { ChangeEvent, ComponentProps } from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";

type Props = {
  field: AnyFieldApi;
  label: string;
  description?: string;
  multiline?: boolean;
} & Omit<
  ComponentProps<"input">,
  "id" | "name" | "value" | "onChange" | "onBlur" | "ref"
>;

/** A labelled input or textarea bound to a TanStack Form field. */
export const TextField = ({
  field,
  label,
  description,
  multiline = false,
  ...inputProps
}: Props) => {
  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
  const handleChange = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => field.handleChange(event.target.value);
  const shared = {
    "aria-invalid": isInvalid,
    id: field.name,
    name: field.name,
    onBlur: field.handleBlur,
    onChange: handleChange,
    required: true,
    value: field.state.value,
  };

  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {multiline ? (
        <Textarea {...shared} maxLength={inputProps.maxLength} rows={6} />
      ) : (
        <Input {...shared} {...inputProps} />
      )}
      <FieldError errors={field.state.meta.errors} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
};
