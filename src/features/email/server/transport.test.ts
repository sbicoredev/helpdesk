import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  NODE_ENV: "development",
  BREVO_API_KEY: undefined as string | undefined,
  EMAIL_FROM_ADDRESS: "help@acme.test",
  MAILPIT_URL: undefined as string | undefined,
}));
vi.mock("~/env/server", () => ({ serverEnv: env }));

const { buildRequest, EmailSendError, sendEmail } = await import("./transport");

const email = { to: "ann@example.test", subject: "Hello", text: "Body" };

describe("buildRequest", () => {
  it("builds a Brevo transactional request with a text body", () => {
    const { url, init } = buildRequest(
      { transport: "brevo", apiKey: "secret", from: "help@acme.test" },
      "Helpdesk",
      email
    );
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      "api-key": "secret",
      "content-type": "application/json",
    });
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: "Helpdesk", email: "help@acme.test" },
      to: [{ email: "ann@example.test" }],
      subject: "Hello",
      textContent: "Body",
    });
  });

  it("sends no HTML body, which Brevo would not accept next to text", () => {
    const { init } = buildRequest(
      { transport: "brevo", apiKey: "k", from: "a@b.test" },
      "Helpdesk",
      email
    );
    expect(JSON.parse(init.body as string)).not.toHaveProperty("htmlContent");
  });

  it("builds a Mailpit send request, with or without a trailing slash", () => {
    for (const url of ["http://127.0.0.1:54324", "http://127.0.0.1:54324/"]) {
      const request = buildRequest(
        { transport: "mailpit", url, from: "help@acme.test" },
        "Helpdesk",
        email
      );
      expect(request.url).toBe("http://127.0.0.1:54324/api/v1/send");
      expect(JSON.parse(request.init.body as string)).toEqual({
        From: { Email: "help@acme.test", Name: "Helpdesk" },
        To: [{ Email: "ann@example.test" }],
        Subject: "Hello",
        Text: "Body",
      });
    }
  });

  it("never puts the API key in the body", () => {
    const { init } = buildRequest(
      { transport: "brevo", apiKey: "secret", from: "a@b.test" },
      "Helpdesk",
      email
    );
    expect(init.body as string).not.toContain("secret");
  });
});

describe("sendEmail", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    env.BREVO_API_KEY = undefined;
  });

  it("posts to Brevo and resolves on success", async () => {
    env.BREVO_API_KEY = "secret";
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response('{"messageId":"<1@x>"}', { status: 201 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendEmail(email)).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports Brevo's status and code, never its message", async () => {
    env.BREVO_API_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: "invalid_parameter",
            message: "ann@example.test is not valid",
          }),
          { status: 400 }
        )
      )
    );

    const error = await sendEmail(email).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailSendError);
    expect((error as Error).message).toBe("Brevo HTTP 400 invalid_parameter");
    expect((error as Error).message).not.toContain("ann@");
  });

  it("copes with an error body that is not JSON", async () => {
    env.BREVO_API_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<html>", { status: 502 }))
    );
    await expect(sendEmail(email)).rejects.toThrow("Brevo HTTP 502");
  });

  it("reports a rejection by the local mail catcher", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response('{"Error":"invalid To address"}', { status: 400 })
        )
    );
    await expect(sendEmail(email)).rejects.toThrow("Mailpit HTTP 400");
  });

  it("lets a network failure through for the caller to record", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("fetch failed"))
    );
    await expect(sendEmail(email)).rejects.toThrow(TypeError);
  });
});
