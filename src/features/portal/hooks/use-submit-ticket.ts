"use client";

import { useMutation } from "@tanstack/react-query";

import { submitTicketAction } from "../actions/portal-action";
import type { SubmitTicketInput } from "../schemas";

export const useSubmitTicket = () =>
  useMutation({
    mutationFn: (input: SubmitTicketInput) => submitTicketAction(input),
  });
