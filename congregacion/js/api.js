// Every call runs as the signed-in person, so the database decides what comes back. Members never read tables
// directly: only the cg_* functions, which return what a member may see.
// Practice mode: sample data in this tab only (./practice-db.js); nothing reaches the real database.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "../../js/config.js";

const QS = new URLSearchParams(location.search);
const KEY = "iddi.cg.practice";
export const PRACTICE = (() => { try { const on = QS.has("practica") || sessionStorage.getItem(KEY) === "1"; if (on) sessionStorage.setItem(KEY, "1"); return on; } catch (e) { return QS.has("practica"); } })();
export const practiceRole = () => QS.get("role") || "member";
const here = () => location.pathname.replace(/index\.html$/, "");
export function startPractice(role = "member") { try { sessionStorage.setItem(KEY, "1"); } catch (e) { /* ignore */ } location.href = here() + "?practica=1&role=" + role + "#/inicio"; }
export function leavePractice() { try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ } location.href = here(); }
if (PRACTICE) window.__PRACTICE = true;
const { createClient } = await import(PRACTICE ? "./practice-db.js" : SUPABASE_JS);

// Its own saved session, separate from Secretaría's on the same site.
export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "iddi-congregacion-auth" },
});

const must = ({ data, error }) => { if (error) throw error; return data; };
const rpc = async (fn, args) => must(await sb.rpc(fn, args));

export const auth = {
  session: async () => must(await sb.auth.getSession()).session,
  onChange: (cb) => sb.auth.onAuthStateChange((event, session) => cb(event, session)),
  // A code by email. The database refuses any email that is not on an active member's record.
  sendCode: async (email) => must(await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })),
  verifyCode: async (email, token) => must(await sb.auth.verifyOtp({ email, token, type: "email" })),
  google: () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + here(), queryParams: { prompt: "select_account" } } }),
  signOut: () => (PRACTICE ? leavePractice() : sb.auth.signOut()),
};

// ---- member ----
export const context = () => rpc("cg_context");
export const me = () => rpc("cg_me");
export const announcements = () => rpc("cg_announcements");
export const prayerSubmit = (body, onlyEncargado) => rpc("cg_prayer_submit", { p_body: body, p_only_encargado: !!onlyEncargado });
export const myPrayers = () => rpc("cg_my_prayers");
export const prayerAnswered = (id, testimony) => rpc("cg_prayer_answered", { p_id: id, p_testimony: testimony || null });
export const correctionSubmit = (message) => rpc("cg_correction_submit", { p_message: message });
export const myCorrections = () => rpc("cg_my_corrections");
export const setMyPreferences = (language, appearance, accent) => rpc("set_my_preferences", { p_language: language, p_appearance: appearance, p_accent: accent });

// parts of a service I am asked to take (from a sociedad's schedule)
export const myDuties = () => rpc("my_duties");
export const dutyAnswer = (id, accept, note) => rpc("preaching_answer", { p_id: id, p_accept: accept, p_note: note || null });

// ---- administrators ----
export const adminCounts = () => rpc("cg_admin_counts");
export const churches = () => rpc("cg_churches");
export const directory = (scope, subtype) => rpc("cg_directory", { p_scope: scope || null, p_subtype: subtype || null });
export const members = (org, society) => rpc("cg_members", { p_org: org, p_society: society || null });
export const personHistory = (id) => rpc("cg_person_history", { p_person: id });
export const levelSummary = (org) => rpc("cg_level_summary", { p_org: org });
export const annList = () => rpc("cg_ann_list");
export const annSave = (p) => rpc("cg_ann_save", { p });
export const annSubmit = (id) => rpc("cg_ann_submit", { p_id: id });
export const annApprove = (id) => rpc("cg_ann_approve", { p_id: id });
export const annReject = (id, reason) => rpc("cg_ann_reject", { p_id: id, p_reason: reason });
export const annWithdraw = (id, reason) => rpc("cg_ann_withdraw", { p_id: id, p_reason: reason });
export const prayerInbox = () => rpc("cg_prayer_inbox");
export const prayerMark = (id, status, note) => rpc("cg_prayer_mark", { p_id: id, p_status: status, p_note: note || null });
export const correctionInbox = () => rpc("cg_correction_inbox");
export const correctionMark = (id, status, note) => rpc("cg_correction_mark", { p_id: id, p_status: status, p_note: note || null });
