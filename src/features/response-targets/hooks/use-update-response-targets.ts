"use client";

import { useMutation } from "@tanstack/react-query";

import { updateResponseTargetsAction } from "../actions/response-targets-action";
import type { UpdateResponseTargetsInput } from "../schemas";

export const useUpdateResponseTargets = () =>
  useMutation({
    mutationFn: (input: UpdateResponseTargetsInput) =>
      updateResponseTargetsAction(input),
  });
