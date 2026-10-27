import { chromium, type FullConfig } from "@playwright/test";

const APP_ROUTES = [
  "dashboard",
  "catalog",
  "movements",
  "suppliers",
  "purchase-orders",
  "requests",
  "locations",
  "analytics",
  "ai-insights",
  "settings",
  "help",
];

/**
 * Warms up the Vite dev server before the suite runs. Vite compiles each route
 * on its first request; without this, whichever tests hit a route first while
 * all workers start at once can exceed their timeouts. Best effort only: a
 * failure here never fails the suite, the tests themselves remain the checks.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://127.0.0.1:8080";
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL });
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /view demo/i }).first().click();
    await page.waitForURL(/\/app\/dashboard$/, { timeout: 60_000 });
    for (const route of APP_ROUTES) {
      await page.getByRole("link", { name: new RegExp(`^${route.replace("-", " ")}`, "i") }).first()
        .click({ timeout: 5_000 })
        .catch(() => undefined);
      await page.waitForLoadState("networkidle").catch(() => undefined);
    }
  } catch (error) {
    console.warn(`[global-setup] dev server warm-up incomplete: ${(error as Error).message}`);
  } finally {
    await browser.close();
  }
}
