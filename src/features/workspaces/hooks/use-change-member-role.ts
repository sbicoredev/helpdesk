"use client";

import { useMutation } from "@tanstack/react-query";

import { changeMemberRoleAction } from "../actions/team-action";
import type { ChangeMemberRoleInput } from "../schemas";

export const useChangeMemberRole = () =>
  useMutation({
    mutationFn: (input: ChangeMemberRoleInput) => changeMemberRoleAction(input),
  });
