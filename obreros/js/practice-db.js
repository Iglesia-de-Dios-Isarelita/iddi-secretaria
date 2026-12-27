// Stand-in for supabase-js for the Obreros app: sample data kept in this tab only. Used by practice mode
// ("Probar con datos de ejemplo") and by the automated browser tests. Nothing leaves the browser.
// Page query: ?role=obrero|laico|suspended|none, ?out=1 (signed out).
const qs = new URLSearchParams(location.search);
const role = qs.get("role") || "obrero";
let seq = 0; const nid = (p) => `${p}-n${++seq}`;
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
const sat = (k) => { const d = new Date(); const add = (6 - d.getDay() + 7) % 7 + 7 * k; return day(add); };

const churches = [
  { id: "o-oak", name: "Oakland", zone: "Zona Suroeste", country: "Administración Nacional Estados Unidos" },
  { id: "o-lodi", name: "Lodi", zone: "Zona Suroeste", country: "Administración Nacional Estados Unidos" },
  { id: "o-mad", name: "Madera", zone: "Zona Suroeste", country: "Administración Nacional Estados Unidos" },
  { id: "o-eve", name: "Everett", zone: "Zona Noroeste", country: "Administración Nacional Estados Unidos" },
  { id: "o-sv1", name: "San Salvador Centro", zone: "Zona Central", country: "Administración Nacional El Salvador" },
];
const church = (id) => churches.find((c) => c.id === id);
const obreros = [
  { person_id: "p-dan", name: "Daniel Pérez", first: "Daniel", last: "Pérez", email: "daniel.perez@iddioakland.org", church: "o-oak", rank: "diacono", since: "2024-03-02", status: "active" },
  { person_id: "p-luis", name: "Luis Castro", first: "Luis", last: "Castro", email: "luis.castro@iddioakland.org", church: "o-oak", rank: "laico", since: "2026-01-10", status: "active" },
  { person_id: "p-pedro", name: "Pedro Gil", first: "Pedro", last: "Gil", email: "pedro.gil@iddioakland.org", church: "o-lodi", rank: "ministro", since: "2015-06-06", status: "active" },
  { person_id: "p-caleb", name: "Caleb Ibarra", first: "Caleb", last: "Ibarra", email: "caleb@iddioakland.org", church: "o-mad", rank: "ayuda", since: "2022-09-03", status: "active" },
  { person_id: "p-marcos", name: "Marcos Ruiz", first: "Marcos", last: "Ruiz", email: "marcos.ruiz@iddioakland.org", church: "o-eve", rank: "laico", since: "2023-02-04", status: "suspended" },
];
const ME = { obrero: "p-dan", laico: "p-luis", suspended: "p-marcos", none: null }[role];
const me = () => obreros.find((o) => o.person_id === ME);

const preaching = [
  { id: "a-1", person: "p-dan", church: "o-lodi", service_date: sat(0), service_time: "18:00:00", service_type: "sabado_tarde", status: "pendiente", note: "Tema: Profético", answer_note: null },
  { id: "a-2", person: "p-dan", church: "o-oak", service_date: sat(2), service_time: "10:00:00", service_type: "sabado", status: "confirmado", note: null, answer_note: null, role: "superintendente" },
  { id: "a-3", person: "p-dan", church: "o-eve", service_date: sat(3), service_time: "10:00:00", service_type: "sabado", status: "confirmado", note: "Tema: Parábolas", answer_note: null },
  { id: "a-4", person: "p-luis", church: "o-mad", service_date: sat(1), service_time: "19:00:00", service_type: "miercoles", status: "pendiente", note: null, answer_note: null },
];
const unavailable = [{ id: "u-1", person: "p-dan", from_date: day(24), to_date: day(26), note: "Viaje de trabajo" }];
const salidas = [{ id: "s-1", person: "p-dan", kind: "visita", from_date: day(12), to_date: day(13), destination: null, visiting: "Madera", status: "approved", decision_note: null }];
const moves = [{ id: "m-1", person: "p-dan", from: "Oakland", to: "Everett", status: "pending", requested_at: ago(10), steps: [
  { level: "local", org_name: "Oakland", status: "approved", by_name: "Salomón Hernández", at: ago(9) },
  { level: "zone", org_name: "Zona Suroeste", status: "pending" },
  { level: "zone_new", org_name: "Zona Noroeste", status: "pending" }] }];
const notices = [
  { id: "n-1", person: "p-dan", title: "Le piden predicar en Lodi", body: "Sábado (tarde) · lo asignó el Secretario de zona", created_at: ago(1), read_at: null },
  { id: "n-2", person: "p-dan", title: "Salida aprobada", body: "Visita a Madera", created_at: ago(3), read_at: null },
  { id: "n-3", person: "p-dan", title: "Documento aprobado", body: "Identificación", created_at: ago(30), read_at: ago(29) },
  { id: "n-4", person: "p-luis", title: "Bienvenido a Obreros IDDI", body: "Suba sus documentos en Expediente.", created_at: ago(2), read_at: null },
];
const docs = [
  { id: "d-1", person: "p-dan", name: "identificacion.pdf", doc_type: "doc_id", size_bytes: 210000, created_at: ago(40), review_status: "approved", review_note: null },
  { id: "d-2", person: "p-dan", name: "acta-nacimiento.pdf", doc_type: "doc_birth", size_bytes: 330000, created_at: ago(40), review_status: "approved", review_note: null },
  { id: "d-3", person: "p-dan", name: "bautismo.jpg", doc_type: "doc_baptism", size_bytes: 820000, created_at: ago(7), review_status: "pending", review_note: null },
];
const ranks = [
  { person: "p-dan", rank: "diacono", from_date: "2024-03-02", note: "ACT-2024-004" }, { person: "p-dan", rank: "ayuda", from_date: "2019-05-04", note: "ACT-2019-002" },
  { person: "p-dan", rank: "laico", from_date: "2014-01-11", note: "Registro inicial" }, { person: "p-luis", rank: "laico", from_date: "2026-01-10", note: "Registro inicial" },
];
const certs = [{ person: "p-dan", code: "IDDI-7F3A92C1D0", title: "Nombramiento de Diácono", issued_at: "2024-03-02T18:00:00Z", kind: "promotion", file_id: null }];
const library = [
  { id: "l-1", org_name: "Administración Nacional Estados Unidos", org_kind: "national", category: "acuerdo", title: "Uso del correo institucional", description: "Todo obrero usa su correo de la iglesia para asuntos de la obra.", number: "CN-2026-004", status: "vigente", has_file: false, file_name: null, file_id: null, link: null, published_on: day(-9) },
  { id: "l-2", org_name: "Zona Suroeste", org_kind: "zone", category: "leccion", title: "Lección de Escuela Sabática · 1.er trimestre 2027", description: null, number: null, status: "vigente", has_file: false, file_name: null, file_id: null, link: "https://www.iglesiadediosisraelita.org/", published_on: day(-3) },
  { id: "l-3", org_name: "Administración Internacional", org_kind: "international", category: "doctrinal", title: "Puntos de fe", description: "Documento doctrinal oficial.", number: null, status: "vigente", has_file: false, file_name: null, file_id: null, link: null, published_on: "2025-06-01" },
  { id: "l-4", org_name: "Zona Suroeste", org_kind: "zone", category: "reglamento", title: "Reglamento de predicadores de zona", description: null, number: "CZ-R-2025-001", status: "derogado", has_file: false, file_name: null, file_id: null, link: null, published_on: "2025-02-01" },
];

const ok = (data) => ({ data, error: null });
const err = (message) => ({ data: null, error: { message } });
window.__MOCK = { preaching, unavailable, salidas, moves, notices, docs, cal: ["a-2"], calls: [] };
const log = (k, a) => window.__MOCK.calls.push([k, a]);
const today = day(0);
const mine = (arr) => arr.filter((x) => x.person === ME);
const asg = (a) => ({ id: a.id, church: church(a.church).name, service_date: a.service_date, service_time: a.service_time, service_type: a.service_type, status: a.status, note: a.note, role: a.role || "predicador", role_label: null, society: a.society || null });

const RPC = {
  set_my_preferences: (a) => { log("prefs", a); return ok(null); },
  obrero_home: () => {
    const o = me();
    if (!o) return ok({ obrero: false, email: "visita@gmail.com" });
    const c = church(o.church);
    return ok({ obrero: true, person: { id: o.person_id, first_name: o.first, last_name: o.last, email: o.email }, rank: o.rank, since: o.since, status: o.status,
      church: c.name, zone: c.zone, country: c.country,
      preaching: mine(preaching).filter((a) => a.service_date >= today && ["pendiente", "confirmado"].includes(a.status)).sort((x, y) => x.service_date.localeCompare(y.service_date)).map(asg),
      unavailable: mine(unavailable).map(({ id, from_date, to_date, note }) => ({ id, from_date, to_date, note })),
      notices: mine(notices).sort((x, y) => y.created_at.localeCompare(x.created_at)).map((n) => ({ id: n.id, title: n.title, body: n.body, at: n.created_at, read: !!n.read_at })),
      pending_requests: mine(salidas).filter((s) => s.status === "pending").length + mine(moves).filter((m) => m.status === "pending").length });
  },
  obrero_file: (a) => {
    if (a.p_person !== ME) return err("Not allowed");
    const o = me();
    return ok({ obrero: { person_id: o.person_id, rank: o.rank, since: o.since, status: o.status }, person: { id: o.person_id, name: o.name, email: o.email },
      ranks: mine(ranks).map((r) => ({ rank: r.rank, from_date: r.from_date, note: r.note })), promotions: [],
      documents: mine(docs).map(({ id, name, doc_type, size_bytes, created_at, review_status, review_note }) => ({ id, name, doc_type, size_bytes, created_at, review_status, review_note })),
      suspensions: [], salidas: mine(salidas).map(({ id, kind, from_date, to_date, destination, visiting, status, decision_note }) => ({ id, kind, from_date, to_date, destination, visiting, status, decision_note })),
      moves: mine(moves).map(({ id, status, to, from, steps, requested_at }) => ({ id, status, to, from, steps, requested_at })),
      certificates: mine(certs).map(({ code, title, issued_at, kind, file_id }) => ({ code, title, issued_at, kind, file_id })) });
  },
  my_notices_read: () => { mine(notices).forEach((n) => { n.read_at = n.read_at || new Date().toISOString(); }); return ok(null); },
  preaching_answer: (a) => {
    const x = preaching.find((p) => p.id === a.p_id && p.person === ME);
    if (!x) return err("Not allowed");
    if (!a.p_accept && !(a.p_note || "").trim()) return err("Enter the reason");
    log("answer", a); x.status = a.p_accept ? "confirmado" : "rechazado"; x.answer_note = a.p_note; return ok(null);
  },
  unavailable_add: (a) => {
    if (!a.p_from || !a.p_to || a.p_to < a.p_from) return err("Check the dates");
    const u = { id: nid("u"), person: ME, from_date: a.p_from, to_date: a.p_to, note: a.p_note }; unavailable.push(u); log("unavailable", a); return ok(u.id);
  },
  unavailable_remove: (a) => { const i = unavailable.findIndex((u) => u.id === a.p_id && u.person === ME); if (i >= 0) unavailable.splice(i, 1); return ok(null); },
  churches_list: () => ok(churches.map(({ id, name, zone, country }) => ({ id, name, zone, country }))),
  salida_create: (a) => {
    if (!me() || me().status !== "active") return err("Only an active obrero sends Notificar Salida");
    if (!a.p_from || !a.p_to || a.p_to < a.p_from) return err("Choose the dates");
    if (a.p_from < today) return err("The dates must be today or later");
    if (a.p_kind === "visita" && !a.p_visiting) return err("Choose the church you will visit");
    const s = { id: nid("s"), person: ME, kind: a.p_kind, from_date: a.p_from, to_date: a.p_to, destination: a.p_destination, visiting: a.p_visiting ? church(a.p_visiting).name : null, status: "pending", decision_note: null };
    salidas.unshift(s); log("salida", a); return ok(s.id);
  },
  salida_cancel: (a) => { const s = salidas.find((x) => x.id === a.p_id && x.person === ME); if (!s) return err("Not allowed"); s.status = "cancelled"; return ok(null); },
  move_request: (a) => {
    if (a.p_person !== ME) return err("Only the obrero, the Secretario local or the Encargado local start a move");
    if (!a.p_to || a.p_to === me().church) return err("Choose the new church");
    if (moves.some((m) => m.person === ME && m.status === "pending")) return err("There is already a move in progress");
    const from = church(me().church), to = church(a.p_to);
    const steps = [{ level: "local", org_name: from.name, status: "pending" }, { level: "zone", org_name: from.zone, status: "pending" }];
    if (to.country !== from.country) steps.push({ level: "national", org_name: from.country, status: "pending" }, { level: "national_new", org_name: to.country, status: "pending" }, { level: "zone_new", org_name: to.zone, status: "pending" }, { level: "church_new", org_name: to.name, status: "pending" });
    else if (to.zone !== from.zone) steps.push({ level: "zone_new", org_name: to.zone, status: "pending" });
    moves.unshift({ id: nid("m"), person: ME, from: from.name, to: to.name, status: "pending", requested_at: new Date().toISOString(), steps }); log("move", a); return ok("m");
  },
  obreros_directory: () => ok(obreros.map((o) => ({ person_id: o.person_id, name: o.name, rank: o.rank, church: church(o.church).name, zone: church(o.church).zone, country: church(o.church).country, status: o.status }))),
  suspension_letters: () => ok([{ person: "Marcos Ruiz", church: "Everett", start_date: day(-20), letter: "La Zona Noroeste informa que el hermano Marcos Ruiz no puede predicar mientras dure su suspensión." }]),
  obrero_library: (a) => ok(library.filter((d) => !a.p_category || d.category === a.p_category)
    .filter((d) => !a.p_q || (d.title + " " + (d.number || "") + " " + (d.description || "")).toLowerCase().includes(a.p_q.toLowerCase()))),
  feedback_form: (a) => ok(a.p_code === "demo" ? { open: true, date: today, church: "Oakland", obrero: "Luis Castro", to_rank: "Ayuda",
    questions: ["¿Cómo es su testimonio en la iglesia?", "¿Cumple fielmente sus asignaciones?", "¿Cómo trata a los hermanos?", "¿Recomienda esta promoción?"] } : a.p_code === "old" ? { open: false } : { open: false, missing: true }),
  feedback_submit: (a) => { log("feedback", a); return a.p_code === "demo" ? ok(null) : err("This form is closed"); },
  calendar_mine: () => ok(window.__MOCK.cal.map((id) => ({ ref_id: id, status: "ok", note: null }))),
  practice_calendar: (a) => { log("calendar", a); if (!a.remove && !window.__MOCK.cal.includes(a.id)) window.__MOCK.cal.push(a.id); return ok({ status: "ok" }); },
  practice_upload: (a) => { const d = { id: nid("d"), person: ME, name: a.name, doc_type: a.doc_type, size_bytes: a.size, created_at: new Date().toISOString(), review_status: "pending", review_note: null };
    docs.unshift(d); log("upload", a); return ok(d.id); },
};

export function createClient() {
  const listeners = [];
  let signedIn = !qs.get("out");
  return {
    auth: {
      getSession: async () => ok({ session: signedIn ? { user: { id: "u-" + role }, access_token: "practice" } : null }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithOAuth: async () => { window.__signInCalled = true; return ok(null); },
      signOut: async () => { signedIn = false; listeners.forEach((l) => l("SIGNED_OUT", null)); return ok(null); },
    },
    rpc: async (fn, args) => (RPC[fn] ? RPC[fn](args || {}) : err("practice: unknown function " + fn)),
    from: () => { throw new Error("Obreros never reads tables directly"); },
  };
}
