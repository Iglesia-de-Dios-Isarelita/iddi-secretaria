// "calendar": puts a confirmed preaching or a meeting on the signed-in person's own church Google Calendar, with
// reminders one week and three days before, or takes it off. It only ever writes the caller's own calendar: the robot
// account acts as that person (domain-wide delegation, scope calendar.events, allowed once by each Workspace's
// administrator). The database decides what the person may add (calendar_payload) and remembers the event.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = ["https://iddi-secretaria.vercel.app", "https://iddi-obreros.vercel.app", "https://iddi-congregacion.vercel.app", "http://localhost:8080"];
const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const ZONE = "America/Los_Angeles"; // the time the church wrote; Google shows it in each person's own time zone

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = ""; bytes.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
// A Google token that acts as one person (sub), only for calendar events.
async function tokenFor(email: string): Promise<string> {
  const raw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT");
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT is not set");
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, sub: email, scope: "https://www.googleapis.com/auth/calendar.events", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }) });
  const j = await r.json();
  // unauthorized_client: the Workspace administrator has not allowed the robot to use calendars yet
  if (!r.ok) throw Object.assign(new Error(j.error === "unauthorized_client" ? "not_authorized" : "Google: " + (j.error_description || j.error)), { code: j.error });
  return j.access_token;
}
const pad = (n: number) => String(n).padStart(2, "0");
function event(p: Record<string, any>) {
  const time = (p.time || "").slice(0, 5);
  const ev: Record<string, unknown> = { summary: p.title, location: p.place || undefined, description: p.notes || undefined,
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 7 * 24 * 60 }, { method: "popup", minutes: 3 * 24 * 60 }, { method: "email", minutes: 7 * 24 * 60 }] },
    source: { title: "IDDI Secretaría", url: "https://iddi-secretaria.vercel.app" } };
  if (time) {
    const [h, m] = time.split(":").map(Number), end = h * 60 + m + (p.minutes || 90);
    ev.start = { dateTime: `${p.date}T${time}:00`, timeZone: ZONE };
    ev.end = { dateTime: `${p.date}T${pad(Math.min(23, Math.floor(end / 60)))}:${pad(end >= 24 * 60 ? 59 : end % 60)}:00`, timeZone: ZONE };
  } else {
    const d = new Date(p.date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1);
    ev.start = { date: p.date }; ev.end = { date: d.toISOString().slice(0, 10) };
  }
  const freq = { weekly: "WEEKLY", biweekly: "WEEKLY;INTERVAL=2", monthly: "MONTHLY" }[p.repeat as string];
  if (freq) ev.recurrence = [`RRULE:FREQ=${freq}${p.until ? ";UNTIL=" + String(p.until).replace(/-/g, "") + "T235959Z" : ""}`];
  return ev;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "Not allowed" }, 405);
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json(req, { error: "Not allowed" }, 401);
  const apikey = req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser();
  const email = u?.user?.email?.toLowerCase();
  if (!email) return json(req, { error: "Not allowed" }, 401);
  let body: { kind?: string; id?: string; remove?: boolean } = {};
  try { body = await req.json(); } catch { /* checked below */ }
  const { data: p, error } = await db.rpc("calendar_payload", { p_kind: body.kind, p_id: body.id });
  if (error || !p) return json(req, { error: error?.message || "Not allowed" }, 403);
  const mark = (event: string | null, status: string, note: string | null) => db.rpc("calendar_sync_mark", { p_kind: body.kind, p_id: body.id, p_event: event, p_status: status, p_note: note });
  try {
    const tok = await tokenFor(email);
    const h = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" };
    // cancelled, declined or asked to remove: take it off the calendar
    if (body.remove || !p.active) {
      if (p.event_id) { const r = await fetch(`${CAL}/${encodeURIComponent(p.event_id)}`, { method: "DELETE", headers: h }); if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error("Google " + r.status); }
      await mark(null, "removed", null);
      return json(req, { status: "removed" });
    }
    let r = p.event_id ? await fetch(`${CAL}/${encodeURIComponent(p.event_id)}`, { method: "PUT", headers: h, body: JSON.stringify(event(p)) }) : null;
    if (!r || r.status === 404 || r.status === 410) r = await fetch(CAL, { method: "POST", headers: h, body: JSON.stringify(event(p)) });
    const j = await r.json();
    if (!r.ok) throw new Error("Google " + r.status + ": " + (j.error?.message || ""));
    await mark(j.id, "ok", null);
    return json(req, { status: "ok", link: j.htmlLink });
  } catch (e) {
    const msg = (e as Error).message;
    await mark(null, "error", msg.slice(0, 300));
    return json(req, { status: "error", note: msg }, msg === "not_authorized" ? 200 : 502);
  }
});
