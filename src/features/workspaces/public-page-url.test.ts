import { describe, expect, it } from "vitest";

import { publicPageUrl } from "./public-page-url";

describe("publicPageUrl", () => {
  it("puts the address under /support on the app's own origin", () => {
    expect(publicPageUrl("acme-support")).toBe(
      "http://localhost:3000/support/acme-support"
    );
  });
});
