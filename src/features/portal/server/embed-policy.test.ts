import { beforeEach, describe, expect, it, vi } from "vitest";

import { embedContentSecurityPolicy } from "./embed-policy";
import { findFrameOrigins } from "./repository";

vi.mock("server-only", () => ({}));
vi.mock("./repository", () => ({ findFrameOrigins: vi.fn() }));

const ancestors = async (pathname: string) =>
  (await embedContentSecurityPolicy(pathname))
    ?.split("; ")
    .find((part) => part.startsWith("frame-ancestors "));

beforeEach(() => {
  vi.mocked(findFrameOrigins).mockReset();
  vi.mocked(findFrameOrigins).mockResolvedValue(["https://example.com"]);
});

describe("embedContentSecurityPolicy", () => {
  it("names the sites of the company in the address", async () => {
    expect(await ancestors("/embed/acme")).toBe(
      "frame-ancestors https://example.com"
    );
    expect(findFrameOrigins).toHaveBeenCalledWith("acme");
  });

  it.each(["/EMBED/acme", "/Embed/acme", "/embed/Acme", "/embed/acme/more"])(
    "allows no site on %s",
    async (pathname) => {
      expect(await ancestors(pathname)).toBe("frame-ancestors 'none'");
      expect(findFrameOrigins).not.toHaveBeenCalled();
    }
  );

  it.each(["/", "/embed", "/embedded/acme", "/support/acme"])(
    "leaves %s to next.config.ts",
    async (pathname) => {
      expect(await embedContentSecurityPolicy(pathname)).toBeNull();
    }
  );
});
