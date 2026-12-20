// Obreros IDDI: every call runs as the signed-in obrero, so the database decides what comes back (his own record,
// his preaching, his requests, the obreros directory, the library of his zone and country).
// Practice mode: sample data in this tab only (./practice-db.js); nothing reaches the real database.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "../../js/config.js";

const QS = new URLSearchParams(location.search);
const KEY = "iddi.ob.practice";
export const PRACTICE = (() => { try { const on = QS.has("practica") || sessionStorage.getItem(KEY) === "1"; if (on) sessionStorage.setItem(KEY, "1"); return on; } catch (e) { return QS.has("practica"); } })();
export const practiceRole = () => QS.get("role") || "obrero";
const here = () => location.pathname.replace(/index\.html$/, "");
export function startPractice(role = "obrero") { try { sessionStorage.setItem(KEY, "1"); } catch (e) { /* ignore */ } location.href = here() + "?practica=1&role=" + role + "#/inicio"; }
export function leavePractice() { try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ } location.href = here(); }
if (PRACTICE) window.__PRACTICE = true;
const { createClient } = await import(PRACTICE ? "./practice-db.js" : SUPABASE_JS);

// Its own saved session, separate from Secretaría's and Congregación's on the same site.
export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "iddi-obreros-auth" },
});

const must = ({ data, error }) => { if (error) throw error; return data; };
const rpc = async (fn, args) => must(await sb.rpc(fn, args));

export const auth = {
  session: async () => must(await sb.auth.getSession()).session,
  onChange: (cb) => sb.auth.onAuthStateChange((event, session) => cb(event, session)),
  // Obreros sign in with their church Google account only.
  google: () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + here(), queryParams: { prompt: "select_account" } } }),
  signOut: () => (PRACTICE ? leavePractice() : sb.auth.signOut()),
};

// ---- the obrero ----
export const home = () => rpc("obrero_home");
export const myFile = (person) => rpc("obrero_file", { p_person: person });
export const setMyPreferences = (language, appearance) => rpc("set_my_preferences", { p_language: language, p_appearance: appearance, p_accent: null });
export const noticesRead = () => rpc("my_notices_read");

// ---- preaching (the same calendar Secretaría schedules from) ----
export const preachingAnswer = (id, accept, note) => rpc("preaching_answer", { p_id: id, p_accept: accept, p_note: note || null });
export const myPreaching = () => rpc("my_preaching");
export const unavailableAdd = (from, to, note) => rpc("unavailable_add", { p_from: from, p_to: to, p_note: note || null });
export const unavailableRemove = (id) => rpc("unavailable_remove", { p_id: id });
// Google Calendar: a confirmed preaching goes on his own church calendar with reminders 1 week and 3 days before.
export const calendarMine = () => rpc("calendar_mine", { p_kind: "preaching" });
export async function calendarSync(id, remove = false) {
  if (PRACTICE) return rpc("practice_calendar", { id, remove });
  const r = await fetch(`${SUPABASE_URL}/functions/v1/calendar`, { method: "POST", headers: { ...(await driveHeaders()), "Content-Type": "application/json" }, body: JSON.stringify({ kind: "preaching", id, remove }) });
  let j = {}; try { j = await r.json(); } catch (e) { /* not JSON */ }
  return j; // { status: "ok" | "removed" | "error", note?, link? }
}

// ---- requests ----
export const churches = () => rpc("churches_list");
export const salidaCreate = (kind, from, to, destination, visiting, note) =>
  rpc("salida_create", { p_kind: kind, p_from: from, p_to: to, p_destination: destination || null, p_visiting: visiting || null, p_note: note || null });
export const salidaCancel = (id) => rpc("salida_cancel", { p_id: id });
export const moveRequest = (person, to, reason) => rpc("move_request", { p_person: person, p_to: to, p_reason: reason || null });

// ---- directory and library ----
export const directory = () => rpc("obreros_directory", { p_scope: null });
export const suspensionLetters = () => rpc("suspension_letters");
export const library = (category, q) => rpc("obrero_library", { p_category: category || null, p_q: q || null });

// ---- documents: saved in the church's Google Shared drive; the Secretario local approves each one ----
const DRIVE_FN = `${SUPABASE_URL}/functions/v1/drive`;
async function driveHeaders() {
  const s = await auth.session();
  if (!s) throw new Error("Not allowed");
  return { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY };
}
const safeName = (n) => n.normalize("NFC").replace(/[\\/:*?"<>|#%]+/g, "-").slice(0, 120);
export async function documentUpload(person, file, docType) {
  if (PRACTICE) return rpc("practice_upload", { name: file.name, size: file.size, doc_type: docType });
  const form = new FormData();
  form.append("purpose", "person_document"); form.append("person", person); form.append("file", file, safeName(file.name));
  const r = await fetch(`${DRIVE_FN}?action=upload`, { method: "POST", body: form, headers: await driveHeaders() });
  if (!r.ok) { let m = "Upload failed"; try { m = (await r.json()).error || m; } catch (e) { /* not JSON */ } throw new Error(m); }
  const id = (await r.json()).file_id;
  await rpc("document_set_type", { p_file: id, p_type: docType });
  return id;
}
export async function fileUrl(id) {
  if (PRACTICE) return "";
  const r = await fetch(`${DRIVE_FN}?action=open&id=${encodeURIComponent(id)}`, { headers: await driveHeaders() });
  if (!r.ok) throw new Error("Not found");
  return URL.createObjectURL(await r.blob());
}
