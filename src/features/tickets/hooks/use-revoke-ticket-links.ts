"use client";

import { useMutation } from "@tanstack/react-query";

import { revokeTicketLinksAction } from "../actions/ticket-action";
import type { RevokeTicketLinksInput } from "../schemas";

export const useRevokeTicketLinks = () =>
  useMutation({
    mutationFn: (input: RevokeTicketLinksInput) =>
      revokeTicketLinksAction(input),
  });
