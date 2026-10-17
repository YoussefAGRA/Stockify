import { expect, test } from "../playwright-fixture";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stockify-lang", "en");
    localStorage.setItem("stackwise-onboarding-complete-dashboard", "true");
  });
});

test("landing authentication calls to action use public routes", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  await page.locator('a[href="/login"]').first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('a[href="/"]').first()).toBeVisible();

  await page.goBack();
  await page.locator('a[href="/register"]').first().click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.locator('a[href="/"]').first()).toBeVisible();
});

test("demo navigation uses real routes and browser history", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /view demo/i }).first().click();
  await expect(page).toHaveURL(/\/app\/dashboard$/);

  for (const destination of ["Catalog", "Suppliers", "Analytics"]) {
    await page.getByRole("link", { name: destination, exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`/app/${destination.toLowerCase()}$`));
  }

  await page.goBack();
  await expect(page).toHaveURL(/\/app\/suppliers$/);
  await expect(page.getByRole("link", { name: "Suppliers", exact: true }).first()).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.goForward();
  await expect(page).toHaveURL(/\/app\/analytics$/);
});

test("protected deep links and unknown routes have deterministic destinations", async ({ page }) => {
  await page.goto("/app/catalog");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/this-page-does-not-exist");
  await expect(page.getByRole("heading", { name: /page not found/i })).toBeVisible();
  await page.getByRole("link", { name: /return home/i }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("mobile navigation closes after selecting a real destination", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: /open navigation menu/i }).click();
  const landingMenu = page.getByRole("dialog");
  await expect(landingMenu).toBeVisible();
  await landingMenu.getByRole("link", { name: "Features", exact: true }).click();
  await expect(page).toHaveURL(/\/#features$/);
  await expect(landingMenu).toBeHidden();

  await page.getByRole("button", { name: /open navigation menu/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: /view demo/i }).click();
  await expect(page).toHaveURL(/\/app\/dashboard$/);

  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  const appMenu = page.getByRole("dialog");
  await appMenu.getByRole("link", { name: "Catalog", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/catalog$/);
  await expect(appMenu).toBeHidden();
});
