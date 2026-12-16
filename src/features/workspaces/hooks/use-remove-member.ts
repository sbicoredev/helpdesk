"use client";

import { useMutation } from "@tanstack/react-query";

import { removeMemberAction } from "../actions/team-action";
import type { RemoveMemberInput } from "../schemas";

export const useRemoveMember = () =>
  useMutation({
    mutationFn: (input: RemoveMemberInput) => removeMemberAction(input),
  });
