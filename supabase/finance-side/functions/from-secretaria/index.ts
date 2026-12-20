// Finance's "from-secretaria": a Tesorero named in Secretaría asks for Finance access.
// It does not trust the browser: it asks Secretaría's database, with the person's own Secretaría sign-in, whether
// this person may send this request (finance_link_payload), and only then leaves a pending access in Finance
// (secretaria_tesorero_request), which Finance's administrator approves. Deployed with verify_jwt off, because the
// sign-in it carries is Secretaría's, not Finance's.
const SECRETARIA_URL = "https://djtxsjqjlbkadkixdulg.supabase.co";
const SECRETARIA_KEY = "sb_publishable_FwEYkQTgpcgzwzSE5np5JA_wa7ZkFs-"; // Secretaría's public key (safe to publish)
const ORIGINS = ["https://iddi-secretaria.vercel.app", "http://localhost:8080"];

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "Not allowed" }, 405);
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return json(req, { error: "Not allowed" }, 401);
  let position = "";
  try { position = String((await req.json()).position_id || ""); } catch { /* handled below */ }
  if (!/^[0-9a-f-]{36}$/i.test(position)) return json(req, { error: "Not allowed" }, 400);

  // 1. Secretaría confirms, as this person, that the Tesorero exists and that they manage that church.
  const s = await fetch(`${SECRETARIA_URL}/rest/v1/rpc/finance_link_payload`, {
    method: "POST", headers: { apikey: SECRETARIA_KEY, Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ p_position: position }) });
  const payload = await s.json().catch(() => ({}));
  if (!s.ok) return json(req, { error: payload.message || "Not allowed" }, 403);

  // 2. Finance leaves the pending access (Finance's own service key never leaves this function).
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const f = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/secretaria_tesorero_request`, {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ p: payload }) });
  const out = await f.json().catch(() => ({}));
  if (!f.ok) return json(req, { status: "error", note: "Finanzas no respondió" }, 502);
  return json(req, out);
});
