// "push": the notices that pop up on the phone (Web Push), free and without other companies' accounts.
//   GET  → the public key the apps need to turn notices on (made here the first time; the private half stays in Vault).
//   POST → only the database calls it (header x-push-secret, checked by push_targets). It asks the database who should
//          hear about one new notice and sends it, encrypted for each phone (RFC 8291), signed with our key (RFC 8292).
// The text on the locked screen is only the title of the notice, never details, amounts or reasons.
// The same file runs in the Secretaría and the Finance projects.
import { createClient } from "npm:@supabase/supabase-js@2";
import { b64u, sendPush } from "./webpush.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "GET, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type Keys = { public: string; private: JsonWebKey };
let cached: Keys | null = null;
async function keys(): Promise<Keys> {
  if (cached) return cached;
  let { data, error } = await db.rpc("push_keys");
  if (error) throw error;
  if (!data) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const made = { public: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), private: await crypto.subtle.exportKey("jwk", pair.privateKey) };
    ({ data, error } = await db.rpc("push_keys", { p_new: made }));   // keeps the first one if two calls race
    if (error) throw error;
  }
  return cached = data as Keys;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    if (req.method === "GET") return json({ key: (await keys()).public });
    if (req.method !== "POST") return json({ error: "Not allowed" }, 405);
    const secret = req.headers.get("x-push-secret") || "";
    if (secret.length < 32) return json({ error: "Not allowed" }, 401);
    const { source, id, actor } = await req.json();
    const { data: rows, error } = await db.rpc("push_targets", { p_secret: secret, p_source: source, p_id: id, p_actor: actor || null });
    if (error) return json({ error: "Not allowed" }, 401);
    const k = await keys(), gone: string[] = [];
    let sent = 0;
    const one = async (r: Record<string, string>) => {
      try {
        const status = await sendPush(r, JSON.stringify({ title: r.title, body: r.body, link: r.link, tag: r.tag }), k);
        if (status === 404 || status === 410) gone.push(r.endpoint);
        else if (status >= 200 && status < 300) sent++;
        else console.error("push service answered", status, new URL(r.endpoint).host);
      } catch (e) { console.error("push failed", (e as Error).message); }
    };
    const list = rows || [];
    for (let i = 0; i < list.length; i += 40) await Promise.all(list.slice(i, i + 40).map(one));
    if (gone.length) await db.rpc("push_gone", { p_endpoints: gone });
    return json({ targets: list.length, sent, gone: gone.length });
  } catch (e) { console.error(e); return json({ error: "Error" }, 500); }
});
