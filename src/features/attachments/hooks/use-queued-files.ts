"use client";

import { useRef, useState } from "react";

import { ATTACHMENT_MAX_BYTES, ATTACHMENTS_PER_MESSAGE } from "../types";
import type { UploadItem } from "./use-attachment-uploads";

type Queued = { key: string; file: File };

/**
 * Files chosen for a message that does not exist yet, such as a new ticket:
 * nothing can be stored until it does, so they wait here, as the files
 * themselves. The same limits as for stored files apply; a file that is too
 * large stays in the list so the person sees why it will not be sent.
 */
export function useQueuedFiles() {
  const [queued, setQueued] = useState<Queued[]>([]);
  const nextKey = useRef(0);

  /** Returns how many of the files there was no room for. */
  const add = (files: File[]) => {
    const room = Math.max(0, ATTACHMENTS_PER_MESSAGE - queued.length);
    const accepted = files.slice(0, room);
    setQueued((current) => [
      ...current,
      ...accepted.map((file) => {
        nextKey.current += 1;
        return { key: String(nextKey.current), file };
      }),
    ]);
    return files.length - accepted.length;
  };

  const remove = (key: string) =>
    setQueued((current) => current.filter((item) => item.key !== key));

  const items = queued.map(({ key, file }): UploadItem => {
    const base = { key, name: file.name, sizeBytes: file.size };
    return file.size > ATTACHMENT_MAX_BYTES
      ? { ...base, state: "failed", error: "Larger than 4 MB." }
      : { ...base, state: "queued" };
  });

  return {
    items,
    add,
    remove,
    reset: () => setQueued([]),
    /** The files that will be sent. */
    files: queued
      .filter(({ file }) => file.size <= ATTACHMENT_MAX_BYTES)
      .map(({ file }) => file),
    isFull: queued.length >= ATTACHMENTS_PER_MESSAGE,
  };
}
