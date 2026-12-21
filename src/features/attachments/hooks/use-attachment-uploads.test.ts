import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ATTACHMENT_MAX_BYTES } from "../types";
import { useAttachmentUploads } from "./use-attachment-uploads";

const upload = vi.fn();
const discard = vi.fn();
const file = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name);

const setup = () => renderHook(() => useAttachmentUploads({ upload, discard }));

beforeEach(() => {
  vi.resetAllMocks();
  upload.mockImplementation((chosen: File) =>
    Promise.resolve({ id: `id-${chosen.name}` })
  );
});

describe("useAttachmentUploads", () => {
  it("uploads a file as soon as it is chosen and then lists it as ready", async () => {
    const { result } = setup();

    act(() => {
      result.current.add([file("a.png")]);
    });

    expect(result.current.items[0]).toMatchObject({
      name: "a.png",
      state: "uploading",
    });
    expect(result.current.isUploading).toBe(true);
    expect(result.current.attachmentIds).toEqual([]);
    await waitFor(() => expect(result.current.isUploading).toBe(false));
    expect(result.current.items[0]).toMatchObject({
      state: "ready",
      id: "id-a.png",
    });
    expect(result.current.attachmentIds).toEqual(["id-a.png"]);
  });

  it("uploads each file in its own call", async () => {
    const { result } = setup();

    act(() => {
      result.current.add([file("a.png"), file("b.pdf")]);
    });

    await waitFor(() => expect(result.current.attachmentIds).toHaveLength(2));
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("takes three files at most and says how many it left out", () => {
    const { result } = setup();
    let left = -1;

    act(() => {
      left = result.current.add([
        file("1.png"),
        file("2.png"),
        file("3.png"),
        file("4.png"),
        file("5.png"),
      ]);
    });

    expect(left).toBe(2);
    expect(result.current.items).toHaveLength(3);
    expect(result.current.isFull).toBe(true);
    expect(upload).toHaveBeenCalledTimes(3);
  });

  it("does not upload a file over the limit, and lists it as failed", () => {
    const { result } = setup();

    act(() => {
      result.current.add([file("big.pdf", ATTACHMENT_MAX_BYTES + 1)]);
    });

    expect(upload).not.toHaveBeenCalled();
    expect(result.current.items[0]).toMatchObject({
      state: "failed",
      error: "Larger than 4 MB.",
    });
    expect(result.current.attachmentIds).toEqual([]);
  });

  it("shows the reason an upload was refused and sends nothing for it", async () => {
    upload.mockRejectedValue(
      new Error("Attach a PNG, JPEG, WebP or PDF file.")
    );
    const { result } = setup();

    act(() => {
      result.current.add([file("a.html")]);
    });

    await waitFor(() =>
      expect(result.current.items[0]).toMatchObject({
        state: "failed",
        error: "Attach a PNG, JPEG, WebP or PDF file.",
      })
    );
    expect(result.current.attachmentIds).toEqual([]);
  });

  it("gives up a stored file that is removed", async () => {
    const { result } = setup();
    act(() => {
      result.current.add([file("a.png")]);
    });
    await waitFor(() => expect(result.current.attachmentIds).toHaveLength(1));

    act(() => {
      result.current.remove(result.current.items[0]?.key ?? "");
    });

    expect(discard).toHaveBeenCalledExactlyOnceWith("id-a.png");
    expect(result.current.items).toEqual([]);
  });

  it("gives a file up once stored when it was removed while uploading", async () => {
    let finish: (value: { id: string }) => void = () => undefined;
    upload.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { result } = setup();
    act(() => {
      result.current.add([file("a.png")]);
    });

    act(() => {
      result.current.remove(result.current.items[0]?.key ?? "");
    });
    expect(discard).not.toHaveBeenCalled();
    await act(async () => {
      finish({ id: "late" });
      await Promise.resolve();
    });

    expect(discard).toHaveBeenCalledExactlyOnceWith("late");
    expect(result.current.items).toEqual([]);
  });

  it("does not discard a file that failed, and frees its place", async () => {
    upload.mockRejectedValue(new Error("nope"));
    const { result } = setup();
    act(() => {
      result.current.add([file("a.png")]);
    });
    await waitFor(() => expect(result.current.items[0]?.state).toBe("failed"));

    act(() => {
      result.current.remove(result.current.items[0]?.key ?? "");
    });

    expect(discard).not.toHaveBeenCalled();
    expect(result.current.isFull).toBe(false);
  });

  it("forgets the files after the message is sent without giving them up", async () => {
    const { result } = setup();
    act(() => {
      result.current.add([file("a.png")]);
    });
    await waitFor(() => expect(result.current.attachmentIds).toHaveLength(1));

    act(() => result.current.reset());

    expect(result.current.items).toEqual([]);
    expect(discard).not.toHaveBeenCalled();
  });
});
