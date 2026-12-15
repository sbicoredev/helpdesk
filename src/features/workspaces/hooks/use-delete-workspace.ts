"use client";

import { useMutation } from "@tanstack/react-query";

import { deleteWorkspaceAction } from "../actions/workspace-action";
import type { DeleteWorkspaceInput } from "../schemas";

export const useDeleteWorkspace = () =>
  useMutation({
    mutationFn: (input: DeleteWorkspaceInput) => deleteWorkspaceAction(input),
  });
