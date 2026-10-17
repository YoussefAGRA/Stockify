import { expect, test } from "../playwright-fixture";

test("demo catalog supports navigation, filtering, and bulk selection", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stackwise-onboarding-complete-dashboard", "true");
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /view demo/i }).first().click();

  await expect(page).toHaveURL(/\/app\/dashboard$/);
  await page.getByRole("link", { name: "Catalog", exact: true }).first().click();
  await expect(page).toHaveURL(/\/app\/catalog$/);

  const rows = page.locator("table tbody tr");
  await expect(rows.first()).toBeVisible();

  const search = page.getByPlaceholder("Search name or SKU…");
  await search.fill("Mouse");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(/mouse/i);

  await search.clear();
  const selectAll = page.locator("table thead").getByRole("checkbox");
  await selectAll.click();
  await expect(page.getByText(/selected/i).first()).toBeVisible();
});
