import { describe, expect, it } from "vitest";

import { publicPageUrl, widgetScriptTag } from "./public-page-url";

describe("publicPageUrl", () => {
  it("puts the address under /support on the app's own origin", () => {
    expect(publicPageUrl("acme-support")).toBe(
      "http://localhost:3000/support/acme-support"
    );
  });
});

describe("widgetScriptTag", () => {
  it("loads the script from the app and names the workspace", () => {
    expect(widgetScriptTag("acme-support")).toBe(
      '<script src="http://localhost:3000/widget.js" data-workspace="acme-support" defer></script>'
    );
  });
});
