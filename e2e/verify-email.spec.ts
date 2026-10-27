import { expect, test } from "../playwright-fixture";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stockify-lang", "en");
  });
});

test("verify-email shows the address used at sign-up, never a raw placeholder", async ({ page }) => {
  await page.goto("/verify-email?email=ada.admin%40example.com");

  const description = page.getByTestId("verify-description");
  await expect(description).toContainText("We've sent a verification link to ada.admin@example.com.");
  await expect(description.locator("strong")).toHaveText("ada.admin@example.com");
  await expect(description).not.toContainText("{{");
});

test("verify-email without an address shows a clean fallback sentence", async ({ page }) => {
  await page.goto("/verify-email");

  const description = page.getByTestId("verify-description");
  await expect(description).toHaveText("We've sent a verification link to the email address you signed up with.");
  await expect(description).not.toContainText(/\{\{|undefined|null/);
});

test("verify-email interpolates the address in other languages too", async ({ page }) => {
  // The language cookie is read first, by the server render and by the client.
  await page.context().addCookies([{ name: "stockify-lang", value: "fr", url: "http://127.0.0.1:8080" }]);
  await page.goto("/verify-email?email=ivan%40example.com");

  const description = page.getByTestId("verify-description");
  await expect(description).toContainText("Nous avons envoyé un lien de vérification à ivan@example.com.");
  await expect(description).not.toContainText("{{");
});
