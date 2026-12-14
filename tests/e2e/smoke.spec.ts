import { expect, test } from "@playwright/test";

test("home redirects to Survivor and tabs navigate", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/survivor$/);
  await page.getByRole("link", { name: "Fixtures" }).click();
  await expect(page.getByRole("heading", { name: "Matchweek 15" })).toBeVisible();
});

test("fixtures PT/UK toggle", async ({ page }) => {
  await page.goto("/fixtures?tz=UK");
  await expect(page.getByText("7:00pm")).toBeVisible(); // Palace v Man United
  // Flips in the browser, without asking the server again.
  let serverCalls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/fixtures")) serverCalls++;
  });
  await page.getByRole("button", { name: "PT" }).click();
  await expect(page.getByText("11:00am")).toBeVisible();
  await expect(page).toHaveURL(/tz=PT/);
  expect(serverCalls).toBe(0);
});

test("admin is closed to non-admins", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByText("Admins only")).toBeVisible();
});

test("can be added to the home screen", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i: { src: string }) => i.src)).toContain("/icons/maskable-512.png");
  expect((await request.get("/icons/icon-192.png")).ok()).toBe(true);
  expect((await request.get("/apple-icon.png")).ok()).toBe(true);
});

test("settings shows a switch for each notification type", async ({ page }) => {
  await page.goto("/survivor");
  await page.getByRole("link", { name: /^Settings/ }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(5);
  await expect(page.getByRole("switch", { name: "Pick reminders" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("switch", { name: "Goals in your games" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
});

test("serves the push service worker fresh", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.ok()).toBe(true);
  expect(res.headers()["cache-control"]).toContain("no-cache");
  expect(await res.text()).toContain("showNotification");
});
