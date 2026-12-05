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
  const respond = (status: number, body: Record<string, string>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...headers, "Content-Type": "application/json" },
    });

  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Sign in as an administrator to manage accounts." });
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
  const { data: { user: caller }, error: authError } = await callerClient.auth.getUser();
  if (authError || !caller) return respond(401, { error: "Your session is invalid. Sign in again." });

  const { data: callerProfile, error: callerProfileError } = await callerClient
    .from("profiles")
    .select("role")
    .eq("id", caller.id)
    .single();
  if (callerProfileError || !callerProfile || callerProfile.role !== "admin") {
    return respond(403, { error: "Only administrators can manage user accounts." });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(400, { error: "Request body must be valid JSON." });
  }
  if (!isRecord(body)) return respond(400, { error: "Request body must be a JSON object." });

  const userId = typeof body.userId === "string" ? body.userId : "";
  const action = body.action;
  if (!userId) return respond(400, { error: "Choose a user account." });
  if (action !== "update" && action !== "delete" && action !== "reset-password") {
    return respond(400, { error: "Choose a valid account action." });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: target, error: targetError } = await adminClient
    .from("profiles")
    .select("id,email,role")
    .eq("id", userId)
    .maybeSingle();
  if (targetError) return respond(500, { error: targetError.message });
  if (!target) return respond(404, { error: "That user account no longer exists." });

  if (action === "reset-password") {
    const defaultPassword = Deno.env.get("DEFAULT_USER_PASSWORD");
    if (!defaultPassword || defaultPassword.length < 8) {
      return respond(500, { error: "The default account password is not configured correctly." });
    }
    const { error: passwordError } = await adminClient.auth.admin.updateUserById(userId, {
      password: defaultPassword,
    });
    if (passwordError) return respond(400, { error: passwordError.message });
    return respond(200, { message: "Password reset successfully." });
  }

  if (action === "delete") {
    if (userId === caller.id) {
      return respond(400, { error: "You cannot delete the account you are signed in with." });
    }
    if (target.role === "admin") {
      const { count, error: countError } = await adminClient
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "admin");
      if (countError) return respond(500, { error: countError.message });
      if ((count ?? 0) <= 1) return respond(400, { error: "The last administrator account cannot be deleted." });
    }
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteError) return respond(400, { error: deleteError.message });
    return respond(200, { message: "User account deleted." });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const role = body.role;
  const responseAccess = role === "admin" ? "all" : body.responseAccess;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return respond(400, { error: "Enter a valid email address." });
  }
  if (role !== "admin" && role !== "user") {
    return respond(400, { error: "Choose a valid account role." });
  }
  if (responseAccess !== "all" && responseAccess !== "own") {
    return respond(400, { error: "Choose a valid response access level." });
  }
  if (userId === caller.id && role !== "admin") {
    return respond(400, { error: "You cannot remove your own administrator role." });
  }
  if (target.role === "admin" && role === "user") {
    const { count, error: countError } = await adminClient
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin");
    if (countError) return respond(500, { error: countError.message });
    if ((count ?? 0) <= 1) return respond(400, { error: "The last administrator account cannot be changed to a team member." });
  }

  const { data: authTarget, error: authTargetError } = await adminClient.auth.admin.getUserById(userId);
  if (authTargetError || !authTarget.user) {
    return respond(404, { error: authTargetError?.message ?? "That user account no longer exists." });
  }
  const oldAuthEmail = authTarget.user.email ?? target.email;
  const emailChanged = email !== oldAuthEmail;
  if (emailChanged) {
    const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(userId, {
      email,
      email_confirm: true,
    });
    if (authUpdateError) return respond(400, { error: authUpdateError.message });
  }

  const { error: profileUpdateError } = await adminClient
    .from("profiles")
    .update({ email, role, response_access: responseAccess })
    .eq("id", userId)
    .select("id")
    .single();
  if (profileUpdateError) {
    if (emailChanged) {
      const { error: rollbackError } = await adminClient.auth.admin.updateUserById(userId, {
        email: oldAuthEmail,
        email_confirm: true,
      });
      if (rollbackError) {
        return respond(500, {
          error: `Profile update failed (${profileUpdateError.message}), and restoring the authentication email also failed (${rollbackError.message}).`,
        });
      }
    }
    return respond(500, { error: `User details could not be saved: ${profileUpdateError.message}` });
  }

  return respond(200, { message: "User details updated." });
});
