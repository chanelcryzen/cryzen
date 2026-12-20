import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken } from "npm:livekit-server-sdk@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "Authentication required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  const apiKey = Deno.env.get("LIVEKIT_API_KEY");
  const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!supabaseUrl || !anonKey || !livekitUrl || !apiKey || !apiSecret) {
    return json({ error: "LiveKit service is not configured" }, 503);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: "Invalid session" }, 401);

  const { data: profile } = await supabase.from("profiles").select("status,role,full_name")
    .eq("id", userData.user.id).maybeSingle();
  if (!profile || (profile.status !== "approved" && profile.role !== "admin")) {
    return json({ error: "Approved membership required" }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const groupId = typeof body.groupId === "string" ? body.groupId : "";
  if (!groupId) return json({ error: "groupId is required" }, 400);
  const { data: membership } = await supabase.from("group_members").select("group_id")
    .eq("group_id", groupId).eq("user_id", userData.user.id).maybeSingle();
  if (!membership) return json({ error: "You are not a member of this group" }, 403);

  const roomName = "cryzen-group-" + groupId;
  const token = new AccessToken(apiKey, apiSecret, {
    identity: userData.user.id,
    name: profile.full_name || userData.user.email || "CRYZEN member",
    ttl: "1h",
  });
  token.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });
  return json({ url: livekitUrl, token: await token.toJwt(), roomName });
});
