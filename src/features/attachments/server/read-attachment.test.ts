import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { ATTACHMENT_MAX_BYTES } from "../types";
import { readAttachment } from "./read-attachment";

const PDF = "%PDF-1.7\n";

describe("readAttachment", () => {
  it("takes the type from the bytes, whatever the client said", async () => {
    const file = new File([PDF], "scan.png", { type: "image/png" });

    expect(await readAttachment(file)).toMatchObject({
      mimeType: "application/pdf",
      fileName: "scan.png",
    });
  });

  it("returns the bytes unchanged", async () => {
    const { data } = await readAttachment(new File([PDF], "a.pdf"));

    expect(new TextDecoder().decode(data)).toBe(PDF);
  });

  it("refuses HTML renamed to look like an image", async () => {
    const file = new File(
      ["<!doctype html><script>alert(1)</script>"],
      "a.png",
      {
        type: "image/png",
      }
    );

    await expect(readAttachment(file)).rejects.toThrow(ActionError);
    await expect(readAttachment(file)).rejects.toThrow(
      "PNG, JPEG, WebP or PDF"
    );
  });

  it("refuses an empty file", async () => {
    await expect(readAttachment(new File([], "a.pdf"))).rejects.toThrow(
      "empty"
    );
  });

  it("accepts a file of exactly 4 MiB and refuses one byte more", async () => {
    const header = new TextEncoder().encode(PDF);
    const exact = new Uint8Array(ATTACHMENT_MAX_BYTES);
    exact.set(header);
    const over = new Uint8Array(ATTACHMENT_MAX_BYTES + 1);
    over.set(header);

    await expect(
      readAttachment(new File([exact], "big.pdf"))
    ).resolves.toBeDefined();
    await expect(readAttachment(new File([over], "big.pdf"))).rejects.toThrow(
      "4 MB or less"
    );
  });

  it("gives a file with no name one of its own", async () => {
    expect((await readAttachment(new File([PDF], ""))).fileName).toBe(
      "attachment.pdf"
    );
  });
});
