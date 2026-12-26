// Every call runs as the signed-in person; the database decides what comes back. Practice mode stays in this tab.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "../../js/config.js";
const QS = new URLSearchParams(location.search), KEY = "iddi.ac.practice";
export const PRACTICE = (() => { try { const on = QS.has("practica") || sessionStorage.getItem(KEY) === "1"; if (on) sessionStorage.setItem(KEY, "1"); return on; } catch (e) { return QS.has("practica"); } })();
const here = () => location.pathname.replace(/index\.html$/, "");
export const practiceRole = () => QS.get("role") || "nuevo";
export function startPractice(role = "nuevo") { location.href = here() + "?practica=1&role=" + role; }
export function leavePractice() { try { sessionStorage.removeItem(KEY); sessionStorage.removeItem("iddi.ac.db"); } catch (e) { /* ignore */ } location.href = here(); }
const { createClient } = await import(PRACTICE ? "./practice-db.js" : SUPABASE_JS);
const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "iddi-academia-auth" } });
const must = ({ data, error }) => { if (error) throw error; return data; };
export const rpc = async (fn, args) => must(await sb.rpc("ac_" + fn, args));
export const auth = {
  session: async () => must(await sb.auth.getSession()).session, onChange: (cb) => sb.auth.onAuthStateChange(cb),
  google: () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + here(), queryParams: { prompt: "select_account" } } }),
  signOut: () => (PRACTICE ? leavePractice() : sb.auth.signOut()),
};
const FN = `${SUPABASE_URL}/functions/v1/drive?app=academia&action=`;
const files = new Map();
async function call(path, init = {}) {
  const s = await auth.session(); if (!s) throw new Error("Not allowed");
  const r = await fetch(FN + path, { ...init, headers: { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY } });
  if (!r.ok) { let m = "Upload failed"; try { m = (await r.json()).error || m; } catch (e) { /* not JSON */ } throw new Error(m); }
  return r;
}
// The kind of file is read from its first bytes, not from its name.
export async function realType(f) {
  const b = new Uint8Array(await f.slice(0, 8).arrayBuffer()), h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return h.startsWith("25504446") ? "application/pdf" : h.startsWith("ffd8ff") ? "image/jpeg" : h.startsWith("89504e470d0a1a0a") ? "image/png" : null;
}
// Photos are drawn again before sending: anything hidden inside (and the place where it was taken) is left out.
async function clean(f, type) {
  if (type === "application/pdf") return new File([f], f.name.replace(/\.[^.]*$/, "") + ".pdf", { type });
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => { throw new Error("PDF, JPG or PNG"); });
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.88)); return new File([blob], f.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
}
export async function upload(kind, file, statement) {
  const type = await realType(file); if (!type) throw new Error("Use a PDF, JPG or PNG file");
  const f = await clean(file, type); if (f.size > 10485760) throw new Error("The file must be under 10 MB");
  const purpose = kind + (statement ? ":declaracion" : "");
  if (PRACTICE) { const b = await rpc("file_begin", { p_purpose: purpose, p_name: f.name, p_mime: f.type, p_size: f.size }); await rpc("file_finish", { p_file: b.file_id }); files.set(b.file_id, f); return; }
  const fd = new FormData(); fd.set("purpose", purpose); fd.set("file", f); await call("upload", { method: "POST", body: fd });
}
export async function openDoc(id) {
  if (PRACTICE) return files.get(id) || new Blob([`<p style="font:20px sans-serif">Documento de ejemplo</p>`], { type: "text/html" });
  return (await call("open&id=" + encodeURIComponent(id))).blob();
}
