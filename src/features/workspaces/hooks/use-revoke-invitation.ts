"use client";

import { useMutation } from "@tanstack/react-query";

import { revokeInvitationAction } from "../actions/team-action";
import type { InvitationIdInput } from "../schemas";

export const useRevokeInvitation = () =>
  useMutation({
    mutationFn: (input: InvitationIdInput) => revokeInvitationAction(input),
  });
