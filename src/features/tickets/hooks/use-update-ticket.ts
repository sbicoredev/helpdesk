"use client";

import { useMutation } from "@tanstack/react-query";

import { updateTicketAction } from "../actions/ticket-action";
import type { UpdateTicketInput } from "../schemas";

export const useUpdateTicket = () =>
  useMutation({
    mutationFn: (input: UpdateTicketInput) => updateTicketAction(input),
  });
