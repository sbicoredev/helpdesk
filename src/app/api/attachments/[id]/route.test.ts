// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const ATTACHMENT = "a8000000-0000-4000-8000-000000000001";
const env = vi.hoisted(() => ({ RATE_LIMIT_ENABLED: true }));
const getCurrentSession = vi.hoisted(() => vi.fn());
const getCurrentMembership = vi.hoisted(() => vi.fn());
const rateLimitResponse = vi.hoisted(() => vi.fn());
const openAttachment = vi.hoisted(() => vi.fn());
const openCustomerAttachment = vi.hoisted(() => vi.fn());
const limiter = vi.hoisted(() => ({ name: "api limiter" }));

vi.mock("~/env/server", () => ({ serverEnv: env }));
vi.mock("~/server/auth/get-current-session", () => ({ getCurrentSession }));
vi.mock("~/server/auth/get-current-membership", () => ({
  getCurrentMembership,
}));
vi.mock("~/server/get-ip", () => ({
  getIP: () => Promise.resolve("203.0.113.9"),
}));
vi.mock("~/server/rate-limit/policies", () => ({
  getApiRateLimit: () => limiter,
}));
vi.mock("~/server/rate-limit/respond", () => ({ rateLimitResponse }));
vi.mock("~/features/attachments/server/attachment-service", () => ({
  openAttachment,
}));

vi.mock("~/features/portal/server/file-service", () => ({
  openCustomerAttachment,
}));

const { GET } = await import("./route");

const claims = { sub: "user-id" };
const call = (id = ATTACHMENT) =>
  GET(new Request(`https://helpdesk.example.test/api/attachments/${id}`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.resetAllMocks();
  env.RATE_LIMIT_ENABLED = true;
  getCurrentSession.mockResolvedValue({ user: { id: "user-id" }, claims });
  getCurrentMembership.mockResolvedValue({ organizationId: "org" });
  rateLimitResponse.mockResolvedValue(null);
  openAttachment.mockResolvedValue({
    fileName: "invoice.pdf",
    mimeType: "application/pdf",
    file: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
  });
});

describe("GET /api/attachments/[id]", () => {
  it("answers 404 for an id that is not a uuid, without reading the session", async () => {
    expect((await call("not-a-uuid")).status).toBe(404);
    expect(getCurrentSession).not.toHaveBeenCalled();
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("answers 404 without a session, as for a missing file", async () => {
    getCurrentSession.mockResolvedValue(null);

    expect((await call()).status).toBe(404);
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("answers 404 to a signed-in user who belongs to no company", async () => {
    getCurrentMembership.mockResolvedValue(null);

    expect((await call()).status).toBe(404);
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("answers 404 when the company holds no such file", async () => {
    openAttachment.mockResolvedValue(null);

    expect((await call()).status).toBe(404);
  });

  it("limits by address, then by member, before asking the database", async () => {
    await call();

    expect(rateLimitResponse).toHaveBeenNthCalledWith(
      1,
      limiter,
      "ip:203.0.113.9"
    );
    expect(rateLimitResponse).toHaveBeenNthCalledWith(
      2,
      limiter,
      "user:user-id"
    );
  });

  it("passes the limiter's own refusal on and reads nothing", async () => {
    rateLimitResponse.mockResolvedValue(
      new Response("Too Many Requests", { status: 429 })
    );

    expect((await call()).status).toBe(429);
    expect(getCurrentSession).not.toHaveBeenCalled();
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("does not limit while rate limiting is off", async () => {
    env.RATE_LIMIT_ENABLED = false;

    expect((await call()).status).toBe(200);
    expect(rateLimitResponse).not.toHaveBeenCalled();
  });

  it("asks for the file in the caller's own company", async () => {
    await call();

    expect(openAttachment).toHaveBeenCalledWith(claims, "org", ATTACHMENT);
  });

  it("sends the file as a download that is never cached or sniffed", async () => {
    const response = await call();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-length")).toBe("8");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"invoice.pdf\"; filename*=UTF-8''invoice.pdf"
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("%PDF-1.7");
  });
});

describe("GET /api/attachments/[id]?token=", () => {
  const TOKEN = "A".repeat(43);
  const callWithToken = (token = TOKEN, id = ATTACHMENT) =>
    GET(
      new Request(
        `https://helpdesk.example.test/api/attachments/${id}?token=${token}`
      ),
      { params: Promise.resolve({ id }) }
    );

  beforeEach(() => {
    openCustomerAttachment.mockResolvedValue({
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
      file: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
    });
  });

  it("serves the file to the holder of the link without a session", async () => {
    const response = await callWithToken();

    expect(response.status).toBe(200);
    expect(openCustomerAttachment).toHaveBeenCalledExactlyOnceWith(
      TOKEN,
      ATTACHMENT
    );
    expect(response.headers.get("content-disposition")).toContain(
      "attachment;"
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("%PDF-1.7");
  });

  it("never reads the session, the membership or the staff path", async () => {
    await callWithToken();

    expect(getCurrentSession).not.toHaveBeenCalled();
    expect(getCurrentMembership).not.toHaveBeenCalled();
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("is not reached by a signed-in member just because they hold a token", async () => {
    openCustomerAttachment.mockResolvedValue(null);

    expect((await callWithToken()).status).toBe(404);
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("limits by address only, before asking the database", async () => {
    await callWithToken();

    expect(rateLimitResponse).toHaveBeenCalledExactlyOnceWith(
      limiter,
      "ip:203.0.113.9"
    );
  });

  it("passes the limiter's refusal on and reads nothing", async () => {
    rateLimitResponse.mockResolvedValue(
      new Response("Too Many Requests", { status: 429 })
    );

    expect((await callWithToken()).status).toBe(429);
    expect(openCustomerAttachment).not.toHaveBeenCalled();
  });

  it("answers 404 for any file the link does not reach", async () => {
    openCustomerAttachment.mockResolvedValue(null);

    expect((await callWithToken()).status).toBe(404);
  });

  it("answers 404 for an empty token", async () => {
    openCustomerAttachment.mockResolvedValue(null);

    expect((await callWithToken("")).status).toBe(404);
    expect(openAttachment).not.toHaveBeenCalled();
  });

  it("answers 404 for an id that is not a uuid, without asking", async () => {
    expect((await callWithToken(TOKEN, "not-a-uuid")).status).toBe(404);
    expect(openCustomerAttachment).not.toHaveBeenCalled();
  });
});
