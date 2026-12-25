import { describe, expect, it } from "vitest";

import { renderEmail } from "./templates";

const TOKEN_LIKE = /token|code=/iu;
const MARKUP = /<[a-z]/iu;
const REMOTE = /<img|<link|<script|url\(|@import/iu;
const HREF = /href="([^"]*)"/gu;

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

    it("tells the customer the link also lets them reply", () => {
      expect(renderEmail(confirmation).text).toContain(
        "follow it and reply here"
      );
    });

    it("is plain text with no markup", () => {
      expect(renderEmail(confirmation).text).not.toMatch(MARKUP);
    });
  });

  describe("ticket reply", () => {
    const reply = {
      id: "5e2f8b61-6a0d-4f0e-9a52-1c7d3b8e4f20",
      kind: "ticket_reply" as const,
      recipient: "pat@example.test",
      attempts: 1,
      organizationName: "Acme Support",
      ticketNumber: 42,
      linkToken: "Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3",
    };

    it("names the company and the ticket number", () => {
      const rendered = renderEmail(reply);
      expect(rendered.to).toBe("pat@example.test");
      expect(rendered.subject).toBe(
        "Acme Support replied to your request (#42)"
      );
    });

    it("says there is a reply without quoting it or naming its author", () => {
      // Fields a caller might still pass must not reach the mail.
      const { subject, text } = renderEmail({
        ...reply,
        ...{ authorName: "Bob", body: "Reset it: https://evil.example" },
      });
      expect(text).toContain("Acme Support replied to your request (#42).");
      expect(`${subject}\n${text}`).not.toContain("Bob");
      expect(`${subject}\n${text}`).not.toContain("evil.example");
    });

    it("links to the private ticket page with the token and nothing else", () => {
      const { text } = renderEmail(reply);
      expect(text).toContain(`http://localhost:3000/ticket/${reply.linkToken}`);
      expect(text.match(/https?:\/\/\S+/gu)).toHaveLength(1);
    });

    it("tells the customer the link also lets them answer", () => {
      expect(renderEmail(reply).text).toContain(
        "read the reply and answer here"
      );
    });

    it("is plain text with no markup added", () => {
      expect(renderEmail(reply).text).not.toMatch(MARKUP);
    });
  });

  describe("link renewal", () => {
    const renewal = {
      id: "7c1d9e34-2b5a-4d7e-8c13-0f6a9b2d4e51",
      kind: "link_renewal" as const,
      recipient: "pat@example.test",
      attempts: 1,
      organizationName: "Acme Support",
      ticketNumber: 42,
      linkToken: "Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3",
    };

    it("names the company and the ticket number", () => {
      const rendered = renderEmail(renewal);
      expect(rendered.to).toBe("pat@example.test");
      expect(rendered.subject).toBe(
        "Your new link to request #42 at Acme Support"
      );
    });

    it("links to the private ticket page with the token and nothing else", () => {
      const { text } = renderEmail(renewal);
      expect(text).toContain(
        `http://localhost:3000/ticket/${renewal.linkToken}`
      );
      expect(text.match(/https?:\/\/\S+/gu)).toHaveLength(1);
    });

    it("says what to do if the customer did not ask", () => {
      expect(renderEmail(renewal).text).toContain("If you did not ask for it");
    });

    it("is plain text with no markup", () => {
      expect(renderEmail(renewal).text).not.toMatch(MARKUP);
    });
  });
});

describe("renderEmail HTML", () => {
  const reply = {
    id: "5e2f8b61-6a0d-4f0e-9a52-1c7d3b8e4f20",
    kind: "ticket_reply" as const,
    recipient: "pat@example.test",
    attempts: 1,
    organizationName: "Acme <b>&</b> Co",
    ticketNumber: 42,
    linkToken: "Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3",
  };

  it("escapes the company name", () => {
    const { html } = renderEmail(reply);
    expect(html).toContain("Acme &lt;b&gt;&amp;&lt;/b&gt; Co");
    expect(html).not.toContain("<b>");
  });

  it("links only to the ticket page and loads nothing remote", () => {
    const { html } = renderEmail(reply);
    const targets = [...html.matchAll(HREF)].map((m) => m[1]);
    const url = `http://localhost:3000/ticket/${reply.linkToken}`;
    expect(targets).toEqual([url, url]);
    expect(html).not.toMatch(REMOTE);
  });
});
