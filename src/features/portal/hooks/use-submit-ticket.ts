"use client";

import { useMutation } from "@tanstack/react-query";

import { submitTicketAction } from "../actions/portal-action";
import type { SubmitTicketInput } from "../schemas";
import { sendFirstFiles } from "../send-first-files";

/**
 * Files the ticket, then sends its files, which need the ticket to exist. The
 * result is the action's, plus the names of the files that did not arrive.
 */
export const useSubmitTicket = () =>
  useMutation({
    mutationFn: async ({
      input,
      files,
    }: {
      input: Omit<SubmitTicketInput, "withFiles">;
      files: File[];
    }) => {
      const result = await submitTicketAction({
        ...input,
        withFiles: files.length > 0,
      });
      const token = result?.data?.uploadToken;
      const failedFiles = token ? await sendFirstFiles(token, files) : [];
      return { result, failedFiles };
    },
  });
