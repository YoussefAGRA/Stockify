import { expect, test, type Page } from "../playwright-fixture";
import {
  INVITATION_COLUMNS,
  isLastActiveAdmin,
  mapInvitationRow,
  mapMemberError,
  validateInvitationInput,
  classifyInviteFunctionFailure,
  type OrganizationMemberSummary,
} from "../src/lib/members";
import { hashInvitationToken as hashInWebApp } from "../src/lib/organizations";
import { readInvitationTokenFromHash } from "../src/lib/pending-invitation";
import {
  buildInvitationEmail,
  buildInvitationLink,
  generateInvitationToken,
  hashInvitationToken as hashInFunction,
  isAllowedOrigin,
  mapInvitationRpcError,
  parseInviteRequest,
  readInviteConfig,
} from "../supabase/functions/invite-member/logic";

type Role = "admin" | "manager" | "requestor";

interface MemberFixture {
  memberId: string;
  userId: string;
  email: string;
  fullName: string | null;
  role: Role;
  status: "active" | "inactive";
}

interface InvitationFixture {
  id: string;
  email: string;
  role: Role;
}

interface OrgFixture {
  id: string;
  name: string;
  slug: string;
  members: MemberFixture[];
  invitations: InvitationFixture[];
}

interface MockState {
  userId: string;
  email: string;
  orgs: OrgFixture[];
  activeOrganizationId: string | null;
  inviteOutcome: "ok" | "email_delivery_failed" | "email_not_configured" | "gateway_unavailable" | "already_pending";
  inviteBodies: Record<string, unknown>[];
  listCalls: string[];
  patchRequests: { url: string; body: Record<string, unknown> }[];
  patchError: { code: string; message: string } | null;
  revokedIds: string[];
  acceptedHashes: string[];
  acceptOutcomes: Record<string, { code: string; message: string } | { orgId: string; role: Role }>;
}

const ALPHA = "a1a1a1a1-0000-4000-8000-000000000001";
const BETA = "b2b2b2b2-0000-4000-8000-000000000002";
const ADMIN_ID = "11111111-aaaa-4000-8000-000000000001";

function mockJwt(userId: string, email: string): string {
  const b64 = (obj: Record<string, unknown>) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: userId, email, aud: "authenticated", role: "authenticated", iat: now, exp: now + 3600 })}.sig`;
}

function json(body: unknown, status = 200) {
  return { status, contentType: "application/json", body: JSON.stringify(body) };
}

async function setupMock(page: Page, initial: Partial<MockState> & { orgs: OrgFixture[] }): Promise<MockState> {
  const state: MockState = {
    userId: ADMIN_ID,
    email: "ada@alpha.test",
    activeOrganizationId: initial.orgs[0]?.id ?? null,
    inviteOutcome: "ok",
    inviteBodies: [],
    listCalls: [],
    patchRequests: [],
    patchError: null,
    revokedIds: [],
    acceptedHashes: [],
    acceptOutcomes: {},
    ...initial,
  };
  const user = {
    id: state.userId,
    aud: "authenticated",
    role: "authenticated",
    email: state.email,
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
    user_metadata: {},
    app_metadata: { provider: "email", providers: ["email"] },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const session = {
    access_token: mockJwt(state.userId, state.email),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "mock-refresh",
    user,
  };

  await page.route("**/auth/v1/token*", (route) => route.fulfill(json(session)));
  await page.route("**/auth/v1/user*", (route) => route.fulfill(json(user)));
  await page.route("**/auth/v1/logout*", (route) => route.fulfill({ status: 204, body: "" }));

  await page.route("**/functions/v1/invite-member", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    state.inviteBodies.push(body);
    if (state.inviteOutcome === "gateway_unavailable") {
      // What the local gateway answers when the Edge runtime is not running: no `code`.
      await route.fulfill(json({ message: "name resolution failed" }, 503));
      return;
    }
    if (state.inviteOutcome === "already_pending") {
      await route.fulfill(json({ code: "invitation_already_pending" }, 409));
      return;
    }
    if (state.inviteOutcome !== "ok") {
      await route.fulfill(json({ code: state.inviteOutcome }, state.inviteOutcome === "email_not_configured" ? 503 : 502));
      return;
    }
    const org = state.orgs.find((o) => o.id === body.organizationId);
    const invitation = { id: `inv-${state.inviteBodies.length}`, email: String(body.email), role: body.role as Role };
    org?.invitations.push(invitation);
    await route.fulfill(
      json(
        {
          invitation: {
            id: invitation.id,
            organization_id: body.organizationId,
            email: invitation.email,
            role: invitation.role,
            status: "pending",
            expires_at: "2026-12-31T00:00:00.000Z",
            created_at: "2026-10-25T00:00:00.000Z",
          },
        },
        201,
      ),
    );
  });

  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const wantsObject = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");

    if (path.endsWith("/rpc/list_organization_members")) {
      const orgId = String((request.postDataJSON() as { p_organization_id: string }).p_organization_id);
      state.listCalls.push(orgId);
      const org = state.orgs.find((o) => o.id === orgId);
      const member = org?.members.find((m) => m.userId === state.userId && m.status === "active" && m.role === "admin");
      if (!org || !member) {
        await route.fulfill(json({ code: "42501", message: "forbidden_not_org_admin" }, 403));
        return;
      }
      await route.fulfill(
        json(
          org.members.map((m) => ({
            member_id: m.memberId,
            user_id: m.userId,
            role: m.role,
            status: m.status,
            joined_at: "2026-01-01T00:00:00.000Z",
            full_name: m.fullName,
            email: m.email,
          })),
        ),
      );
      return;
    }

    if (path.endsWith("/rpc/revoke_organization_invitation")) {
      const id = String((request.postDataJSON() as { p_invitation_id: string }).p_invitation_id);
      state.revokedIds.push(id);
      for (const org of state.orgs) org.invitations = org.invitations.filter((i) => i.id !== id);
      await route.fulfill({ status: 204, body: "" });
      return;
    }

    if (path.endsWith("/rpc/accept_organization_invitation")) {
      const hash = String((request.postDataJSON() as { p_token_hash: string }).p_token_hash);
      state.acceptedHashes.push(hash);
      const outcome = state.acceptOutcomes[hash];
      if (!outcome) {
        await route.fulfill(json({ code: "P0002", message: "invitation_not_found" }, 404));
        return;
      }
      if ("code" in outcome) {
        await route.fulfill(json(outcome, 400));
        return;
      }
      const org = state.orgs.find((o) => o.id === outcome.orgId) as OrgFixture;
      org.members.push({ memberId: "m-joined", userId: state.userId, email: state.email, fullName: null, role: outcome.role, status: "active" });
      state.activeOrganizationId = org.id;
      await route.fulfill(
        json({ id: "m-joined", organization_id: org.id, user_id: state.userId, role: outcome.role, status: "active", invited_by: null, joined_at: "2026-10-25T00:00:00.000Z", updated_at: "2026-10-25T00:00:00.000Z" }),
      );
      return;
    }

    if (path.endsWith("/organization_invitations")) {
      const orgId = (url.searchParams.get("organization_id") ?? "").replace(/^eq\./, "");
      const org = state.orgs.find((o) => o.id === orgId);
      await route.fulfill(
        json(
          (org?.invitations ?? []).map((i) => ({
            id: i.id,
            organization_id: orgId,
            email: i.email,
            role: i.role,
            status: "pending",
            expires_at: "2026-12-31T00:00:00.000Z",
            created_at: "2026-10-20T00:00:00.000Z",
          })),
        ),
      );
      return;
    }

    if (path.endsWith("/organization_members")) {
      if (request.method() === "PATCH") {
        const body = request.postDataJSON() as Record<string, unknown>;
        state.patchRequests.push({ url: request.url(), body });
        if (state.patchError) {
          await route.fulfill(json(state.patchError, 400));
          return;
        }
        const memberId = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
        const member = state.orgs.flatMap((o) => o.members).find((m) => m.memberId === memberId);
        if (member) Object.assign(member, body);
        const row = { id: memberId };
        await route.fulfill(json(wantsObject ? row : [row]));
        return;
      }
      const rows = state.orgs
        .map((org) => ({ org, member: org.members.find((m) => m.userId === state.userId && m.status === "active") }))
        .filter((entry) => entry.member)
        .map(({ org, member }) => ({
          id: member?.memberId,
          organization_id: org.id,
          user_id: state.userId,
          role: member?.role,
          status: "active",
          invited_by: null,
          joined_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
          organizations: { id: org.id, name: org.name, slug: org.slug, created_by: state.userId, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" },
        }));
      await route.fulfill(json(rows));
      return;
    }

    if (path.endsWith("/profiles")) {
      if (request.method() === "PATCH") {
        const body = request.postDataJSON() as { active_organization_id?: string };
        if (body.active_organization_id) state.activeOrganizationId = body.active_organization_id;
      }
      const profile = { id: state.userId, full_name: "Ada Admin", avatar_url: null, active_organization_id: state.activeOrganizationId };
      await route.fulfill(json(wantsObject ? profile : [profile]));
      return;
    }

    await route.fulfill(json([]));
  });

  return state;
}

function alphaOrg(): OrgFixture {
  return {
    id: ALPHA,
    name: "Alpha Corp",
    slug: "alpha-corp",
    members: [
      { memberId: "m-ada", userId: ADMIN_ID, email: "ada@alpha.test", fullName: "Ada Admin", role: "admin", status: "active" },
      { memberId: "m-max", userId: "22222222-aaaa-4000-8000-000000000002", email: "max@alpha.test", fullName: "Max Manager", role: "manager", status: "active" },
    ],
    invitations: [{ id: "inv-pending-alpha", email: "pending@alpha.test", role: "requestor" }],
  };
}

function betaOrg(): OrgFixture {
  return {
    id: BETA,
    name: "Beta Logistics",
    slug: "beta-logistics",
    members: [
      { memberId: "m-ada-beta", userId: ADMIN_ID, email: "ada@alpha.test", fullName: "Ada Admin", role: "admin", status: "active" },
      { memberId: "m-bob", userId: "33333333-bbbb-4000-8000-000000000003", email: "bob@beta.test", fullName: null, role: "requestor", status: "active" },
    ],
    invitations: [],
  };
}

async function signIn(page: Page, email: string, expectedUrl: RegExp) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("Password123!");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(expectedUrl, { timeout: 20_000 });
}

async function openUsersTab(page: Page) {
  await page.goto("/app/settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Users" }).click();
  await expect(page.getByTestId("organization-members-panel")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stockify-lang", "en");
    localStorage.setItem("stackwise-onboarding-complete-dashboard", "true");
  });
});

test("unit contract: invitation validation, mapping, errors, token handling and email content", async () => {
  expect(validateInvitationInput({ email: "not-an-email", role: "requestor" })).toEqual({ ok: false, code: "invalid_email" });
  expect(validateInvitationInput({ email: "a@b.co", role: "owner" })).toEqual({ ok: false, code: "invalid_role" });
  expect(validateInvitationInput({ email: "  New@Alpha.TEST ", role: "manager" })).toEqual({ ok: true, email: "new@alpha.test", role: "manager" });

  expect(INVITATION_COLUMNS).not.toContain("token_hash");
  const mapped = mapInvitationRow({ id: "i1", organization_id: ALPHA, email: "x@y.z", role: "admin", status: "pending", token_hash: "f".repeat(64) } as never);
  expect(JSON.stringify(mapped)).not.toContain("f".repeat(64));

  expect(mapMemberError({ code: "23505", message: 'duplicate key value violates unique constraint "idx_org_invitations_pending_email"' }).code).toBe("invitation_already_pending");
  expect(mapMemberError({ code: "23514", message: "cannot_remove_last_active_admin: organization x" }).code).toBe("last_admin");
  expect(mapMemberError({ code: "email_delivery_failed" }).code).toBe("email_delivery_failed");
  expect(mapMemberError({ code: "email_not_configured" }).code).toBe("email_not_configured");
  expect(mapMemberError({ code: "42501", message: "forbidden_not_org_admin" }).code).toBe("forbidden");

  const members = alphaOrg().members.map((m) => ({ ...m, joinedAt: "" })) as OrganizationMemberSummary[];
  expect(isLastActiveAdmin(members[0], members)).toBe(true);
  expect(isLastActiveAdmin(members[1], members)).toBe(false);

  expect(parseInviteRequest({ organizationId: "nope", email: "a@b.co", role: "admin" })).toEqual({ ok: false, code: "invalid_request" });
  expect(parseInviteRequest({ organizationId: ALPHA, email: "a@b.co", role: "owner" })).toEqual({ ok: false, code: "invalid_role" });
  expect(parseInviteRequest({ organizationId: ALPHA, email: " A@B.co ", role: "admin" })).toEqual({ ok: true, value: { organizationId: ALPHA, email: "a@b.co", role: "admin" } });

  const token = generateInvitationToken();
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect(generateInvitationToken()).not.toBe(token);
  const hash = await hashInFunction(token);
  expect(hash).toBe(await hashInWebApp(token));

  const link = buildInvitationLink("https://app.example.com/", token);
  expect(link).toBe(`https://app.example.com/invite#token=${token}`);
  expect(readInvitationTokenFromHash(new URL(link).hash)).toBe(token);
  expect(readInvitationTokenFromHash("")).toBeNull();

  const email = buildInvitationEmail({ organizationName: "<script>x</script>", role: "manager", link, expiresInHours: 168 });
  expect(email.html).not.toContain("<script>");
  expect(email.html).toContain("&lt;script&gt;");
  expect(email.text).toContain(link);
  expect(`${email.html}${email.text}`).not.toContain(hash);

  expect(isAllowedOrigin("https://app.example.com", ["https://app.example.com"])).toBe(true);
  expect(isAllowedOrigin("https://evil.example", ["https://app.example.com"])).toBe(false);
  expect(isAllowedOrigin(null, ["https://app.example.com"])).toBe(false);

  const env = (values: Record<string, string>) => (name: string) => values[name];
  const complete = { INVITE_APP_URL: "https://app.example.com", INVITE_FROM_EMAIL: "a@b.co", RESEND_API_KEY: "re_test" };
  expect(readInviteConfig(env(complete))?.allowedOrigins).toEqual(["https://app.example.com"]);
  expect(readInviteConfig(env({ ...complete, RESEND_API_KEY: "" }))).toBeNull();
  expect(readInviteConfig(env({ ...complete, INVITE_APP_URL: "http://app.example.com" }))).toBeNull();
  expect(readInviteConfig(env({ ...complete, INVITE_APP_URL: "http://127.0.0.1:8080" }))).not.toBeNull();

  expect(mapInvitationRpcError({ code: "42501", message: "forbidden_not_org_admin" })).toEqual({ status: 403, code: "forbidden" });
  expect(mapInvitationRpcError({ code: "23505", message: "duplicate key" })).toEqual({ status: 409, code: "invitation_already_pending" });
  expect(mapInvitationRpcError({ code: "23505", message: "user_already_active_member" })).toEqual({ status: 409, code: "user_already_active_member" });
});

test("admin lists real members and invites only with a confirmed server success", async ({ page }) => {
  const state = await setupMock(page, { orgs: [alphaOrg()] });
  await signIn(page, state.email, /\/app\/dashboard$/);
  await openUsersTab(page);

  await expect(page.getByTestId("member-row")).toHaveCount(2);
  await expect(page.getByTestId("member-row").filter({ hasText: "max@alpha.test" })).toBeVisible();
  await expect(page.getByTestId("pending-invitation-row")).toHaveCount(1);
  // React StrictMode may run the loading effect twice in development; only Alpha is ever requested.
  expect(new Set(state.listCalls)).toEqual(new Set([ALPHA]));

  await page.getByTestId("invite-member-button").click();
  await page.locator("#invite-email").fill("not-an-email");
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("invite-error")).toContainText("valid email");
  expect(state.inviteBodies).toHaveLength(0);

  state.inviteOutcome = "email_delivery_failed";
  await page.locator("#invite-email").fill("new@alpha.test");
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("invite-error")).toContainText("could not be sent");
  await expect(page.getByText("Invitation sent to new@alpha.test")).toHaveCount(0);
  await expect(page.getByTestId("pending-invitation-row")).toHaveCount(1);

  state.inviteOutcome = "email_not_configured";
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("invite-error")).toContainText("not configured");
  await expect(page.getByText("Invitation sent to new@alpha.test")).toHaveCount(0);

  state.inviteOutcome = "ok";
  await page.getByTestId("invite-submit").click();
  await expect(page.getByText("Invitation sent to new@alpha.test")).toBeVisible();
  await expect(page.getByTestId("pending-invitation-row")).toHaveCount(2);

  const lastBody = state.inviteBodies.at(-1) ?? {};
  expect(lastBody).toEqual({ organizationId: ALPHA, email: "new@alpha.test", role: "requestor" });
  expect(Object.keys(lastBody).some((key) => /token|hash/i.test(key))).toBe(false);
});

test("role change, deactivation and revocation are scoped to the active organization; self and last admin are locked", async ({ page }) => {
  const state = await setupMock(page, { orgs: [alphaOrg()] });
  await signIn(page, state.email, /\/app\/dashboard$/);
  await openUsersTab(page);

  const selfRow = page.getByTestId("member-row").filter({ hasText: "ada@alpha.test" });
  await expect(selfRow.getByRole("combobox")).toHaveCount(0);
  await expect(selfRow.getByRole("button", { name: /Deactivate/ })).toBeDisabled();

  const maxRow = page.getByTestId("member-row").filter({ hasText: "max@alpha.test" });
  await maxRow.getByRole("combobox").click();
  await page.getByRole("option", { name: "Requestor" }).click();
  await page.getByRole("button", { name: "Change role" }).click();
  await expect(page.getByText("Role of max@alpha.test changed to Requestor")).toBeVisible();
  expect(state.patchRequests[0].body).toEqual({ role: "requestor" });
  expect(state.patchRequests[0].url).toContain(`organization_id=eq.${ALPHA}`);
  expect(state.patchRequests[0].url).toContain("id=eq.m-max");

  state.patchError = { code: "23514", message: "cannot_remove_last_active_admin: organization must retain an admin" };
  await maxRow.getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("The organization must keep at least one active admin.")).toBeVisible();
  expect(state.patchRequests[1].body).toEqual({ status: "inactive" });

  await page.getByTestId("pending-invitation-row").getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Invitation for pending@alpha.test revoked")).toBeVisible();
  expect(state.revokedIds).toEqual(["inv-pending-alpha"]);
  await expect(page.getByTestId("pending-invitation-row")).toHaveCount(0);
});

test("switching organization replaces the member list and never shows the previous organization", async ({ page }) => {
  const state = await setupMock(page, { orgs: [alphaOrg(), betaOrg()] });
  await signIn(page, state.email, /\/app\/dashboard$/);
  await openUsersTab(page);
  await expect(page.getByTestId("member-row").filter({ hasText: "max@alpha.test" })).toBeVisible();

  await page.getByTestId("org-switcher").click();
  await page.getByTestId("org-switch-option-beta-logistics").click();
  await expect(page.getByTestId("org-switcher")).toContainText("Beta Logistics");
  await openUsersTab(page);

  await expect(page.getByTestId("member-row").filter({ hasText: "bob@beta.test" })).toBeVisible();
  await expect(page.getByText("max@alpha.test")).toHaveCount(0);
  await expect(page.getByText("pending@alpha.test")).toHaveCount(0);
  expect(state.listCalls).toContain(BETA);
});

test("demo mode keeps the simulated user management and never calls the server", async ({ page }) => {
  let serverCalls = 0;
  await page.route("**/functions/v1/**", (route) => {
    serverCalls += 1;
    return route.fulfill(json({}, 500));
  });
  await page.route("**/rest/v1/rpc/list_organization_members", (route) => {
    serverCalls += 1;
    return route.fulfill(json([], 500));
  });

  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /view demo/i }).first().click();
  await expect(page).toHaveURL(/\/app\/dashboard$/);
  await page.getByRole("link", { name: "Settings", exact: true }).first().click();
  await page.getByRole("tab", { name: "Users" }).click();

  await expect(page.getByRole("button", { name: /Invite User/ })).toBeVisible();
  await expect(page.getByTestId("organization-members-panel")).toHaveCount(0);
  expect(serverCalls).toBe(0);
});

test("/invite keeps the link token out of the URL, resumes after sign-in and accepts with its SHA-256 hash", async ({ page }) => {
  const rawToken = "c".repeat(64);
  const rawExpired = "e".repeat(64);
  const state = await setupMock(page, { orgs: [alphaOrg(), betaOrg()] });
  state.orgs[1].members = state.orgs[1].members.filter((m) => m.userId !== ADMIN_ID);
  state.acceptOutcomes[await hashInWebApp(rawToken)] = { orgId: BETA, role: "requestor" };
  state.acceptOutcomes[await hashInWebApp(rawExpired)] = { code: "23514", message: "invitation_expired" };

  await page.goto("/invite");
  await expect(page.getByTestId("invite-missing")).toBeVisible();

  await page.goto(`/invite#token=${rawToken}`);
  await expect(page.getByTestId("invite-sign-in")).toBeVisible();
  await expect.poll(() => page.url()).not.toContain(rawToken);

  await page.getByTestId("invite-sign-in").click();
  await page.waitForLoadState("networkidle");
  await page.locator("#email").fill(state.email);
  await page.locator("#password").fill("Password123!");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/invite$/, { timeout: 20_000 });

  await page.getByTestId("invite-accept").click();
  await expect(page).toHaveURL(/\/app\/dashboard$/, { timeout: 20_000 });
  expect(state.acceptedHashes).toEqual([await hashInWebApp(rawToken)]);
  await expect(page.getByTestId("org-switcher")).toContainText("Beta Logistics");
  expect(await page.evaluate(() => sessionStorage.getItem("stockify:pending-invitation"))).toBeNull();

  await page.goto(`/invite#token=${rawExpired}`);
  await page.getByTestId("invite-accept").click();
  await expect(page.getByTestId("invite-page-error")).toHaveAttribute("data-error-code", "invitation_expired");
  expect(await page.evaluate(() => sessionStorage.getItem("stockify:pending-invitation"))).toBeNull();
  await expect.poll(() => page.url()).not.toContain(rawExpired);
});

test("unit contract: invite-member failures separate business errors from service unavailability", async () => {
  expect(classifyInviteFunctionFailure({ kind: "http", status: 503 }).code).toBe("invitation_service_unavailable");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 502 }).code).toBe("invitation_service_unavailable");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 404 }).code).toBe("invitation_service_unavailable");
  expect(classifyInviteFunctionFailure({ kind: "network" }).code).toBe("invitation_service_unavailable");
  expect(classifyInviteFunctionFailure({ kind: "relay" }).code).toBe("invitation_service_unavailable");

  expect(classifyInviteFunctionFailure({ kind: "http", status: 502, code: "email_delivery_failed" }).code).toBe("email_delivery_failed");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 503, code: "email_not_configured" }).code).toBe("email_not_configured");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 409, code: "invitation_already_pending" }).code).toBe("invitation_already_pending");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 409, code: "user_already_active_member" }).code).toBe("user_already_active_member");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 403, code: "forbidden" }).code).toBe("forbidden");
  expect(classifyInviteFunctionFailure({ kind: "http", status: 401 }).code).toBe("unauthenticated");

  const unavailable = classifyInviteFunctionFailure({ kind: "http", status: 503 });
  expect(unavailable.message).not.toMatch(/edge function|non-2xx|status code/i);
  expect(unavailable.message).toContain("No invitation was sent");
});

test("an unreachable invitation service shows a clear error, keeps the dialog and its data, and never claims success", async ({ page }) => {
  const state = await setupMock(page, { orgs: [alphaOrg()] });
  await signIn(page, state.email, /\/app\/dashboard$/);
  await openUsersTab(page);

  await page.getByTestId("invite-member-button").click();
  await page.locator("#invite-email").fill("later@alpha.test");
  await page.locator("#invite-role").click();
  await page.getByRole("option", { name: "Inventory Manager" }).click();

  state.inviteOutcome = "gateway_unavailable";
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("invite-error")).toContainText("The invitation service is unavailable right now");
  await expect(page.getByTestId("invite-error")).not.toContainText(/edge function|non-2xx/i);
  await expect(page.getByText("Invitation sent to later@alpha.test")).toHaveCount(0);
  await expect(page.locator("#invite-email")).toHaveValue("later@alpha.test");
  await expect(page.locator("#invite-role")).toContainText("Inventory Manager");
  await expect(page.getByTestId("pending-invitation-row")).toHaveCount(1);

  state.inviteOutcome = "already_pending";
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("invite-error")).toContainText("A pending invitation already exists for this email.");
  await expect(page.locator("#invite-email")).toHaveValue("later@alpha.test");

  state.inviteOutcome = "ok";
  await page.getByTestId("invite-submit").click();
  await expect(page.getByText("Invitation sent to later@alpha.test")).toBeVisible();
  await expect(page.locator("#invite-email")).toHaveCount(0);
  await expect(page.getByTestId("pending-invitation-row")).toHaveCount(2);
  expect(state.inviteBodies.at(-1)).toEqual({ organizationId: ALPHA, email: "later@alpha.test", role: "manager" });
});
