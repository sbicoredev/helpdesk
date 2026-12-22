"use client";

import { useMutation } from "@tanstack/react-query";

import { updateAllowedOriginsAction } from "../actions/workspace-action";
import type { UpdateAllowedOriginsInput } from "../schemas";

export const useUpdateAllowedOrigins = () =>
  useMutation({
    mutationFn: (input: UpdateAllowedOriginsInput) =>
      updateAllowedOriginsAction(input),
  });
