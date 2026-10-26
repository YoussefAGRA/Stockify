import { expect, test, type Page } from "../playwright-fixture";
import { mapItemUpdatesToSupabase, mapMovementFromSupabase } from "../src/lib/repository/mapper";
import { mapStockMovementError, StockMovementError, toRecordStockMovementParams } from "../src/lib/stock-movements";
import { MovementType, type StockMovement } from "../src/types/inventory";

const ORG = "a1a1a1a1-0000-4000-8000-0000000000aa";
const USER_ID = "33333333-cccc-4000-8000-000000000003";
const ITEM_ID = "c1c1c1c1-0000-4000-8000-000000000001";
const LOC_MAIN = "a2a2a2a2-0000-4000-8000-000000000001";

type Row = Record<string, unknown>;

interface MockState {
  quantity: number;
  rpcOutcome: "ok" | "insufficient_stock" | "raw_database_error";
  rpcBodies: Row[];
  itemPatches: Row[];
  movements: Row[];
}

function movement(overrides: Partial<StockMovement>): StockMovement {
  return {
    id: "m-1",
    itemId: ITEM_ID,
    type: MovementType.Received,
    quantity: 5,
    fromLocationId: null,
    toLocationId: null,
    reference: "",
    notes: "",
    performedBy: "",
    createdAt: "2026-10-26T00:00:00.000Z",
    ...overrides,
  };
}

function mockJwt(): string {
  const b64 = (obj: Row) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, email: "max@stock.test", aud: "authenticated", role: "authenticated", iat: now, exp: now + 3600 })}.sig`;
}

async function setupMock(page: Page, role: "manager" | "admin" = "manager"): Promise<MockState> {
  const state: MockState = { quantity: 10, rpcOutcome: "ok", rpcBodies: [], itemPatches: [], movements: [] };
  const user = {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: "max@stock.test",
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
    user_metadata: {},
    app_metadata: { provider: "email", providers: ["email"] },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.route("**/auth/v1/token*", (route) =>
    route.fulfill(json({ access_token: mockJwt(), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user })),
  );
  await page.route("**/auth/v1/user*", (route) => route.fulfill(json(user)));

  const itemRow = () => ({
    id: ITEM_ID, organization_id: ORG, name: "Hex Bolt", sku: "BOLT-1", barcode: null, description: null, image_url: null,
    category_id: null, tags: [], unit_of_measure: "each", quantity_on_hand: state.quantity, reorder_threshold: 2,
    reorder_quantity: 10, preferred_supplier_id: null, cost_per_unit: 1, sale_price: 2, location_id: LOC_MAIN,
    status: "active", custom_fields: {}, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z",
  });

  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/rest/v1/", "");
    const wantsObject = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");

    if (path === "rpc/record_stock_movement") {
      const body = request.postDataJSON() as Row;
      state.rpcBodies.push(body);
      if (state.rpcOutcome === "insufficient_stock") {
        return route.fulfill(json({ code: "23514", message: "insufficient_stock", details: null, hint: null }, 400));
      }
      if (state.rpcOutcome === "raw_database_error") {
        return route.fulfill(json({ code: "XX000", message: "internal: relation detail leaked", details: "secret detail", hint: null }, 500));
      }
      const qty = Number(body.p_quantity);
      const out = body.p_movement_type === "shipped" || body.p_direction === "out";
      state.quantity = out ? state.quantity - qty : state.quantity + qty;
      const row = {
        id: `mov-${state.movements.length + 1}`, organization_id: ORG, item_id: body.p_item_id, quantity: qty,
        direction: out ? "out" : "in", movement_type: body.p_movement_type, reference_note: body.p_reference_note,
        performed_by: USER_ID, from_location_id: null, to_location_id: null, resulting_quantity: state.quantity,
        created_at: new Date().toISOString(),
      };
      state.movements.push(row);
      return route.fulfill(json(row));
    }
    if (path === "organization_members") {
      return route.fulfill(json([{
        id: "member-1", organization_id: ORG, user_id: USER_ID, role, status: "active", invited_by: null,
        joined_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z",
        organizations: { id: ORG, name: "Alpha Corp", slug: "alpha-corp", created_by: USER_ID, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" },
      }]));
    }
    if (path === "profiles") {
      const profile = { id: USER_ID, full_name: "Max Manager", avatar_url: null, active_organization_id: ORG };
      return route.fulfill(json(wantsObject ? profile : [profile]));
    }
    if (path === "items") {
      if (request.method() === "DELETE") {
        // What PostgREST answers when stock_movements still references the item.
        return route.fulfill(json({ code: "23503", message: 'update or delete on table "items" violates foreign key constraint "stock_movements_org_item_fkey" on table "stock_movements"', details: "Key is still referenced", hint: null }, 409));
      }
      if (request.method() === "PATCH") {
        state.itemPatches.push(request.postDataJSON() as Row);
        const row = { ...itemRow(), ...(request.postDataJSON() as Row) };
        return route.fulfill(json(wantsObject ? row : [row]));
      }
      return route.fulfill(json([itemRow()]));
    }
    if (path === "locations") {
      return route.fulfill(json([{ id: LOC_MAIN, organization_id: ORG, name: "Main", parent_id: null, type: "warehouse", address: null, is_active: true, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" }]));
    }
    if (path === "stock_movements") return route.fulfill(json(state.movements));
    return route.fulfill(json([]));
  });

  return state;
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.locator("#email").fill("max@stock.test");
  await page.locator("#password").fill("Password123!");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/app\/dashboard$/, { timeout: 20_000 });
}

async function openShipmentForm(page: Page, quantity: string) {
  await page.goto("/app/movements");
  await page.getByRole("button", { name: "Log Movement" }).first().click();
  await page.getByRole("combobox").filter({ hasText: "Select item" }).click();
  await page.getByRole("option", { name: /Hex Bolt/ }).click();
  await page.getByRole("combobox").filter({ hasText: "Received" }).click();
  await page.getByRole("option", { name: "Shipped" }).click();
  await page.getByPlaceholder("Enter quantity").fill(quantity);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stockify-lang", "en");
    localStorage.setItem("stackwise-onboarding-complete-dashboard", "true");
  });
});

test("unit contract: movement parameters, signs, errors and item updates without quantity", () => {
  expect(toRecordStockMovementParams(ORG, movement({ type: MovementType.Received, quantity: 5, reference: "PO-1", notes: "PO-1" }))).toEqual({
    p_organization_id: ORG, p_item_id: ITEM_ID, p_movement_type: "received", p_quantity: 5, p_direction: null,
    p_from_location_id: null, p_to_location_id: null, p_reference_note: "PO-1",
  });
  expect(toRecordStockMovementParams(ORG, movement({ type: MovementType.Shipped, quantity: -4 }))).toMatchObject({ p_quantity: 4, p_direction: null });
  expect(toRecordStockMovementParams(ORG, movement({ type: MovementType.Adjusted, quantity: -3, reference: "damaged" }))).toMatchObject({ p_quantity: 3, p_direction: "out", p_reference_note: "damaged" });
  expect(toRecordStockMovementParams(ORG, movement({ type: MovementType.Adjusted, quantity: 2, reference: "count", notes: "extra" }))).toMatchObject({ p_direction: "in", p_reference_note: "count — extra" });
  expect(toRecordStockMovementParams(ORG, movement({ type: MovementType.Transferred, quantity: 4, fromLocationId: "a", toLocationId: "b" }))).toMatchObject({ p_quantity: 4, p_from_location_id: "a", p_to_location_id: "b" });
  expect(toRecordStockMovementParams(ORG, movement({ type: MovementType.Received, fromLocationId: "a", toLocationId: "b" }))).toMatchObject({ p_from_location_id: null, p_to_location_id: null });
  expect(() => toRecordStockMovementParams(ORG, movement({ quantity: 0 }))).toThrow(StockMovementError);
  expect(() => toRecordStockMovementParams(ORG, movement({ quantity: 1.5 }))).toThrow(StockMovementError);

  const base = { id: "x", organization_id: ORG, item_id: ITEM_ID, quantity: 4, reference_note: "r", performed_by: null, from_location_id: null, to_location_id: null, resulting_quantity: 6, created_at: "t" };
  expect(mapMovementFromSupabase({ ...base, direction: "out", movement_type: "shipped" }).quantity).toBe(-4);
  expect(mapMovementFromSupabase({ ...base, direction: "in", movement_type: "received" }).quantity).toBe(4);
  expect(mapMovementFromSupabase({ ...base, direction: "in", movement_type: "received" }).reference).toBe("r");

  expect(mapStockMovementError({ code: "23514", message: "insufficient_stock" }).code).toBe("insufficient_stock");
  expect(mapStockMovementError({ code: "42501", message: "forbidden_not_org_manager" }).code).toBe("forbidden");
  expect(mapStockMovementError({ code: "P0002", message: "item_not_found" }).code).toBe("item_not_found");
  const unknown = mapStockMovementError({ code: "XX000", message: "internal: relation detail leaked" });
  expect(unknown.code).toBe("unknown");
  expect(unknown.message).not.toContain("relation");

  expect(mapItemUpdatesToSupabase({ currentStock: 999 })).toEqual({});
  expect(mapItemUpdatesToSupabase({ currentStock: 999, name: "Bolt" })).toEqual({ name: "Bolt" });
});

test("a shipment goes through the RPC; server refusals show an error and never a success", async ({ page }) => {
  const state = await setupMock(page);
  await signIn(page);

  await openShipmentForm(page, "4");
  await page.getByRole("button", { name: "Save Movement" }).click();
  await expect(page.getByText(/Movement logged: −4 Hex Bolt/)).toBeVisible();
  expect(state.rpcBodies[0]).toEqual({
    p_organization_id: ORG, p_item_id: ITEM_ID, p_movement_type: "shipped", p_quantity: 4, p_direction: null,
    p_from_location_id: null, p_to_location_id: null, p_reference_note: null,
  });
  expect(Object.keys(state.rpcBodies[0])).not.toContain("p_resulting_quantity");
  await expect(page.getByRole("row", { name: /Hex Bolt/ }).first()).toBeVisible();

  // The client still shows 6 in stock, but the server refuses (another user shipped meanwhile).
  state.rpcOutcome = "insufficient_stock";
  await openShipmentForm(page, "5");
  await page.getByRole("button", { name: "Save Movement" }).click();
  await expect(page.getByText("Not enough stock for this movement. Nothing was changed.")).toBeVisible();
  await expect(page.getByText(/Movement logged: −5/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save Movement" })).toBeVisible();
  await expect(page.getByPlaceholder("Enter quantity")).toHaveValue("5");

  state.rpcOutcome = "raw_database_error";
  await page.getByRole("button", { name: "Save Movement" }).click();
  await expect(page.getByText("The movement could not be recorded. Nothing was changed.")).toBeVisible();
  await expect(page.getByText(/relation detail leaked|secret detail/)).toHaveCount(0);
  expect(state.rpcBodies).toHaveLength(3);
});

test("editing an item never sends the quantity and shows it read-only", async ({ page }) => {
  const state = await setupMock(page);
  await signIn(page);

  await page.goto("/app/catalog");
  await page.getByRole("row", { name: /Hex Bolt/ }).getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(page.locator("#item-current-stock")).toHaveAttribute("readonly", "");
  await expect(page.getByText("Record a stock movement to change the quantity.")).toBeVisible();
  await page.locator('input[name="name"]').fill("Hex Bolt M8");
  await page.getByRole("button", { name: /save|update/i }).first().click();
  await expect(page.getByText("Item updated")).toBeVisible();

  expect(state.itemPatches).toHaveLength(1);
  expect(state.itemPatches[0]).toMatchObject({ name: "Hex Bolt M8" });
  expect(state.itemPatches[0]).not.toHaveProperty("quantity_on_hand");
});

test("deleting an item with stock history is refused with a clear message", async ({ page }) => {
  await setupMock(page, "admin");
  await signIn(page);

  await page.goto("/app/catalog");
  await page.getByRole("row", { name: /Hex Bolt/ }).getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

  await expect(page.getByText("This item has stock movement history and cannot be deleted. Archive it instead.")).toBeVisible();
  await expect(page.getByText(/foreign key|stock_movements_org_item_fkey/)).toHaveCount(0);
  await expect(page.getByText("Hex Bolt deleted")).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Hex Bolt/ })).toBeVisible();
});
