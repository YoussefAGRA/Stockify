import { expect, test, type Page } from "../playwright-fixture";
import {
  DEFAULT_USER_ROLE,
  getPermissionsForRole,
  isValidUserRole,
  normalizeUserRole,
  resolveUserRole,
  type UserRoleType,
} from "../src/lib/roles";
import { canAccessRoute } from "../src/lib/route-guard";

interface MockAuthOptions {
  userId?: string;
  email?: string;
  fullName?: string;
  role?: UserRoleType;
  roleStatus?: number;
  roleDelayMs?: number;
  rawRolePayload?: unknown;
}

function createMockJwt(userId: string, email: string): string {
  const toBase64Url = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url({ alg: "HS256", typ: "JWT" });
  const payload = toBase64Url({
    sub: userId,
    email,
    aud: "authenticated",
    role: "authenticated",
    iat: now,
    exp: now + 3600,
  });

  return `${header}.${payload}.mock_signature`;
}

async function setupMockSupabaseAuth(page: Page, options: MockAuthOptions = {}) {
  const userId = options.userId ?? "11111111-1111-4111-8111-111111111111";
  const email = options.email ?? "alice@stockify.test";
  const fullName = options.fullName ?? "Alice Martin";
  const role = options.role ?? "admin";
  const roleStatus = options.roleStatus ?? 200;
  const roleDelayMs = options.roleDelayMs ?? 0;

  const accessToken = createMockJwt(userId, email);
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;

  const mockUser = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    email,
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
    user_metadata: {
      full_name: fullName,
    },
    app_metadata: {
      provider: "email",
      providers: ["email"],
    },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  const mockSession = {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: "mock-refresh-token",
    user: mockUser,
  };

  // Intercept Supabase Auth endpoints
  await page.route("**/auth/v1/token*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mockSession),
    });
  });

  await page.route("**/auth/v1/user*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(mockUser),
    });
  });

  await page.route("**/auth/v1/logout*", async (route) => {
    await route.fulfill({
      status: 204,
      body: "",
    });
  });

  const defaultOrgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const defaultOrg = {
    id: defaultOrgId,
    name: "Stockify Test Org",
    slug: "stockify-test-org",
    created_by: userId,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  // Intercept PostgREST endpoints (default empty arrays for inventory tables)
  await page.route("**/rest/v1/**", async (route) => {
    const url = route.request().url();

    if (url.includes("/rest/v1/organization_members")) {
      if (roleDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, roleDelayMs));
      }

      if (roleStatus >= 400) {
        await route.fulfill({
          status: roleStatus,
          contentType: "application/json",
          body: JSON.stringify({
            message: "Database error reading organization_members",
            code: "42501",
          }),
        });
        return;
      }

      const memberPayload = [
        {
          id: "member-target-user",
          organization_id: defaultOrgId,
          user_id: userId,
          role,
          status: "active",
          invited_by: null,
          joined_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
          organizations: defaultOrg,
        },
      ];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(memberPayload),
      });
      return;
    }

    if (url.includes("/rest/v1/profiles")) {
      const accept = route.request().headers()["accept"] ?? "";
      const profileRow = {
        id: userId,
        full_name: fullName,
        avatar_url: null,
        active_organization_id: defaultOrgId,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          accept.includes("application/vnd.pgrst.object+json") ? profileRow : [profileRow],
        ),
      });
      return;
    }

    if (url.includes("/rest/v1/user_roles")) {
      if (roleDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, roleDelayMs));
      }

      if (roleStatus >= 400) {
        await route.fulfill({
          status: roleStatus,
          contentType: "application/json",
          body: JSON.stringify({
            message: "Database error reading user_roles",
            code: "42501",
          }),
        });
        return;
      }

      const payload =
        options.rawRolePayload ?? [
          {
            id: "role-other-user",
            user_id: "99999999-9999-4999-8999-999999999999",
            role: "requestor",
          },
          {
            id: "role-target-user",
            user_id: userId, // Authentic snake_case column returned by PostgreSQL/PostgREST
            role,
          },
        ];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

async function signInViaUi(page: Page, email = "alice@stockify.test") {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("Password123!");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/app\/dashboard$/);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stockify-lang", "en");
    localStorage.setItem("stackwise-onboarding-complete-dashboard", "true");
  });
});

test("unit contract: user_id/userId resolution, role normalization, and route guard matrix", async () => {
  const targetUserId = "11111111-1111-4111-8111-111111111111";

  // 1. Snake_case `user_id` from Supabase DB rows resolves accurately
  expect(
    resolveUserRole(
      [
        { user_id: "other-user", role: "requestor" },
        { user_id: targetUserId, role: "admin" },
      ],
      targetUserId,
    ),
  ).toBe("admin");

  // 2. CamelCase `userId` from domain objects resolves accurately
  expect(
    resolveUserRole(
      [
        { userId: "other-user", role: "admin" },
        { userId: targetUserId, role: "manager" },
      ],
      targetUserId,
    ),
  ).toBe("manager");

  // 3. Empty, missing, or corrupted role payloads safely fall back to least privilege ("requestor")
  expect(resolveUserRole([], targetUserId)).toBe(DEFAULT_USER_ROLE);
  expect(resolveUserRole(null, targetUserId)).toBe(DEFAULT_USER_ROLE);
  expect(resolveUserRole([{ user_id: targetUserId, role: "superadmin_invalid" }], targetUserId)).toBe(
    "requestor",
  );
  expect(resolveUserRole([{ user_id: "someone-else", role: "admin" }], targetUserId)).toBe(
    "requestor",
  );

  // 4. Role validation and permissions fail-closed behavior
  expect(isValidUserRole("admin")).toBe(true);
  expect(isValidUserRole("manager")).toBe(true);
  expect(isValidUserRole("requestor")).toBe(true);
  expect(isValidUserRole("owner")).toBe(false);
  expect(normalizeUserRole("invalid")).toBe("requestor");
  expect(getPermissionsForRole("invalid" as UserRoleType).canManageUsers).toBe(false);

  // 5. Route guard matrix including `/app` index and trailing slashes
  expect(canAccessRoute("/app", "requestor")).toBe(true);
  expect(canAccessRoute("/app/", "requestor")).toBe(true);
  expect(canAccessRoute("/app/dashboard/", "requestor")).toBe(true);
  expect(canAccessRoute("/app/settings", "admin")).toBe(true);
  expect(canAccessRoute("/app/settings", "manager")).toBe(false);
  expect(canAccessRoute("/app/settings", "requestor")).toBe(false);
  expect(canAccessRoute("/app/analytics", "manager")).toBe(true);
  expect(canAccessRoute("/app/analytics", "requestor")).toBe(false);
  expect(canAccessRoute("/app/movements", "manager")).toBe(true);
  expect(canAccessRoute("/app/movements", "requestor")).toBe(false);
});

test("unauthenticated session cannot access private routes", async ({ page }) => {
  await page.goto("/app/settings");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/app/dashboard");
  await expect(page).toHaveURL(/\/$/);
});

test("authenticated admin session resolves snake_case user_id role, accesses protected routes, survives reload, and signs out cleanly", async ({
  page,
}) => {
  await setupMockSupabaseAuth(page, {
    role: "admin",
    fullName: "Alice Admin",
  });

  // 1. Valid session + snake_case `user_id` role resolution -> private route accessible
  await signInViaUi(page, "alice@stockify.test");
  await expect(page.getByText("Alice Admin").first()).toBeVisible();

  // 2. Required role present ("admin") -> /app/settings accessible
  await page.getByRole("link", { name: "Settings", exact: true }).first().click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();

  // 3. Page reload on protected admin route -> no premature redirect while session/role loads
  await page.reload();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();

  // 4. Sign out -> clears session and blocks private routes
  await page.getByRole("button", { name: /user menu/i }).click();
  await page.getByRole("menuitem", { name: /log out/i }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/app/dashboard");
  await expect(page).toHaveURL(/\/$/);
});

test("delayed role loading does not cause premature access-denied redirect for authorized admin", async ({
  page,
}) => {
  await setupMockSupabaseAuth(page, {
    role: "admin",
    roleDelayMs: 600,
  });

  await signInViaUi(page);

  // Navigate directly to /app/settings with a 600ms delay on `user_roles` query
  await page.goto("/app/settings");
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

test("authenticated user without required role is denied access to restricted routes", async ({
  page,
}) => {
  await setupMockSupabaseAuth(page, {
    role: "requestor",
    fullName: "Bob Requestor",
  });

  await signInViaUi(page, "bob@stockify.test");

  // Direct navigation to admin-only route (/app/settings) is blocked and redirected to /app/dashboard
  await page.goto("/app/settings");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toHaveCount(0);

  // Direct navigation to manager/admin route (/app/analytics) is blocked and redirected to /app/dashboard
  await page.goto("/app/analytics");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});

test("error when reading user_roles fails closed to requestor and grants no privileged access", async ({
  page,
}) => {
  await setupMockSupabaseAuth(page, {
    roleStatus: 500,
    fullName: "Charlie Error",
  });

  await signInViaUi(page, "charlie@stockify.test");

  // Settings link is not visible in sidebar because fallback role is "requestor"
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);

  // Attempting to navigate directly to /app/settings or /app/analytics is denied
  await page.goto("/app/settings");
  await expect(page).toHaveURL(/\/app\/dashboard$/);

  await page.goto("/app/analytics");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});
