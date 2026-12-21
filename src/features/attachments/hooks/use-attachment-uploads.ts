"use client";

import { useRef, useState } from "react";

import { ATTACHMENT_MAX_BYTES, ATTACHMENTS_PER_MESSAGE } from "../types";

type Progress =
  /** Chosen, not stored yet: it goes with the message when that is sent. */
  | { state: "queued" }
  | { state: "uploading" }
  | { state: "ready"; id: string }
  | { state: "failed"; error: string };

export type UploadItem = {
  key: string;
  name: string;
  sizeBytes: number;
} & Progress;

type Options = {
  /** Stores one file and returns the id to attach it by. Throws to refuse it. */
  upload: (file: File) => Promise<{ id: string }>;
  /** Gives up a file that was stored but will not be sent. */
  discard: (id: string) => void;
};

/**
 * The files a person is attaching to a message they have not sent yet. Each is
 * uploaded the moment it is chosen, one request apiece, so the message itself
 * stays small; sending the message then names the ones that are ready. A file
 * that is removed after it was stored is given up, even if the upload was still
 * running when it was removed.
 */
export function useAttachmentUploads({ upload, discard }: Options) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const nextKey = useRef(0);
  const removedWhileUploading = useRef(new Set<string>());

  const settle = (key: string, progress: Progress) =>
    setItems((current) =>
      current.map((item) =>
        item.key === key ? { ...item, ...progress } : item
      )
    );

  const start = async (key: string, file: File) => {
    try {
      const { id } = await upload(file);
      if (removedWhileUploading.current.delete(key)) {
        discard(id);
        return;
      }
      settle(key, { state: "ready", id });
    } catch (error) {
      removedWhileUploading.current.delete(key);
      settle(key, {
        state: "failed",
        error: error instanceof Error ? error.message : "Upload failed.",
      });
    }
  };

  /** Returns how many of the files there was no room for. */
  const add = (files: File[]) => {
    const room = Math.max(0, ATTACHMENTS_PER_MESSAGE - items.length);
    const accepted = files.slice(0, room);
    const added = accepted.map((file): [UploadItem, File | null] => {
      nextKey.current += 1;
      const base = {
        key: String(nextKey.current),
        name: file.name,
        sizeBytes: file.size,
      };
      // Also checked on the server; this only avoids a doomed upload.
      if (file.size > ATTACHMENT_MAX_BYTES) {
        return [{ ...base, state: "failed", error: "Larger than 4 MB." }, null];
      }
      return [{ ...base, state: "uploading" }, file];
    });
    setItems((current) => [...current, ...added.map(([item]) => item)]);
    for (const [item, file] of added) {
      if (file) {
        start(item.key, file);
      }
    }
    return files.length - accepted.length;
  };

  const remove = (key: string) => {
    const item = items.find((candidate) => candidate.key === key);
    if (item?.state === "ready") {
      discard(item.id);
    } else if (item?.state === "uploading") {
      removedWhileUploading.current.add(key);
    }
    setItems((current) => current.filter((candidate) => candidate.key !== key));
  };

  /** After the message is sent: its files belong to it now. */
  const reset = () => setItems([]);

  return {
    items,
    add,
    remove,
    reset,
    attachmentIds: items.flatMap((item) =>
      item.state === "ready" ? [item.id] : []
    ),
    isUploading: items.some((item) => item.state === "uploading"),
    isFull: items.length >= ATTACHMENTS_PER_MESSAGE,
  };
}

export type AttachmentUploads = ReturnType<typeof useAttachmentUploads>;
