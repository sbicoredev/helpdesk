"use client";

import { useMutation } from "@tanstack/react-query";

import { createWorkspaceAction } from "../actions/workspace-action";
import type { CreateWorkspaceInput } from "../schemas";

export const useCreateWorkspace = () =>
  useMutation({
    mutationFn: (input: CreateWorkspaceInput) => createWorkspaceAction(input),
  });
