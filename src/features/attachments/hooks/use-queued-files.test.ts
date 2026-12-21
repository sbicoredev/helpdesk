import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ATTACHMENT_MAX_BYTES } from "../types";
import { useQueuedFiles } from "./use-queued-files";

const file = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type: "image/png" });

describe("useQueuedFiles", () => {
  it("lists a chosen file as waiting to be sent", () => {
    const { result } = renderHook(() => useQueuedFiles());

    act(() => {
      result.current.add([file("a.png")]);
    });

    expect(result.current.items).toMatchObject([
      { name: "a.png", sizeBytes: 10, state: "queued" },
    ]);
    expect(result.current.files).toHaveLength(1);
  });

  it("takes three files and reports how many had no room", () => {
    const { result } = renderHook(() => useQueuedFiles());
    let left = -1;

    act(() => {
      left = result.current.add([
        file("a.png"),
        file("b.png"),
        file("c.png"),
        file("d.png"),
      ]);
    });

    expect(left).toBe(1);
    expect(result.current.items.map((item) => item.name)).toEqual([
      "a.png",
      "b.png",
      "c.png",
    ]);
    expect(result.current.isFull).toBe(true);
  });

  it("keeps a file that is too large in the list but does not send it", () => {
    const { result } = renderHook(() => useQueuedFiles());

    act(() => {
      result.current.add([
        file("big.png", ATTACHMENT_MAX_BYTES + 1),
        file("ok.png"),
      ]);
    });

    expect(result.current.items[0]).toMatchObject({
      state: "failed",
      error: "Larger than 4 MB.",
    });
    expect(result.current.files.map((sent) => sent.name)).toEqual(["ok.png"]);
  });

  it("removes a file and frees its place", () => {
    const { result } = renderHook(() => useQueuedFiles());
    act(() => {
      result.current.add([file("a.png"), file("b.png"), file("c.png")]);
    });

    act(() => {
      result.current.remove(result.current.items[0]?.key ?? "");
    });

    expect(result.current.items.map((item) => item.name)).toEqual([
      "b.png",
      "c.png",
    ]);
    expect(result.current.isFull).toBe(false);
  });

  it("empties the list once the message is sent", () => {
    const { result } = renderHook(() => useQueuedFiles());
    act(() => {
      result.current.add([file("a.png")]);
    });

    act(() => result.current.reset());

    expect(result.current.items).toEqual([]);
  });
});
