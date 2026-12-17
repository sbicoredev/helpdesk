"use client";

import { useMutation } from "@tanstack/react-query";

import { replyToTicketAction } from "../actions/portal-action";
import type { ReplyToTicketInput } from "../schemas";

export const useReplyToTicket = () =>
  useMutation({
    mutationFn: (input: ReplyToTicketInput) => replyToTicketAction(input),
  });
