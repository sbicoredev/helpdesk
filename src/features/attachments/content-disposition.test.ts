import { describe, expect, it } from "vitest";

import { attachmentDisposition } from "./content-disposition";

describe("attachmentDisposition", () => {
  it("always saves the file", () => {
    expect(attachmentDisposition("invoice.pdf")).toBe(
      "attachment; filename=\"invoice.pdf\"; filename*=UTF-8''invoice.pdf"
    );
  });

  it("keeps the real name for browsers that read filename*", () => {
    expect(attachmentDisposition("Übersicht 2026.pdf")).toBe(
      "attachment; filename=\"_bersicht 2026.pdf\"; filename*=UTF-8''%C3%9Cbersicht%202026.pdf"
    );
  });

  it("cannot be made to end the quoted name or add a parameter", () => {
    const header = attachmentDisposition('a".png"; filename="evil.html');
    expect(header).toBe(
      "attachment; filename=\"a_.png_; filename=_evil.html\"; filename*=UTF-8''a%22.png%22%3B%20filename%3D%22evil.html"
    );
  });

  it("escapes the characters header syntax reserves", () => {
    expect(attachmentDisposition("it's (1)*.png")).toContain(
      "UTF-8''it%27s%20%281%29%2A.png"
    );
    expect(attachmentDisposition("100%.png")).toContain('filename="100_.png"');
  });
});
