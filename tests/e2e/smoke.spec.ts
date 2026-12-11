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
  await page.getByRole("link", { name: "PT" }).click();
  await expect(page.getByText("11:00am")).toBeVisible();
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
