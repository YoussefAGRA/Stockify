// Edge Function: create an organization invitation and email its link.
//
// The caller's JWT is forwarded to PostgreSQL, so create_organization_invitation
// and revoke_organization_invitation enforce that the caller is an active admin
// of the organization. No service_role key is used.
//
// The raw token exists only in memory and in the email; PostgreSQL stores its
// SHA-256 hash. If the email provider fails, the invitation is revoked and the
// caller receives 502 email_delivery_failed: success is never reported unless
// the provider accepted the message.
//
// Configuration: see supabase/functions/.env.example.

import { createClient } from "npm:@supabase/supabase-js@2.110.3";
import {
  buildInvitationEmail,
  buildInvitationLink,
  generateInvitationToken,
  hashInvitationToken,
  INVITATION_TTL_HOURS,
  isAllowedOrigin,
  mapInvitationRpcError,
  parseAllowedOrigins,
  parseInviteRequest,
  readInviteConfig,
  type InviteErrorCode,
} from "./logic.ts";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

function corsHeaders(origin: string | null, allowedOrigins: string[]): Record<string, string> {
  if (!isAllowedOrigin(origin, allowedOrigins)) return {};
  return {
    "Access-Control-Allow-Origin": origin as string,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function json(status: number, body: Record<string, unknown>, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function fail(status: number, code: InviteErrorCode, cors: Record<string, string>): Response {
  return json(status, { code }, cors);
}

Deno.serve(async (req) => {
  const config = readInviteConfig((name) => Deno.env.get(name));
  const allowedOrigins = config?.allowedOrigins ?? parseAllowedOrigins(Deno.env.get("INVITE_ALLOWED_ORIGINS"));
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin, allowedOrigins);

  if (origin !== null && !isAllowedOrigin(origin, allowedOrigins)) {
    return fail(403, "origin_not_allowed", {});
  }
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return fail(405, "method_not_allowed", cors);

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return fail(401, "unauthenticated", cors);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_request", cors);
  }
  const parsed = parseInviteRequest(body);
  if (!parsed.ok) return fail(400, parsed.code, cors);
  const { organizationId, email, role } = parsed.value;

  // Checked before anything is written: no invitation exists without a way to deliver it.
  if (!config) return fail(503, "email_not_configured", cors);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return fail(500, "internal_error", cors);

  const db = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: userError } = await db.auth.getUser(authorization.slice("Bearer ".length));
  if (userError) return fail(401, "unauthenticated", cors);

  const rawToken = generateInvitationToken();
  const tokenHash = await hashInvitationToken(rawToken);

  const { data: created, error: rpcError } = await db.rpc("create_organization_invitation", {
    p_organization_id: organizationId,
    p_email: email,
    p_role: role,
    p_token_hash: tokenHash,
    p_expires_in_hours: INVITATION_TTL_HOURS,
  });
  if (rpcError) {
    const mapped = mapInvitationRpcError(rpcError);
    return fail(mapped.status, mapped.code, cors);
  }
  const invitation = (Array.isArray(created) ? created[0] : created) as Record<string, unknown> | null;
  if (!invitation || typeof invitation.id !== "string") return fail(500, "internal_error", cors);

  const { data: organization } = await db
    .from("organizations")
    .select("name")
    .eq("id", organizationId)
    .maybeSingle();

  const message = buildInvitationEmail({
    organizationName: typeof organization?.name === "string" ? organization.name : "",
    role,
    link: buildInvitationLink(config.appUrl, rawToken),
    expiresInHours: INVITATION_TTL_HOURS,
  });

  let delivered = false;
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.fromEmail, to: [email], ...message }),
    });
    delivered = response.ok;
    if (!response.ok) console.error(`invite-member: email provider responded ${response.status}`);
  } catch {
    console.error("invite-member: email provider unreachable");
  }

  if (!delivered) {
    const { error: revokeError } = await db.rpc("revoke_organization_invitation", {
      p_invitation_id: invitation.id,
    });
    if (revokeError) {
      console.error(`invite-member: invitation could not be cancelled (${revokeError.code ?? "unknown"})`);
    }
    return fail(502, "email_delivery_failed", cors);
  }

  return json(
    201,
    {
      invitation: {
        id: invitation.id,
        organization_id: invitation.organization_id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expires_at: invitation.expires_at,
        created_at: invitation.created_at,
      },
    },
    cors,
  );
});
