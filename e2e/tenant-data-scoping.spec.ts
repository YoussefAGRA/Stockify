import { expect, test, type Page } from "../playwright-fixture";
import {
  mapLocationFromSupabase,
  mapLocationToSupabaseInsert,
  mapLocationUpdatesToSupabase,
  mapItemFromSupabase,
  mapItemToSupabaseInsert,
  mapItemUpdatesToSupabase,
  mapSupplierFromSupabase,
  mapSupplierToSupabaseInsert,
  mapSupplierUpdatesToSupabase,
} from "../src/lib/repository/mapper";
import { filterItems } from "../src/lib/item-filters";
import { ItemStatus, type Item } from "../src/types/inventory";

const USER_ID = "33333333-3333-4333-8333-333333333333";
const ORG_ALPHA = "aaaaaaaa-0000-4000-8000-00000000a001";
const ORG_BETA = "bbbbbbbb-0000-4000-8000-00000000b002";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Row = Record<string, unknown>;

interface RecordedRequest {
  method: string;
  table: string;
  url: string;
  body: Row | null;
}

function itemRow(organizationId: string, id: string, name: string, sku: string): Row {
  return {
    id,
    organization_id: organizationId,
    name,
    sku,
    barcode: null,
    description: null,
    category_id: null,
    status: "active",
    unit_of_measure: "each",
    quantity_on_hand: 12,
    reorder_threshold: 5,
    reorder_quantity: 10,
    cost_per_unit: 2.5,
    sale_price: 4,
    location_id: null,
    preferred_supplier_id: null,
    image_url: null,
    tags: [],
    custom_fields: {},
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function locationRow(organizationId: string, id: string, name: string): Row {
  return {
    id,
    organization_id: organizationId,
    name,
    type: "warehouse",
    parent_id: null,
    description: null,
    address: null,
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function createMockJwt(userId: string, email: string): string {
  const toBase64Url = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const now = Math.floor(Date.now() / 1000);
  return `${toBase64Url({ alg: "HS256", typ: "JWT" })}.${toBase64Url({
    sub: userId,
    email,
    aud: "authenticated",
    role: "authenticated",
    iat: now,
    exp: now + 3600,
  })}.mock_signature`;
}

/**
 * Mocks Supabase for a user who is an active admin of two organizations.
 * Tenant tables behave like RLS would for this user: rows of BOTH organizations
 * are returned unless the request filters on `organization_id`, so a client
 * that forgets the filter visibly mixes tenants.
 */
async function setupTwoOrganizationMock(page: Page) {
  const email = "owner@stockify.test";
  const state = {
    activeOrganizationId: ORG_ALPHA,
    tables: {
      items: [
        itemRow(ORG_ALPHA, "a1a1a1a1-0000-4000-8000-000000000001", "Alpha Widget", "ALPHA-001"),
        itemRow(ORG_BETA, "b1b1b1b1-0000-4000-8000-000000000001", "Beta Gadget", "BETA-001"),
      ],
      locations: [
        locationRow(ORG_ALPHA, "a2a2a2a2-0000-4000-8000-000000000001", "Alpha Main Warehouse"),
        locationRow(ORG_BETA, "b2b2b2b2-0000-4000-8000-000000000001", "Beta Depot"),
      ],
    } as Record<string, Row[]>,
    requests: [] as RecordedRequest[],
  };

  const mockUser = {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email,
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
    user_metadata: { full_name: "Olivia Owner" },
    app_metadata: { provider: "email", providers: ["email"] },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  await page.route("**/auth/v1/token*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: createMockJwt(USER_ID, email),
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: "mock-refresh-token",
        user: mockUser,
      }),
    }),
  );
  await page.route("**/auth/v1/user*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(mockUser) }),
  );

  const organizations = [
    { id: ORG_ALPHA, name: "Alpha Corp", slug: "alpha-corp" },
    { id: ORG_BETA, name: "Beta Logistics", slug: "beta-logistics" },
  ];

  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const table = url.pathname.replace("/rest/v1/", "");
    const wantsObject = (request.headers()["accept"] ?? "").includes("application/vnd.pgrst.object+json");
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

    if (table === "organization_members") {
      return reply(
        organizations.map((org, idx) => ({
          id: `member-${idx}`,
          organization_id: org.id,
          user_id: USER_ID,
          role: "admin",
          status: "active",
          invited_by: null,
          joined_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
          organizations: { ...org, created_by: USER_ID, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" },
        })),
      );
    }

    if (table === "profiles") {
      if (method === "PATCH") {
        const patch = request.postDataJSON() as Row;
        if (typeof patch.active_organization_id === "string") state.activeOrganizationId = patch.active_organization_id;
      }
      const profile = {
        id: USER_ID,
        full_name: "Olivia Owner",
        avatar_url: null,
        active_organization_id: state.activeOrganizationId,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      };
      return reply(wantsObject ? profile : [profile]);
    }

    if (table === "user_roles") return reply([]);

    // Tenant tables
    const body = method === "POST" || method === "PATCH" ? ((request.postDataJSON() as Row) ?? null) : null;
    state.requests.push({ method, table, url: url.toString(), body });

    const orgFilter = url.searchParams.get("organization_id")?.replace(/^eq\./, "");
    const idFilter = url.searchParams.get("id")?.replace(/^eq\./, "");
    const rows = state.tables[table] ?? [];
    const matching = rows.filter(
      (row) => (!orgFilter || row.organization_id === orgFilter) && (!idFilter || row.id === idFilter),
    );

    if (method === "GET") return reply(wantsObject ? (matching[0] ?? null) : matching);

    if (method === "POST" && body) {
      const created = { created_at: "2026-02-01T00:00:00.000Z", updated_at: "2026-02-01T00:00:00.000Z", ...body };
      state.tables[table] = [...rows, created];
      return reply(wantsObject ? created : [created], 201);
    }

    if (method === "PATCH" && body) {
      const updated = matching.map((row) => Object.assign(row, body));
      return reply(wantsObject ? (updated[0] ?? null) : updated);
    }

    if (method === "DELETE") {
      state.tables[table] = rows.filter((row) => !matching.includes(row));
      return route.fulfill({ status: 204, body: "" });
    }

    return reply([]);
  });

  return state;
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.locator("#email").fill("owner@stockify.test");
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

test("unit contract: item, supplier and location mappers match the database columns", () => {
  const item: Item = {
    id: "c0c0c0c0-0000-4000-8000-000000000001",
    sku: "SKU-1",
    barcode: null,
    name: "Bolt",
    description: "M8 bolt",
    categoryId: null,
    status: ItemStatus.Active,
    unit: "box",
    currentStock: 3,
    reorderPoint: 1,
    reorderQuantity: 6,
    costPrice: 1.2,
    sellingPrice: 2,
    locationId: null,
    supplierId: null,
    imageUrl: null,
    customFields: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  // Inserts: snake_case columns only, timestamps and organization left to the database / tenant scope.
  const insert = mapItemToSupabaseInsert(item);
  expect(insert).toMatchObject({ unit_of_measure: "box", quantity_on_hand: 3, cost_per_unit: 1.2, sale_price: 2 });
  expect(insert).not.toHaveProperty("organization_id");
  expect(insert).not.toHaveProperty("created_at");
  expect(Object.keys(insert).some((key) => /[A-Z]/.test(key))).toBe(false);

  // Updates: only the fields that changed, translated to columns; unknown/immutable keys dropped.
  expect(mapItemUpdatesToSupabase({ status: ItemStatus.Archived })).toEqual({ status: "archived" });
  expect(
    mapItemUpdatesToSupabase({ name: "Bolt XL", categoryId: null, costPrice: 1.5, updatedAt: "x", id: "y" }),
  ).toEqual({ name: "Bolt XL", category_id: null, cost_per_unit: 1.5 });

  // Reads: nullable columns become safe domain defaults; numeric columns become numbers.
  const read = mapItemFromSupabase({
    ...insert,
    description: null,
    unit_of_measure: null,
    cost_per_unit: null,
    sale_price: "4.50" as unknown as number,
    custom_fields: null as never,
    organization_id: ORG_ALPHA,
    tags: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  } as never);
  expect(read).toMatchObject({ description: "", unit: "each", costPrice: 0, sellingPrice: 4.5, customFields: {} });

  // Suppliers: rating / is_active exist since migration 20261018100000; nothing camelCase leaks.
  const supplierInsert = mapSupplierToSupabaseInsert({
    id: "d0d0d0d0-0000-4000-8000-000000000001",
    name: "Acme",
    contactName: "Jo",
    email: "jo@acme.test",
    phone: "",
    address: "",
    leadTimeDays: 4,
    rating: 4.5,
    isActive: true,
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  expect(supplierInsert).toMatchObject({ contact_person: "Jo", lead_time_days: 4, rating: 4.5, is_active: true });
  expect(Object.keys(supplierInsert).some((key) => /[A-Z]/.test(key))).toBe(false);
  expect(mapSupplierUpdatesToSupabase({ contactName: "Sam", leadTimeDays: 2, updatedAt: "x" })).toEqual({
    contact_person: "Sam",
    lead_time_days: 2,
  });
  expect(
    mapSupplierFromSupabase({
      id: "s1",
      name: "Acme",
      contact_person: null,
      email: null,
      phone: null,
      address: null,
      lead_time_days: null,
      min_order_qty: null,
      notes: null,
      payment_terms: null,
      organization_id: ORG_ALPHA,
      rating: 0,
      is_active: false,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    }),
  ).toMatchObject({ contactName: "", leadTimeDays: 0, isActive: false });

  // Locations: hierarchy type, address and active flag exist since migration 20261018110000.
  const locationInsert = mapLocationToSupabaseInsert({
    id: "e0e0e0e0-0000-4000-8000-000000000001",
    name: "Zone A",
    type: "zone",
    parentId: "e0e0e0e0-0000-4000-8000-000000000000",
    description: "",
    address: "",
    isActive: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  expect(locationInsert).toMatchObject({ type: "zone", parent_id: "e0e0e0e0-0000-4000-8000-000000000000", is_active: false });
  expect(locationInsert).not.toHaveProperty("organization_id");
  expect(Object.keys(locationInsert).some((key) => /[A-Z]/.test(key))).toBe(false);
  expect(mapLocationUpdatesToSupabase({ name: "Zone B", parentId: null, isActive: true, updatedAt: "x" })).toEqual({
    name: "Zone B",
    parent_id: null,
    is_active: true,
  });
  expect(
    mapLocationFromSupabase({
      id: "l1",
      name: "Legacy",
      type: "mezzanine",
      parent_id: null,
      description: null,
      address: null,
      is_active: true,
      organization_id: ORG_ALPHA,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    }),
  ).toMatchObject({ type: "warehouse", description: "", address: "" });

  // Filtering semantics are shared by demo and Supabase sources.
  expect(filterItems([item, { ...item, id: "2", name: "Nut", sku: "N-1" }], { search: "bol" }).map((i) => i.id)).toEqual([
    item.id,
  ]);
});

test("catalog reads, creates and edits only within the active organization, and reloads on switch", async ({ page }) => {
  const state = await setupTwoOrganizationMock(page);
  await signIn(page);

  // 1. Reads are filtered by the active organization: Beta's item never appears in Alpha.
  await page.goto("/app/catalog");
  await expect(page.getByText("Alpha Widget")).toBeVisible();
  await expect(page.getByText("Beta Gadget")).toHaveCount(0);
  const itemReads = state.requests.filter((r) => r.table === "items" && r.method === "GET");
  expect(itemReads.length).toBeGreaterThan(0);
  for (const read of itemReads) expect(read.url).toContain(`organization_id=eq.${ORG_ALPHA}`);

  // 2. Create: the payload carries the active organization, a real UUID and database column names.
  await page.getByRole("button", { name: "New Item" }).first().click();
  await page.locator('input[name="name"]').fill("Alpha Bracket");
  await page.locator('input[name="sku"]').fill("ALPHA-002");
  await page.getByRole("button", { name: /create|save/i }).first().click();
  await expect(page.getByText("Item created")).toBeVisible();

  const insert = state.requests.find((r) => r.table === "items" && r.method === "POST");
  expect(insert?.body).toMatchObject({ organization_id: ORG_ALPHA, name: "Alpha Bracket", sku: "ALPHA-002", quantity_on_hand: 0 });
  expect(String(insert?.body?.id)).toMatch(UUID_RE);
  expect(Object.keys(insert?.body ?? {}).some((key) => /[A-Z]/.test(key))).toBe(false);
  await expect(page.getByText("Alpha Bracket")).toBeVisible();

  // 3. Edit an item without category/supplier/location: the form submits and sends column names only.
  await page.getByRole("row", { name: /Alpha Widget/ }).getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.locator('input[name="name"]').fill("Alpha Widget v2");
  await page.getByRole("button", { name: /save|update/i }).first().click();
  await expect(page.getByText("Item updated")).toBeVisible();

  const update = state.requests.find((r) => r.table === "items" && r.method === "PATCH");
  expect(update?.url).toContain(`organization_id=eq.${ORG_ALPHA}`);
  expect(update?.body).toMatchObject({ name: "Alpha Widget v2", category_id: null });
  expect(update?.body).not.toHaveProperty("organization_id");
  expect(Object.keys(update?.body ?? {}).some((key) => /[A-Z]/.test(key))).toBe(false);

  // 4. Switching organization reloads tenant data for the new organization only.
  await page.getByTestId("org-switcher").click();
  await page.getByTestId("org-switch-option-beta-logistics").click();
  await expect(page.getByTestId("org-switcher")).toContainText("Beta Logistics");
  await page.goto("/app/catalog");
  await expect(page.getByText("Beta Gadget")).toBeVisible();
  await expect(page.getByText("Alpha Widget v2")).toHaveCount(0);
  await expect(page.getByText("Alpha Bracket")).toHaveCount(0);
  const betaReads = state.requests.filter((r) => r.table === "items" && r.method === "GET" && r.url.includes(ORG_BETA));
  expect(betaReads.length).toBeGreaterThan(0);
});

test("locations are read, created and deleted only within the active organization", async ({ page }) => {
  const state = await setupTwoOrganizationMock(page);
  await signIn(page);

  // 1. Reads are filtered by the active organization (previously: always an empty list in real mode).
  await page.goto("/app/locations");
  await expect(page.getByText("Alpha Main Warehouse")).toBeVisible();
  await expect(page.getByText("Beta Depot")).toHaveCount(0);
  const reads = state.requests.filter((r) => r.table === "locations" && r.method === "GET");
  expect(reads.length).toBeGreaterThan(0);
  for (const read of reads) expect(read.url).toContain(`organization_id=eq.${ORG_ALPHA}`);

  // 2. Create: active organization, UUID id, existing columns only.
  await page.getByRole("button", { name: "New Location" }).click();
  await page.getByLabel("Name").fill("Alpha Overflow");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Location created")).toBeVisible();

  const insert = state.requests.find((r) => r.table === "locations" && r.method === "POST");
  expect(insert?.body).toMatchObject({ organization_id: ORG_ALPHA, name: "Alpha Overflow", type: "warehouse", is_active: true });
  expect(String(insert?.body?.id)).toMatch(UUID_RE);
  expect(insert?.body).not.toHaveProperty("created_at");
  expect(Object.keys(insert?.body ?? {}).some((key) => /[A-Z]/.test(key))).toBe(false);
  await expect(page.getByText("Alpha Overflow")).toBeVisible();

  // 3. Delete is constrained to the active organization.
  const overflowId = String(insert?.body?.id);
  await page.getByRole("treeitem", { name: /Alpha Overflow/ }).getByLabel("Delete location").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/Location "Alpha Overflow" deleted/)).toBeVisible();
  const removal = state.requests.find((r) => r.table === "locations" && r.method === "DELETE");
  expect(removal?.url).toContain(`organization_id=eq.${ORG_ALPHA}`);
  expect(removal?.url).toContain(`id=eq.${overflowId}`);
  await expect(page.getByText("Alpha Overflow")).toHaveCount(0);
});
