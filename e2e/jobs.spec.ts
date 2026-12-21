import { expect, test } from "@playwright/test";
import { config } from "dotenv";

config({ quiet: true });

const route = "/api/jobs/scheduled";

test("the job route refuses a request without the secret", async ({
  request,
}) => {
  expect((await request.post(route)).status()).toBe(401);
});

test("the job route refuses a wrong secret, and GET", async ({ request }) => {
  const wrong = await request.post(route, {
    headers: { authorization: "Bearer not-the-secret" },
  });
  expect(wrong.status()).toBe(401);
  expect([401, 405]).toContain((await request.get(route)).status());
});

test("the job route runs with the right secret", async ({ request }) => {
  const secret = process.env.JOB_SECRET;
  expect(secret, "JOB_SECRET must be in .env for the e2e run").toBeTruthy();

  const response = await request.post(route, {
    headers: { authorization: `Bearer ${secret}` },
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.emails).toEqual(
    expect.objectContaining({
      claimed: expect.any(Number),
      sent: expect.any(Number),
      failed: expect.any(Number),
    })
  );
  expect(body.targets).toEqual({ notified: expect.any(Number) });
  expect(body.viewers).toEqual({ removed: expect.any(Number) });
  expect(body.uploads).toEqual({ removed: expect.any(Number) });
});
