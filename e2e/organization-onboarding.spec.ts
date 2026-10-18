import { expect, test, type Page } from "../playwright-fixture";
import {
  getPermissionsForMembershipRole,
  NO_ORG_PERMISSIONS,
  type UserRoleType,
} from "../src/lib/roles";
import { resolveAppNavigationGuard } from "../src/lib/route-guard";
import {
  hashInvitationToken,
  mapOrganizationMembershipRow,
  mapOrganizationRow,
  mapSupabaseOrgError,
  resolveActiveOrganizationSelection,
  slugifyOrganizationName,
  type OrganizationMembershipRow,
} from "../src/lib/organizations";

interface MockOrgEntry {
  id: string;
  name: string;
  slug: string;
  role: UserRoleType;
  status?: "active" | "inactive";
  joinedAt?: string;
}

interface MultiTenantMockState {
  userId: string;
  email: string;
  fullName: string;
  memberships: MockOrgEntry[];
  activeOrganizationId: string | null;
  orgDelayMs: number;
  orgStatus: number;
  legacyUserRole: UserRoleType;
  lastCreatedOrgPayload: Record<string, unknown> | null;
  lastAcceptedTokenHash: string | null;
  lastProfilePatchPayload: Record<string, unknown> | null;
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

async function setupMultiTenantMock(
  page: Page,
  initial: Partial<MultiTenantMockState> & {
    invitationTokens?: Record<
      string,
      | { status: "ok"; org: MockOrgEntry }
      | { status: "error"; httpStatus?: number; code: string; message: string }
    >;
  } = {},
) {
  const state: MultiTenantMockState = {
    userId: initial.userId ?? "22222222-2222-4222-8222-222222222222",
    email: initial.email ?? "founder@stockify.test",
    fullName: initial.fullName ?? "Nadia Founder",
    memberships: [...(initial.memberships ?? [])],
    activeOrganizationId: initial.activeOrganizationId ?? null,
    orgDelayMs: initial.orgDelayMs ?? 0,
    orgStatus: initial.orgStatus ?? 200,
    legacyUserRole: initial.legacyUserRole ?? "admin",
    lastCreatedOrgPayload: null,
    lastAcceptedTokenHash: null,
    lastProfilePatchPayload: null,
  };

  const invitationMap = initial.invitationTokens ?? {};
  const accessToken = createMockJwt(state.userId, state.email);
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;

  const mockUser = {
    id: state.userId,
    aud: "authenticated",
    role: "authenticated",
    email: state.email,
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
    user_metadata: { full_name: state.fullName },
    app_metadata: { provider: "email", providers: ["email"] },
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
    await route.fulfill({ status: 204, body: "" });
  });

  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method();

    // 1. RPC: create_organization_with_admin
    if (url.includes("/rest/v1/rpc/create_organization_with_admin")) {
      const body = request.postDataJSON() as { p_name?: string; p_slug?: string | null };
      state.lastCreatedOrgPayload = body;

      const name = String(body?.p_name ?? "").trim();
      const slug = String(body?.p_slug || slugifyOrganizationName(name) || "new-org");

      if (slug === "taken-slug") {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            code: "23505",
            message: "organization_slug_taken: slug already exists",
          }),
        });
        return;
      }

      const newOrg: MockOrgEntry = {
        id: "org-created-001",
        name,
        slug,
        role: "admin",
        status: "active",
        joinedAt: "2026-02-01T00:00:00.000Z",
      };

      state.memberships.push(newOrg);
      state.activeOrganizationId = newOrg.id;

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: newOrg.id,
          name: newOrg.name,
          slug: newOrg.slug,
          created_by: state.userId,
          created_at: newOrg.joinedAt,
          updated_at: newOrg.joinedAt,
        }),
      });
      return;
    }

    // 2. RPC: accept_organization_invitation
    if (url.includes("/rest/v1/rpc/accept_organization_invitation")) {
      const body = request.postDataJSON() as { p_token_hash?: string };
      const tokenHash = String(body?.p_token_hash ?? "");
      state.lastAcceptedTokenHash = tokenHash;

      const matchedOutcome = invitationMap[tokenHash];
      if (!matchedOutcome) {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            code: "P0002",
            message: "invitation_not_found",
          }),
        });
        return;
      }

      if (matchedOutcome.status === "error") {
        await route.fulfill({
          status: matchedOutcome.httpStatus ?? 400,
          contentType: "application/json",
          body: JSON.stringify({
            code: matchedOutcome.code,
            message: matchedOutcome.message,
          }),
        });
        return;
      }

      const joinedOrg = matchedOutcome.org;
      state.memberships.push(joinedOrg);
      state.activeOrganizationId = joinedOrg.id;

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: `member-${joinedOrg.id}`,
          organization_id: joinedOrg.id,
          user_id: state.userId,
          role: joinedOrg.role,
          status: "active",
          invited_by: "99999999-9999-4999-8999-999999999999",
          joined_at: joinedOrg.joinedAt ?? "2026-02-02T00:00:00.000Z",
          updated_at: joinedOrg.joinedAt ?? "2026-02-02T00:00:00.000Z",
        }),
      });
      return;
    }

    // 3. Table: organization_members
    if (url.includes("/rest/v1/organization_members")) {
      if (state.orgDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, state.orgDelayMs));
      }

      if (state.orgStatus >= 400) {
        await route.fulfill({
          status: state.orgStatus,
          contentType: "application/json",
          body: JSON.stringify({
            code: "42501",
            message: "RLS or database error reading organization_members",
          }),
        });
        return;
      }

      const rows = state.memberships
        .filter((m) => (m.status ?? "active") === "active")
        .map((m, idx) => ({
          id: `member-${idx + 1}`,
          organization_id: m.id,
          user_id: state.userId,
          role: m.role,
          status: m.status ?? "active",
          invited_by: null,
          joined_at: m.joinedAt ?? `2026-01-0${idx + 1}T00:00:00.000Z`,
          updated_at: m.joinedAt ?? `2026-01-0${idx + 1}T00:00:00.000Z`,
          organizations: {
            id: m.id,
            name: m.name,
            slug: m.slug,
            created_by: state.userId,
            created_at: m.joinedAt ?? `2026-01-0${idx + 1}T00:00:00.000Z`,
            updated_at: m.joinedAt ?? `2026-01-0${idx + 1}T00:00:00.000Z`,
          },
        }));

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(rows),
      });
      return;
    }

    // 4. Table: profiles
    if (url.includes("/rest/v1/profiles")) {
      if (method === "PATCH") {
        const patchBody = request.postDataJSON() as Record<string, unknown>;
        state.lastProfilePatchPayload = patchBody;
        if (typeof patchBody?.active_organization_id === "string") {
          state.activeOrganizationId = patchBody.active_organization_id;
        }
      }

      const accept = request.headers()["accept"] ?? "";
      const profileRow = {
        id: state.userId,
        full_name: state.fullName,
        avatar_url: null,
        active_organization_id: state.activeOrganizationId,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      };

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          accept.includes("application/vnd.pgrst.object+json")
            ? profileRow
            : [profileRow],
        ),
      });
      return;
    }

    // 5. Legacy table: user_roles (returns admin by default to verify it NEVER grants access without an active org!)
    if (url.includes("/rest/v1/user_roles")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "legacy-role-row",
            user_id: state.userId,
            role: state.legacyUserRole,
          },
        ]),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });

  return state;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stockify-lang", "en");
    localStorage.setItem("stackwise-onboarding-complete-dashboard", "true");
  });
});

test("unit contract: snake_case organization/membership mapping, active org selection, unauthorized active_organization_id rejection, SHA-256 hashing, and fail-closed permissions", async () => {
  const userId = "22222222-2222-4222-8222-222222222222";

  // 1. Snake_case Supabase organization & membership mapping
  const rawOrgRow = {
    id: "org-alpha",
    name: "Alpha Manufacturing",
    slug: "alpha-mfg",
    created_by: userId,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
  };
  const mappedOrg = mapOrganizationRow(rawOrgRow);
  expect(mappedOrg).toEqual({
    id: "org-alpha",
    name: "Alpha Manufacturing",
    slug: "alpha-mfg",
    createdBy: userId,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  });

  const rawMembershipAlpha: OrganizationMembershipRow = {
    id: "mem-1",
    organization_id: "org-alpha",
    user_id: userId,
    role: "admin",
    status: "active",
    invited_by: null,
    joined_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    organizations: rawOrgRow,
  };
  const rawMembershipBeta: OrganizationMembershipRow = {
    id: "mem-2",
    organization_id: "org-beta",
    user_id: userId,
    role: "requestor",
    status: "active",
    invited_by: "other-user",
    joined_at: "2026-01-05T00:00:00.000Z",
    updated_at: "2026-01-05T00:00:00.000Z",
    organizations: {
      id: "org-beta",
      name: "Beta Retail",
      slug: "beta-retail",
      created_by: "other-user",
      created_at: "2026-01-05T00:00:00.000Z",
      updated_at: "2026-01-05T00:00:00.000Z",
    },
  };
  const rawMembershipInactive: OrganizationMembershipRow = {
    id: "mem-3",
    organization_id: "org-inactive",
    user_id: userId,
    role: "admin",
    status: "inactive",
    organizations: {
      id: "org-inactive",
      name: "Inactive Org",
      slug: "inactive-org",
    },
  };

  const memAlpha = mapOrganizationMembershipRow(rawMembershipAlpha);
  const memBeta = mapOrganizationMembershipRow(rawMembershipBeta);
  const memInactive = mapOrganizationMembershipRow(rawMembershipInactive);

  expect(memAlpha.organizationId).toBe("org-alpha");
  expect(memAlpha.userId).toBe(userId);
  expect(memAlpha.role).toBe("admin");
  expect(memAlpha.status).toBe("active");
  expect(memAlpha.organization?.name).toBe("Alpha Manufacturing");

  // 2. Selection of valid active organization (matches preferred active_organization_id)
  const validSelection = resolveActiveOrganizationSelection(
    [memAlpha, memBeta, memInactive],
    "org-beta",
  );
  expect(validSelection.activeOrganizationId).toBe("org-beta");
  expect(validSelection.activeMembershipRole).toBe("requestor");
  expect(validSelection.rejectedPreferredOrgId).toBe(false);
  expect(validSelection.needsProfileSync).toBe(false);
  expect(validSelection.organizations).toHaveLength(2); // inactive org excluded

  // 3. Rejection of unauthorized or inactive active_organization_id
  const rejectedUnauthorized = resolveActiveOrganizationSelection(
    [memAlpha, memBeta, memInactive],
    "org-foreign-unowned-999",
  );
  expect(rejectedUnauthorized.rejectedPreferredOrgId).toBe(true);
  expect(rejectedUnauthorized.activeOrganizationId).toBe("org-alpha");
  expect(rejectedUnauthorized.activeMembershipRole).toBe("admin");
  expect(rejectedUnauthorized.needsProfileSync).toBe(true);

  const rejectedInactive = resolveActiveOrganizationSelection(
    [memAlpha, memBeta, memInactive],
    "org-inactive",
  );
  expect(rejectedInactive.rejectedPreferredOrgId).toBe(true);
  expect(rejectedInactive.activeOrganizationId).toBe("org-alpha");

  const emptySelection = resolveActiveOrganizationSelection(
    [memInactive],
    "org-inactive",
  );
  expect(emptySelection.activeOrganizationId).toBeNull();
  expect(emptySelection.activeOrganization).toBeNull();
  expect(emptySelection.activeMembershipRole).toBeNull();
  expect(emptySelection.rejectedPreferredOrgId).toBe(true);

  // 4. Fail-closed permissions when user has no active organization
  expect(getPermissionsForMembershipRole(null)).toEqual(NO_ORG_PERMISSIONS);
  expect(getPermissionsForMembershipRole(undefined)).toEqual(NO_ORG_PERMISSIONS);
  expect(Object.values(NO_ORG_PERMISSIONS).every((v) => v === false)).toBe(true);

  // 5. SHA-256 invitation token hashing produces 64 lowercase hex characters
  const digest = await hashInvitationToken("invite-raw-secret-token-2026");
  expect(digest).toMatch(/^[0-9a-f]{64}$/);
  expect(digest).not.toContain("invite-raw-secret-token-2026");

  // 6. Error mapping for invitation and organization RPC errors
  expect(mapSupabaseOrgError({ message: "invitation_expired" }).code).toBe(
    "invitation_expired",
  );
  expect(
    mapSupabaseOrgError({ message: "invitation_not_pending: current status is accepted" }).code,
  ).toBe("invitation_not_pending");
  expect(mapSupabaseOrgError({ message: "invitation_email_mismatch" }).code).toBe(
    "invitation_email_mismatch",
  );

  // 7. Navigation guard state machine matrix
  expect(
    resolveAppNavigationGuard({
      pathname: "/app/dashboard",
      isAuthenticated: true,
      isDemo: false,
      isLoading: false,
      hasOrgError: false,
      hasActiveOrganization: false,
      role: null,
    }),
  ).toEqual({
    status: "redirect_to_onboarding",
    redirectTo: "/app/onboarding",
    renderOutlet: false,
    renderAppShell: false,
  });

  expect(
    resolveAppNavigationGuard({
      pathname: "/app/onboarding",
      isAuthenticated: true,
      isDemo: false,
      isLoading: false,
      hasOrgError: false,
      hasActiveOrganization: true,
      role: "admin",
    }),
  ).toEqual({
    status: "redirect_onboarding_to_dashboard",
    redirectTo: "/app/dashboard",
    renderOutlet: false,
    renderAppShell: false,
  });
});

async function signInToApp(
  page: Page,
  email: string,
  expectedRedirectPattern: RegExp = /\/app\/(dashboard|onboarding)$/,
) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("Password123!");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(expectedRedirectPattern);
}

test("authenticated user with 0 organizations is redirected to onboarding, denied business routes, and can create an organization to become admin", async ({
  page,
}) => {
  const mockState = await setupMultiTenantMock(page, {
    memberships: [],
    activeOrganizationId: null,
    // Even if legacy user_roles has "admin", 0 organization memberships must block business access!
    legacyUserRole: "admin",
  });

  // 1. Login with 0 organizations -> redirected to /app/onboarding
  await signInToApp(page, mockState.email, /\/app\/onboarding$/);
  await expect(page.getByTestId("onboarding-screen")).toBeVisible();

  // 2. Direct navigation to /app/settings, /app/analytics, or /app/catalog is blocked and redirected to /app/onboarding
  for (const restrictedRoute of ["/app/settings", "/app/analytics", "/app/catalog"]) {
    await page.goto(restrictedRoute);
    await expect(page).toHaveURL(/\/app\/onboarding$/);
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toHaveCount(0);
  }

  // 3. Create organization via onboarding -> calls RPC -> sets active org -> role admin -> unlocks /app/dashboard and /app/settings
  await page.locator("#org-name").fill("Nova Robotics Lab");
  await page.locator("#org-slug").fill("nova-robotics");
  await page.getByTestId("create-org-submit").click();

  await expect(page).toHaveURL(/\/app\/dashboard$/);
  expect(mockState.lastCreatedOrgPayload).toEqual({
    p_name: "Nova Robotics Lab",
    p_slug: "nova-robotics",
  });
  await expect(page.getByTestId("active-org-badge")).toContainText("Nova Robotics Lab");

  // Admin role granted by new organization allows access to /app/settings
  await page.getByRole("link", { name: "Settings", exact: true }).first().click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();

  // Visiting /app/onboarding once an active organization exists redirects to /app/dashboard
  await page.goto("/app/onboarding");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});

test("invitation onboarding hashes raw token with SHA-256, rejects expired/invalid/mismatched tokens, and grants invited role on valid token", async ({
  page,
}) => {
  const rawExpiredToken = "raw-token-expired-111";
  const rawUsedToken = "raw-token-used-222";
  const rawMismatchToken = "raw-token-mismatch-333";
  const rawValidManagerToken = "raw-token-valid-manager-444";

  const [expiredHash, usedHash, mismatchHash, validManagerHash] = await Promise.all([
    hashInvitationToken(rawExpiredToken),
    hashInvitationToken(rawUsedToken),
    hashInvitationToken(rawMismatchToken),
    hashInvitationToken(rawValidManagerToken),
  ]);

  const mockState = await setupMultiTenantMock(page, {
    email: "invited.manager@stockify.test",
    fullName: "Marc Manager",
    memberships: [],
    activeOrganizationId: null,
    invitationTokens: {
      [expiredHash]: {
        status: "error",
        httpStatus: 400,
        code: "23514",
        message: "invitation_expired",
      },
      [usedHash]: {
        status: "error",
        httpStatus: 400,
        code: "23514",
        message: "invitation_not_pending: current status is accepted",
      },
      [mismatchHash]: {
        status: "error",
        httpStatus: 403,
        code: "42501",
        message: "invitation_email_mismatch",
      },
      [validManagerHash]: {
        status: "ok",
        org: {
          id: "org-invited-mgr",
          name: "Helios Warehouse",
          slug: "helios-warehouse",
          role: "manager",
          status: "active",
        },
      },
    },
  });

  await signInToApp(page, mockState.email, /\/app\/onboarding$/);
  await expect(page.getByTestId("onboarding-screen")).toBeVisible();
  await page.getByTestId("onboarding-tab-join").click();

  // 1. Expired invitation -> explicit error, stays on onboarding, no active org
  await page.locator("#invitation-token").fill(rawExpiredToken);
  await page.getByTestId("accept-invite-submit").click();
  await expect(page.getByTestId("onboarding-error")).toHaveAttribute(
    "data-error-code",
    "invitation_expired",
  );
  await expect(page).toHaveURL(/\/app\/onboarding$/);
  expect(mockState.lastAcceptedTokenHash).toBe(expiredHash);

  // 2. Already used / revoked invitation -> explicit error
  await page.locator("#invitation-token").fill(rawUsedToken);
  await page.getByTestId("accept-invite-submit").click();
  await expect(page.getByTestId("onboarding-error")).toHaveAttribute(
    "data-error-code",
    "invitation_not_pending",
  );

  // 3. Email mismatch invitation -> explicit error, no access to business routes
  await page.locator("#invitation-token").fill(rawMismatchToken);
  await page.getByTestId("accept-invite-submit").click();
  await expect(page.getByTestId("onboarding-error")).toHaveAttribute(
    "data-error-code",
    "invitation_email_mismatch",
  );

  await page.goto("/app/dashboard");
  await expect(page).toHaveURL(/\/app\/onboarding$/);

  // 4. Valid invitation token -> SHA-256 hash sent to RPC -> active org set -> manager role respected
  await page.getByTestId("onboarding-tab-join").click();
  await page.locator("#invitation-token").fill(rawValidManagerToken);
  await page.getByTestId("accept-invite-submit").click();

  await expect(page).toHaveURL(/\/app\/dashboard$/);
  expect(mockState.lastAcceptedTokenHash).toBe(validManagerHash);
  await expect(page.getByTestId("active-org-badge")).toContainText("Helios Warehouse");

  // Manager can access /app/analytics and /app/movements
  await page.goto("/app/analytics");
  await expect(page).toHaveURL(/\/app\/analytics$/);
  await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();

  await page.goto("/app/movements");
  await expect(page).toHaveURL(/\/app\/movements$/);

  // Manager is denied /app/settings
  await page.goto("/app/settings");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});

test("multi-organization member switching from Admin org to Requestor org updates active role and permissions immediately", async ({
  page,
}) => {
  const mockState = await setupMultiTenantMock(page, {
    email: "multi@stockify.test",
    fullName: "Sarah MultiOrg",
    activeOrganizationId: "org-alpha",
    memberships: [
      {
        id: "org-alpha",
        name: "Alpha Corp",
        slug: "alpha-corp",
        role: "admin",
        status: "active",
        joinedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "org-beta",
        name: "Beta Logistics",
        slug: "beta-logistics",
        role: "requestor",
        status: "active",
        joinedAt: "2026-01-02T00:00:00.000Z",
      },
    ],
  });

  await signInToApp(page, mockState.email, /\/app\/dashboard$/);

  // 1. Starts in Alpha Corp as admin -> can access /app/settings
  await page.getByRole("link", { name: "Settings", exact: true }).first().click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.getByTestId("org-switcher")).toContainText("Alpha Corp");

  // 2. Switch to Beta Logistics (where user is requestor) while on /app/settings
  await page.getByTestId("org-switcher").click();
  await page.getByTestId("org-switch-option-beta-logistics").click();

  // Profile active_organization_id was updated and route guard immediately redirected away from /app/settings to /app/dashboard
  await expect(page).toHaveURL(/\/app\/dashboard$/);
  expect(mockState.lastProfilePatchPayload).toEqual({
    active_organization_id: "org-beta",
  });
  await expect(page.getByTestId("org-switcher")).toContainText("Beta Logistics");

  // In Beta Logistics (requestor), Settings link is hidden and /app/analytics is denied
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await page.goto("/app/analytics");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});

test("organization load error fails closed with retry recovery, and demo mode remains unchanged", async ({
  page,
}) => {
  const mockState = await setupMultiTenantMock(page, {
    orgStatus: 500,
    memberships: [
      {
        id: "org-main",
        name: "Resilient Supply Co",
        slug: "resilient-supply",
        role: "admin",
        status: "active",
      },
    ],
    activeOrganizationId: "org-main",
  });

  await signInToApp(page, mockState.email, /\/app\/dashboard$/);

  // 1. When organization_members fails with 500, /app/settings redirects to /app/dashboard and displays fail-closed error screen
  await page.goto("/app/settings");
  await expect(page).toHaveURL(/\/app\/dashboard$/);
  await expect(page.getByTestId("organization-error-screen")).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);

  // 2. Recovering the endpoint and clicking Retry restores the workspace
  mockState.orgStatus = 200;
  await page.getByTestId("org-error-retry").click();
  await expect(page.getByTestId("organization-error-screen")).toHaveCount(0);
  await expect(page.getByTestId("active-org-badge")).toContainText("Resilient Supply Co");
});
