import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "./config.js";
import { safeFileName } from "./util.js";

// Every call goes through the signed-in person's session, so the database rules decide what comes back
// and what can be saved. Nothing here is trusted to enforce permissions.
const { createClient } = await import(SUPABASE_JS);

export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const must = ({ data, error }) => { if (error) throw error; return data; };
const rpc = async (fn, args) => must(await sb.rpc(fn, args));

export const auth = {
  session: async () => must(await sb.auth.getSession()).session,
  onChange: (cb) => sb.auth.onAuthStateChange((event, session) => cb(event, session)),
  signIn: () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + (location.pathname === "/" ? "" : location.pathname), queryParams: { prompt: "select_account" } } }),
  signOut: () => sb.auth.signOut(),
};

// ---- who is signed in, and the church structure ----
export const context = () => rpc("app_context");
export const orgTree = () => rpc("org_tree");
export const orgSave = (p) => rpc("org_save", { p });
export const notifications = async () => must(await sb.from("notifications").select("id,organization_id,title,body,created_at").order("created_at", { ascending: false }).limit(20));

// ---- people ----
const PERSON_LIST = "id,church_id,first_name,last_name,sex,birth_date,phone,email,status,family_id,family_role,photo_path";
export async function people(churchId) {
  return must(await sb.from("people").select(PERSON_LIST).eq("church_id", churchId).order("last_name").order("first_name"));
}
export async function peopleIn(orgId) {
  const rows = must(await sb.from("memberships").select("person_id,people(" + PERSON_LIST + ")").eq("organization_id", orgId));
  return rows.map((r) => r.people).filter(Boolean);
}
export const person = async (id) => must(await sb.from("people").select("*").eq("id", id).single());
export const personSave = (p) => rpc("person_save", { p });
export const photoSet = (person, path, consent) => rpc("person_photo_set", { p_person: person, p_path: path, p_consent: consent });
export async function photoUpload(churchId, personId, file) {
  const path = `${churchId}/${personId}-${Date.now()}-${safeFileName(file.name)}`;
  must(await sb.storage.from("photos").upload(path, file, { contentType: file.type }));
  return path;
}
export async function photoUrl(path) {
  return must(await sb.storage.from("photos").createSignedUrl(path, 300)).signedUrl;
}

// ---- families and societies ----
export const families = async (churchId) => must(await sb.from("families").select("id,name").eq("church_id", churchId).order("name"));
export const familySave = (id, church, name) => rpc("family_save", { p_id: id || null, p_church: church, p_name: name });
export const memberships = async (personIds) =>
  personIds.length ? must(await sb.from("memberships").select("person_id,organization_id").in("person_id", personIds)) : [];
export const membershipSet = (person, org, on) => rpc("membership_set", { p_person: person, p_org: org, p_on: on });
export const suggestions = () => rpc("society_suggestions");

// ---- positions ----
export async function positions(orgIds) {
  if (!orgIds.length) return [];
  return must(await sb.from("positions").select("id,person_id,organization_id,title,custom_title,contact_email,is_public,start_date")
    .is("end_date", null).in("organization_id", orgIds));
}
export const positionAssign = (p) => rpc("position_assign", { p });
export const positionEnd = (id, reason) => rpc("position_end", { p_id: id, p_reason: reason });
export const directory = (subtype, scope) => rpc("directory", { p_subtype: subtype || null, p_scope: scope || null });

// ---- account menu: my name, my preferences, feedback ----
export const setMyPreferences = (language, appearance, accent) => rpc("set_my_preferences", { p_language: language, p_appearance: appearance, p_accent: accent });
export const setMyName = (first, last, sex) => rpc("set_my_name", { p_first: first, p_last: last, p_sex: sex });
export const submitFeedback = (f) => rpc("submit_feedback", { p_kind: f.kind, p_subject: f.subject, p_message: f.message, p_page: f.page || null, p_device: f.device || null, p_org: f.org || null });
export const feedbackInbox = () => rpc("feedback_inbox");
export const setFeedbackStatus = (id, status, note) => rpc("set_feedback_status", { p_id: id, p_status: status, p_note: note || null });
