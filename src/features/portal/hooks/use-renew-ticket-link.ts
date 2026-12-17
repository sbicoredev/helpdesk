"use client";

import { useMutation } from "@tanstack/react-query";

import { renewTicketLinkAction } from "../actions/portal-action";
import type { RenewTicketLinkInput } from "../schemas";

export const useRenewTicketLink = () =>
  useMutation({
    mutationFn: (input: RenewTicketLinkInput) => renewTicketLinkAction(input),
  });
