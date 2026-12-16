"use client";

import { useMutation } from "@tanstack/react-query";

import { inviteMemberAction } from "../actions/team-action";
import type { InviteMemberInput } from "../schemas";

export const useInviteMember = () =>
  useMutation({
    mutationFn: (input: InviteMemberInput) => inviteMemberAction(input),
  });
