import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "./config.js";
import { safeFileName } from "./util.js";

// Every call goes through the signed-in person's session, so the database rules decide what comes back
// and what can be saved. Nothing here is trusted to enforce permissions.
// Practice mode: sample data kept in this tab only (js/practice-db.js); nothing reaches the real database or Drive.
const QS = new URLSearchParams(location.search);
export const PRACTICE = (() => { try { const on = QS.has("practica") || sessionStorage.getItem("iddi.sec.practice") === "1"; if (on) sessionStorage.setItem("iddi.sec.practice", "1"); return on; } catch (e) { return QS.has("practica"); } })();
export const practiceRole = () => QS.get("role") || "local";
export function startPractice(role = "local") { try { sessionStorage.setItem("iddi.sec.practice", "1"); } catch (e) { /* ignore */ } location.href = location.pathname + "?practica=1&role=" + role + "#/inicio"; }
export function leavePractice() { try { sessionStorage.removeItem("iddi.sec.practice"); } catch (e) { /* ignore */ } location.href = location.pathname; }
if (PRACTICE) window.__PRACTICE = true;
const { createClient } = await import(PRACTICE ? "./practice-db.js" : SUPABASE_JS);

export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const must = ({ data, error }) => { if (error) throw error; return data; };
const rpc = async (fn, args) => must(await sb.rpc(fn, args));

export const auth = {
  session: async () => must(await sb.auth.getSession()).session,
  onChange: (cb) => sb.auth.onAuthStateChange((event, session) => cb(event, session)),
  signIn: () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + (location.pathname === "/" ? "" : location.pathname), queryParams: { prompt: "select_account" } } }),
  signOut: () => (PRACTICE ? leavePractice() : sb.auth.signOut()),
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
// ---- files: kept in the church's Google Shared drive through the "drive" Edge Function ----
// The database checks every save and every view; photos stay visible to administrators only.
const DRIVE_FN = `${SUPABASE_URL}/functions/v1/drive`;
async function driveHeaders() {
  const s = await auth.session();
  if (!s) throw new Error("Not allowed");
  return { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY };
}
async function driveCall(action, init) {
  const r = await fetch(`${DRIVE_FN}?action=${action}`, { ...init, headers: { ...(await driveHeaders()), ...(init.headers || {}) } });
  if (!r.ok) { let m = "Upload failed"; try { m = (await r.json()).error || m; } catch (e) { /* not JSON */ } throw new Error(m); }
  return r;
}
/** purpose: "photo" | "person_document" | "org_document". Returns the new file's id. */
const practiceFiles = new Map(), practiceDocs = [];
export async function fileUpload(purpose, { person = null, org = null }, file) {
  if (PRACTICE) { const id = crypto.randomUUID(); practiceFiles.set(id, URL.createObjectURL(file));
    practiceDocs.unshift({ id, purpose, person, org, name: file.name, mime: file.type, size_bytes: file.size, created_at: new Date().toISOString() }); return id; }
  const form = new FormData();
  form.append("purpose", purpose); if (person) form.append("person", person); if (org) form.append("org", org);
  form.append("file", file, safeFileName(file.name));
  return (await (await driveCall("upload", { method: "POST", body: form })).json()).file_id;
}
const opened = new Map();
/** A short-lived address for showing or downloading a file in this browser tab. */
export async function fileUrl(id) {
  if (PRACTICE) return practiceFiles.get(id) || "";
  if (opened.has(id)) return opened.get(id);
  const blob = await (await fetch(`${DRIVE_FN}?action=open&id=${encodeURIComponent(id)}`, { headers: await driveHeaders() }).then((r) => { if (!r.ok) throw new Error("Not found"); return r; })).blob();
  const url = URL.createObjectURL(blob); opened.set(id, url); return url;
}
export const fileRemove = async (id) => { if (PRACTICE) { practiceFiles.delete(id); practiceDocs.splice(practiceDocs.findIndex((d) => d.id === id), 1); return; } await driveCall("remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); opened.delete(id); };
export const filesList = async (person, org) => (PRACTICE ? practiceDocs.filter((d) => d.purpose !== "photo" && (person ? d.person === person : d.org === org))
  : rpc("files_list", { p_person: person || null, p_org: org || null }));

export async function photoUpload(_churchId, personId, file) {
  return "file:" + (await fileUpload("photo", { person: personId }, file));
}
export async function photoUrl(path) {
  if (!path) return "";
  if (path.startsWith("file:")) return fileUrl(path.slice(5));
  return must(await sb.storage.from("photos").createSignedUrl(path, 300)).signedUrl; // photos saved before Drive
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

// ---- change history, access, settings, home ----
export const history = (org, person = null, entity = null, limit = 200) => rpc("history", { p_org: org, p_person: person, p_entity: entity, p_limit: limit });
export const homeSummary = (church) => rpc("home_summary", { p_church: church });
export const accessList = (org) => rpc("access_list", { p_org: org });
export const accessGrant = (person, app, org, role, note) => rpc("access_grant", { p_person: person, p_app: app, p_org: org, p_role: role, p_note: note || null });
export const accessEnd = (id, reason) => rpc("access_end", { p_id: id, p_reason: reason });
export const accessBlock = (person, on, reason) => rpc("access_block", { p_person: person, p_on: on, p_reason: reason });
export const settingsGet = () => rpc("settings_get");
export const settingsDomain = (domain, active) => rpc("settings_domain", { p_domain: domain, p_active: active });
export const settingsAdmin = (email, on) => rpc("settings_admin", { p_email: email, p_on: on });
export const peopleImport = (church, rows) => rpc("people_import", { p_church: church, p_rows: rows });
export const personPositions = async (personId) => must(await sb.from("positions").select("id,organization_id,title,custom_title,start_date,end_date,end_reason").eq("person_id", personId));

// ---- release 3: services, meetings, ceremonies ----
export const servicePeople = (church, society) => rpc("service_people", { p_church: church, p_society: society || null });
export const serviceSave = (p) => rpc("service_save", { p });
export const serviceDelete = (id, reason) => rpc("service_delete", { p_id: id, p_reason: reason });
export const servicesList = (org, from, to) => rpc("services_list", { p_org: org, p_from: from, p_to: to });
export const meetingSave = (p) => rpc("meeting_save", { p });
export const meetingCancel = (id, reason) => rpc("meeting_cancel", { p_id: id, p_reason: reason || null });
export const meetingsList = (org, from, to) => rpc("meetings_list", { p_org: org, p_from: from, p_to: to });
export const meetingPeople = (id, occ) => rpc("meeting_people", { p_id: id, p_occurrence: occ });
export const meetingAttendanceSet = (id, occ, present, visitors, notes) => rpc("meeting_attendance_set", { p_id: id, p_occurrence: occ, p_present: present, p_visitors: visitors, p_notes: notes || null });
export const meetingNotesGet = (id, occ) => rpc("meeting_notes_get", { p_id: id, p_occurrence: occ });
export const ceremonySave = (p) => rpc("ceremony_save", { p });
export const ceremoniesList = (org, year) => rpc("ceremonies_list", { p_org: org, p_year: year || null });
export const marriageSave = (p) => rpc("marriage_save", { p });
export const marriageRemove = (id, reason) => rpc("marriage_remove", { p_id: id, p_reason: reason });
export const marriagesList = (org, year) => rpc("marriages_list", { p_org: org, p_year: year || null });
export const personMarriages = (id) => rpc("person_marriages", { p_person: id });
export const regionSummary = (org) => rpc("region_summary", { p_org: org });
export const weekActivity = (church) => rpc("week_activity", { p_church: church });

// ---- Release 4: library, circulars, literature orders ----
export const libraryList = (category = null, q = null) => rpc("library_list", { p_category: category, p_q: q });
export const libraryNextNumber = (org, category) => rpc("library_next_number", { p_org: org, p_category: category });
export const librarySave = (p) => rpc("library_save", { p });
export const libraryRemove = (id, reason) => rpc("library_remove", { p_id: id, p_reason: reason });
export const circularSend = (p) => rpc("circular_send", { p });
export const circularWithdraw = (id, reason) => rpc("circular_withdraw", { p_id: id, p_reason: reason });
export const circularsSent = (org) => rpc("circulars_sent", { p_org: org });
export const circularTargets = (id) => rpc("circular_targets_list", { p_id: id });
export const circularsInbox = (church) => rpc("circulars_inbox", { p_church: church });
export const circularMarkRead = (id, church) => rpc("circular_mark_read", { p_id: id, p_church: church });
export const circularAck = (id, church, note) => rpc("circular_ack", { p_id: id, p_church: church, p_note: note || null });
export const literatureItems = (org) => rpc("literature_items_list", { p_org: org });
export const literatureItemSave = (p) => rpc("literature_item_save", { p });
export const literatureOrderSave = (p) => rpc("literature_order_save", { p });
export const literatureOrderStatus = (id, status, note) => rpc("literature_order_status", { p_id: id, p_status: status, p_note: note || null });
export const literatureOrders = (org, side) => rpc("literature_orders_list", { p_org: org, p_side: side });

// ---- Release 6: reports ----
export const reportStats = (org, from, to) => rpc("report_stats", { p_org: org, p_from: from, p_to: to });
export const reportTrends = (org, months) => rpc("report_trends", { p_org: org, p_months: months });
export const reportTopics = (org, months) => rpc("report_topics", { p_org: org, p_months: months });

// ---- Release 7: societies, roll call, visitors, follow-up, preacher scheduling, transfers ----
export const societySave = (p) => rpc("society_save", { p });
export const serviceRollGet = (id) => rpc("service_roll_get", { p_service: id });
export const serviceRollSave = (id, present, visitors) => rpc("service_roll_save", { p_service: id, p_present: present, p_visitors: visitors });
export const visitorsSearch = (church, q) => rpc("visitors_search", { p_church: church, p_q: q });
export const followupsList = (org, open = true) => rpc("followups_list", { p_org: org, p_open: open });
export const followupUpdate = (id, status, note) => rpc("followup_update", { p_id: id, p_status: status, p_note: note || null });
export const followupSummary = (church) => rpc("followup_summary", { p_church: church });
export const attendanceDays = (church, days = 12) => rpc("attendance_days", { p_church: church, p_days: days });
export const personSetPreaches = (id, on) => rpc("person_set_preaches", { p_person: id, p_on: on });
// parts of a service (predicador, superintendente, dinámica…): one person at a time or a whole schedule
export const dutyPeople = (church, society) => rpc("duty_people", { p_church: church, p_society: society || null });
export const dutyDays = (church, society, from, to) => rpc("duty_days", { p_church: church, p_society: society || null, p_from: from, p_to: to });
export const dutiesList = (org, from, to) => rpc("duties_list", { p_org: org, p_from: from, p_to: to });
export const dutiesSave = (p) => rpc("duties_save", { p });
export const requestRoles = (org) => rpc("preacher_request_roles", { p_org: org });
// structure of a sociedad or departamento
export const boardGet = (org) => rpc("board_get", { p_org: org });
export const boardSet = (p) => rpc("board_set", { p });
export const boardPending = (church) => rpc("board_pending", { p_church: church });
export const boardDecide = (id, ok, note) => rpc("board_decide", { p_id: id, p_ok: ok, p_note: note || null });
export const minuteDocs = (org, year) => rpc("minute_docs", { p_org: org, p_year: year });
// official letters
export const lettersList = (org) => rpc("letters_list", { p_org: org });
export const letterGet = (id, org) => rpc("letter_get", { p_id: id, p_org: org });
export const letterSend = (p, sig) => rpc("letter_send", { p, p_sig: sig });
export const letterDecide = (id, org, ok, note, sig) => rpc("letter_decide", { p_id: id, p_org: org, p_ok: ok, p_note: note || null, p_sig: sig });
export const letterCancel = (id, reason) => rpc("letter_cancel", { p_id: id, p_reason: reason });
export const preachingCancel = (id, reason) => rpc("preaching_cancel", { p_id: id, p_reason: reason });
export const myPreaching = () => rpc("my_duties");
export const preachingAnswer = (id, accept, note) => rpc("preaching_answer", { p_id: id, p_accept: accept, p_note: note || null });
export const myUnavailable = () => rpc("my_unavailable", {});
export const unavailableAdd = (from, to, note) => rpc("unavailable_add", { p_from: from, p_to: to, p_note: note || null });
export const unavailableRemove = (id) => rpc("unavailable_remove", { p_id: id });
export const myNotices = () => rpc("my_notices", {});
export const myNoticesRead = () => rpc("my_notices_read", {});
export const transfersList = (org) => rpc("transfers_list", { p_org: org });
export const transferRequest = (person, to, note) => rpc("transfer_request", { p_person: person, p_to: to, p_note: note || null });
export const transferCancel = (id, reason) => rpc("transfer_cancel", { p_id: id, p_reason: reason });
export const transferDecide = (id, accept, note) => rpc("transfer_decide", { p_id: id, p_accept: accept, p_note: note || null });
export const churchesAll = () => rpc("churches_all", {});
// ---- calendar: the person's own church Google Calendar ("calendar" Edge Function) ----
export async function calendarAdd(kind, id, remove = false) {
  if (PRACTICE || window.__MOCK) return rpc("calendar_practice", { p_kind: kind, p_id: id });
  const r = await fetch(`${SUPABASE_URL}/functions/v1/calendar`, { method: "POST", headers: { ...(await driveHeaders()), "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, remove }) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { status: "error", note: j.error || j.note || "" };
}
export const calendarMine = (kind) => rpc("calendar_mine", { p_kind: kind });
export const minuteSave = (p) => rpc("minute_save", { p });
export const minuteRemove = (id, reason) => rpc("minute_remove", { p_id: id, p_reason: reason });
export const minutesList = (org, year) => rpc("minutes_list", { p_org: org, p_year: year || null });
export const agreementsList = (org, status) => rpc("agreements_list", { p_org: org, p_status: status || null });
export const agreementStatus = (id, status, note) => rpc("agreement_status", { p_id: id, p_status: status, p_note: note || null });
export const itPersonAdd = (p) => rpc("it_person_add", { p });
export const sermonsSearch = (q, topic, place, offset = 0) => rpc("sermons_search", { p_q: q || null, p_topic: topic || null, p_place: place || null, p_offset: offset });
// ---- Finance link: a Tesorero named here asks Finance for access; Finance's administrator approves it there ----
const FINANCE_LINK_FN = "https://kzaqibqbskoucabnaabf.supabase.co/functions/v1/from-secretaria";
export const financeLinks = (church) => rpc("finance_links", { p_church: church });
export async function financeLink(positionId) {
  let out;
  if (PRACTICE || window.__MOCK) out = await rpc("finance_link_practice", { p_position: positionId });
  else {
    try {
      const s = await auth.session(); if (!s) throw new Error("Not allowed");
      const r = await fetch(FINANCE_LINK_FN, { method: "POST", headers: { Authorization: `Bearer ${s.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ position_id: positionId }) });
      const j = await r.json().catch(() => ({}));
      out = r.ok ? j : { status: "error", note: j.error || j.note || "Finanzas no respondió" };
    } catch (e) { out = { status: "error", note: "No se pudo conectar con Finanzas" }; }
  }
  await rpc("finance_link_mark", { p_position: positionId, p_status: ["enviado", "ya_tiene"].includes(out.status) ? out.status : "error", p_note: out.note || null });
  return out;
}

// ---- Obreros (Release 2): register, Exaltación with tests, suspensions, documents, salidas and moves ----
// Signatures are { method: "drawn" | "typed", typed_name, picture } and are checked again by the database.
export const obrerosList = (org) => rpc("obreros_list", { p_org: org });
export const obreroCandidates = (church) => rpc("obrero_candidates", { p_church: church });
export const obreroSave = (person, rank, since, notes) => rpc("obrero_save", { p_person: person, p_rank: rank, p_since: since || null, p_notes: notes || null });
export const obreroPending = (org) => rpc("obrero_pending", { p_org: org });
export const obreroSinceSet = (person, since) => rpc("obrero_since_set", { p_person: person, p_since: since });
export const obreroFile = (person) => rpc("obrero_file", { p_person: person });
export const promotionsList = (org) => rpc("promotions_list", { p_org: org });
export const promotionRequest = (person, reason) => rpc("promotion_request", { p_person: person, p_reason: reason || null });
export const promotionGet = (id) => rpc("promotion_get", { p_id: id });
export const promotionStep = (id, action, date, notes) => rpc("promotion_step", { p_id: id, p_action: action, p_date: date || null, p_notes: notes || null, p_questions: null });
export const promotionGrade = (id, exam, scores, notes) => rpc("promotion_grade", { p_id: id, p_exam: exam, p_scores: scores, p_notes: notes || null });
export const promotionSign = (id, sig) => rpc("promotion_sign", { p_id: id, p_sig: sig });
export const certificateAttach = (code, file) => rpc("certificate_attach", { p_code: code, p_file: file });
export const examsList = (org) => rpc("exams_list", { p_org: org });
export const examSave = (p) => rpc("exam_save", { p });
export const suspensionsList = (org) => rpc("suspensions_list", { p_org: org });
export const suspensionPropose = (person, reason, end, letter, audience, sig) => rpc("suspension_propose", { p_person: person, p_reason: reason, p_planned_end: end || null, p_letter: letter || null, p_audience: audience, p_sig: sig });
export const suspensionDecide = (id, okay, note, sig) => rpc("suspension_decide", { p_id: id, p_ok: okay, p_note: note || null, p_sig: sig || null });
export const suspensionEnd = (id, note) => rpc("suspension_end", { p_id: id, p_note: note || null });
export const documentsPending = (org) => rpc("documents_pending", { p_org: org });
export const documentReview = (file, okay, note) => rpc("document_review", { p_file: file, p_ok: okay, p_note: note || null });
export const salidasList = (org) => rpc("salidas_list", { p_org: org });
export const salidaDecide = (id, okay, note, sig) => rpc("salida_decide", { p_id: id, p_ok: okay, p_note: note || null, p_sig: sig || null });
export const movesList = (org) => rpc("moves_list", { p_org: org });
export const moveRequest = (person, to, reason) => rpc("move_request", { p_person: person, p_to: to, p_reason: reason || null });
export const moveDecide = (id, okay, note, sig) => rpc("move_decide", { p_id: id, p_ok: okay, p_note: note || null, p_sig: sig || null });
// Pedir a Obrero: a church asks its zone (or country) for a preacher
export const holidays = (org) => rpc("holidays_list", { p_org: org });
export const holidaySave = (p) => rpc("holiday_save", { p });
export const holidayBoard = (id, org) => rpc("holiday_board", { p_holiday: id, p_org: org });
export const holidayRequest = (p) => rpc("holiday_request", { p });
export const churchTimeline = (church) => rpc("church_timeline", { p_church: church });
export const churchEventSave = (p) => rpc("church_event_save", { p });
export const churchEventRemove = (id, reason) => rpc("church_event_remove", { p_id: id, p_reason: reason });
export const preacherRequests = (org) => rpc("preacher_requests_list", { p_org: org });
export const preacherRequestCreate = (p) => rpc("preacher_request_create", { p });
export const preacherRequestCandidates = (id) => rpc("preacher_request_candidates", { p_id: id });
export const preacherRequestAssign = (id, person) => rpc("preacher_request_assign", { p_id: id, p_person: person });
export const preacherRequestReject = (id, note) => rpc("preacher_request_reject", { p_id: id, p_note: note });
export const preacherRequestCancel = (id, reason) => rpc("preacher_request_cancel", { p_id: id, p_reason: reason });
export const certificateVerify = (code) => rpc("certificate_verify", { p_code: code });
