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

  describe("ticket confirmation", () => {
    const confirmation = {
      id: "0b6e7a52-1d4c-4c8e-8f6a-5d3f7e9a2b10",
      kind: "ticket_confirmation" as const,
      recipient: "pat@example.test",
      attempts: 1,
      organizationName: "Acme Support",
      ticketNumber: 42,
      linkToken: "Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3",
    };

    it("names the company and the ticket number", () => {
      const rendered = renderEmail(confirmation);
      expect(rendered.to).toBe("pat@example.test");
      expect(rendered.subject).toBe("Acme Support received your request (#42)");
      expect(rendered.text).toContain("Your ticket number is #42");
    });

    it("links to the private ticket page with the token and nothing else", () => {
      const { text } = renderEmail(confirmation);
      expect(text).toContain(
        `http://localhost:3000/ticket/${confirmation.linkToken}`
      );
      expect(text.match(/https?:\/\/\S+/gu)).toHaveLength(1);
    });

    it("is plain text with no markup", () => {
      expect(renderEmail(confirmation).text).not.toMatch(MARKUP);
    });
  });
});
