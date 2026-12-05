import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://rk-ranjith0143.github.io",
  "http://localhost:5173",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) {
    return new Response("Origin not allowed", { status: 403 });
  }

  const headers = {
    "Access-Control-Allow-Origin": origin ?? "https://rk-ranjith0143.github.io",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (request.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  const respond = (status: number, body: Record<string, string>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...headers, "Content-Type": "application/json" },
    });

  if (request.method !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Sign in as an administrator to create user accounts." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond(500, { error: "The account service is not configured." });
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await callerClient.auth.getUser();
  if (authError || !user) {
    return respond(401, { error: "Your session is invalid. Sign in again." });
  }

  const { data: profile, error: profileError } = await callerClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError || profile?.role !== "admin") {
    return respond(403, { error: "Only administrators can create user accounts." });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(400, { error: "Request body must be valid JSON." });
  }
  if (!isRecord(body)) {
    return respond(400, { error: "Request body must be a JSON object." });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const role = body.role === undefined ? "user" : body.role;
  const responseAccess = role === "admin" ? "all" : (body.responseAccess === undefined ? "own" : body.responseAccess);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return respond(400, { error: "Enter a valid email address." });
  }
  if (role !== "admin" && role !== "user") {
    return respond(400, { error: "Choose a valid account role." });
  }
  if (responseAccess !== "all" && responseAccess !== "own") {
    return respond(400, { error: "Choose a valid response access level." });
  }
  const defaultPassword = Deno.env.get("DEFAULT_USER_PASSWORD");
  if (!defaultPassword || defaultPassword.length < 8) {
    return respond(500, { error: "The default account password is not configured correctly." });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password: defaultPassword,
    email_confirm: true,
  });

  if (createError) {
    return respond(400, { error: createError.message });
  }

  const { error: roleError } = await adminClient
    .from("profiles")
    .update({ role, response_access: responseAccess })
    .eq("id", data.user.id)
    .select("id")
    .single();

  if (roleError) {
    const { error: cleanupError } = await adminClient.auth.admin.deleteUser(data.user.id);
    const message = cleanupError
      ? `The account was created, but its role could not be assigned (${roleError.message}) and cleanup failed (${cleanupError.message}).`
      : `The account could not be assigned the selected role and was removed: ${roleError.message}`;
    return respond(500, { error: message });
  }

  return respond(200, { id: data.user.id, email: data.user.email ?? email });
});
