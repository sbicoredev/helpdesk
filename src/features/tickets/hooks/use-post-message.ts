"use client";

import { useMutation } from "@tanstack/react-query";

import { postMessageAction } from "../actions/ticket-action";
import type { PostMessageInput } from "../schemas";

export const usePostMessage = () =>
  useMutation({
    mutationFn: (input: PostMessageInput) => postMessageAction(input),
  });
