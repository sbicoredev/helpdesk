"use client";

import { useMutation } from "@tanstack/react-query";

import { acceptInvitationAction } from "../actions/workspace-action";
import type { InvitationIdInput } from "../schemas";

export const useAcceptInvitation = () =>
  useMutation({
    mutationFn: (input: InvitationIdInput) => acceptInvitationAction(input),
  });
