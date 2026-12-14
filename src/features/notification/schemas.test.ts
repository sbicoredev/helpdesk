import { describe, expect, it } from "vitest";

import { notificationIdSchema } from "./schemas";

describe("notification schemas", () => {
  it("requires a UUID notification id", () => {
    expect(
      notificationIdSchema.safeParse({ id: crypto.randomUUID() }).success
    ).toBe(true);
    expect(notificationIdSchema.safeParse({ id: "abc" }).success).toBe(false);
  });
});
