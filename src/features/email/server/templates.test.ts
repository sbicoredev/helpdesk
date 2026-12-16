import { describe, expect, it } from "vitest";

import { renderEmail } from "./templates";

const TOKEN_LIKE = /token|code=/iu;
const MARKUP = /<[a-z]/iu;

const invitation = {
  id: "7c1c9d52-2f6e-4b7a-9a3e-0f6f3d2b9c11",
  kind: "invitation" as const,
  recipient: "ann@example.test",
  attempts: 1,
  organizationName: "Acme Support",
};

describe("renderEmail", () => {
  it("addresses an invitation to the recipient, naming the company", () => {
    const rendered = renderEmail(invitation);
    expect(rendered.to).toBe("ann@example.test");
    expect(rendered.subject).toBe(
      "You are invited to join Acme Support on Helpdesk"
    );
    expect(rendered.text).toContain("invited to join Acme Support");
  });

  it("points at the app's onboarding page and carries no token", () => {
    const { text } = renderEmail(invitation);
    expect(text).toContain("http://localhost:3000/onboarding");
    expect(text).not.toMatch(TOKEN_LIKE);
  });

  it("is plain text with no markup", () => {
    expect(renderEmail(invitation).text).not.toMatch(MARKUP);
  });
});
