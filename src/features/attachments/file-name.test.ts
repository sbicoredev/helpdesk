import { describe, expect, it } from "vitest";

import { cleanFileName } from "./file-name";

describe("cleanFileName", () => {
  it("keeps an ordinary name, spaces and accents included", () => {
    expect(cleanFileName("Rechnung März 2026.pdf", "pdf")).toBe(
      "Rechnung März 2026.pdf"
    );
  });

  it("drops the folder a browser or script may have sent with it", () => {
    expect(cleanFileName("C:\\Users\\pat\\scan.png", "png")).toBe("scan.png");
    expect(cleanFileName("../../etc/passwd.png", "png")).toBe("passwd.png");
  });

  it("removes control, format and separator characters", () => {
    expect(cleanFileName("a\r\nb\u0000.png", "png")).toBe("ab.png");
    expect(cleanFileName("invoice\u202Efdp.exe", "pdf")).toBe("invoicefdp.exe");
    expect(cleanFileName("a\u2028b.png", "png")).toBe("ab.png");
  });

  it("trims surrounding space", () => {
    expect(cleanFileName("  shot.png \t", "png")).toBe("shot.png");
  });

  it("names a file that has no usable name after its type", () => {
    expect(cleanFileName("", "pdf")).toBe("attachment.pdf");
    expect(cleanFileName("\u0000\u0001", "png")).toBe("attachment.png");
    expect(cleanFileName("folder/", "jpg")).toBe("attachment.jpg");
  });

  it("cuts a long name to 255 characters and keeps its extension", () => {
    const name = cleanFileName(`${"n".repeat(300)}.pdf`, "pdf");
    expect(Array.from(name)).toHaveLength(255);
    expect(name.endsWith("n.pdf")).toBe(true);
  });

  it("counts characters as the database does, not UTF-16 units", () => {
    const name = cleanFileName(`${"😀".repeat(300)}.png`, "png");
    expect(Array.from(name)).toHaveLength(255);
    expect(name.endsWith("😀.png")).toBe(true);
  });

  it("cuts a long name that has no extension", () => {
    expect(Array.from(cleanFileName("x".repeat(400), "png"))).toHaveLength(255);
  });
});
