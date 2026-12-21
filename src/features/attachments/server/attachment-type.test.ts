import { describe, expect, it } from "vitest";

import { detectAttachmentType } from "./attachment-type";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("detectAttachmentType", () => {
  it("recognizes the three image types and PDF by signature", () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(detectAttachmentType(png)).toEqual({
      extension: "png",
      mime: "image/png",
    });
    expect(
      detectAttachmentType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))
    ).toEqual({ extension: "jpg", mime: "image/jpeg" });
    expect(detectAttachmentType(bytes("RIFF0000WEBPVP8 "))).toEqual({
      extension: "webp",
      mime: "image/webp",
    });
    expect(detectAttachmentType(bytes("%PDF-1.7\n"))).toEqual({
      extension: "pdf",
      mime: "application/pdf",
    });
  });

  it("rejects HTML and SVG, whatever the file is called", () => {
    expect(detectAttachmentType(bytes("<!doctype html><script>"))).toBeNull();
    expect(detectAttachmentType(bytes("<svg onload=alert(1)>"))).toBeNull();
    expect(
      detectAttachmentType(bytes('<?xml version="1.0"?><svg>'))
    ).toBeNull();
  });

  it("rejects a PDF header that is not at the very start", () => {
    expect(detectAttachmentType(bytes("\n%PDF-1.7"))).toBeNull();
    expect(detectAttachmentType(bytes("<html>%PDF-1.7"))).toBeNull();
  });

  it("rejects other containers and empty or short files", () => {
    expect(detectAttachmentType(bytes("RIFF0000WAVEfmt "))).toBeNull();
    expect(detectAttachmentType(bytes("PK\u0003\u0004"))).toBeNull();
    expect(detectAttachmentType(new Uint8Array())).toBeNull();
    expect(detectAttachmentType(bytes("%PDF"))).toBeNull();
  });
});
