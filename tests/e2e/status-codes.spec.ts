import { expect, test } from "@playwright/test";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";

test.beforeAll(resetTestDatabase);

// HTTP status is fixed when streaming starts, so the tender lookup must run before any loading boundary.

test("an unknown tender answers 404, a real tender 200", async ({ request }) => {
  const unknown = await request.get("/tenders/00000000-0000-4000-8000-000000000000");
  expect(unknown.status()).toBe(404);
  expect(await unknown.text()).toContain("Tender not found");

  expect((await request.get("/tenders/not-a-uuid")).status()).toBe(404);
  expect((await request.get("/tenders/00000000-0000-4000-8000-000000000000/costs")).status()).toBe(404);

  const real = await request.get(`/tenders/${MAIN_TENDER_ID}`);
  expect(real.status()).toBe(200);
});

test("Active tenders redirects straight to the first active tender (D48)", async ({ request }) => {
  const response = await request.get("/tenders", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe(`/tenders/${MAIN_TENDER_ID}`);
});

test("pages that query the database stream a loading state first", async ({ request }) => {
  // The loading text is in the first HTML the server sends, before the data arrives.
  for (const path of ["/agencies", "/benchmarks", "/audit", `/tenders/${MAIN_TENDER_ID}/costs`]) {
    const html = await (await request.get(path)).text();
    expect(html, path).toContain("waking it can take a few seconds");
  }
});
