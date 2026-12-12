// Stand-in for supabase-js that keeps everything in memory. Two uses:
//  1. Practice mode ("Probar con datos de ejemplo"): pretend churches and people, so anyone can try every screen
//     without signing in or touching the real records. Nothing leaves the browser tab; a reload starts over.
//  2. The automated browser tests (small fixed data set).
// Page query: ?out=1 (signed out), ?role=local|enc|zone|society|master|none.
const qs = new URLSearchParams(location.search);
const role = qs.get("role") || "local";
const id = (() => { let n = 0; return (p) => `${p}-${++n}`; })();
const O = (kind, name, parent, extra = {}) => ({ id: extra.id || id(kind), kind, name, parent_id: parent, subtype: null, country_code: null, address: null, city: null, state: null, phone: null, contact_email: null, service_times: null, is_public: false, ...extra });
const intl = O("international", "Administración Internacional", null, { id: "o-int" });
const usa = O("national", "Administración Nacional Estados Unidos", "o-int", { id: "o-usa", country_code: "USA" });
const zsw = O("zone", "Zona Suroeste", "o-usa", { id: "o-zsw" });
const oak = O("church", "Oakland", "o-zsw", { id: "o-oak", city: "Oakland" });
const lodi = O("church", "Lodi", "o-zsw", { id: "o-lodi", city: "Lodi" });
const orgs = [intl, usa, zsw, oak, lodi];
for (const c of [oak, lodi]) for (const [n, s] of [["Sociedad Femenil", "femenil"], ["Sociedad Varonil", "varonil"], ["Sociedad Juvenil", "juvenil"], ["Sociedad Infantil", "infantil"]])
  orgs.push(O("society", n, c.id, { id: `s-${c.name.toLowerCase()}-${s}`, subtype: s }));
const P = (church, first, last, extra = {}) => ({ id: extra.id || id("p"), church_id: church, first_name: first, last_name: last, sex: "M", birth_date: null, phone: null, email: null, status: "active", family_id: null, family_role: null, photo_path: null, ...extra });
const people = [
  P("o-oak", "Salomón", "Hernández", { id: "p-me" }), P("o-oak", "Ana", "Morales", { id: "p-ana", sex: "F", birth_date: "1994-03-01" }),
  P("o-oak", "Luis", "Castro", { id: "p-luis", birth_date: "2004-06-10" }), P("o-oak", "Marta", "Ríos", { id: "p-marta", sex: "F" }),
  P("o-lodi", "Pedro", "Gil", { id: "p-pedro" }), P("o-oak", "Daniel", "Pérez", { id: "p-dan" }),
];
const memberships = [{ person_id: "p-ana", organization_id: "s-oakland-juvenil" }, { person_id: "p-luis", organization_id: "s-oakland-juvenil" }, { person_id: "p-marta", organization_id: "s-oakland-femenil" }];
const positions = [
  { id: "pos-1", person_id: "p-me", organization_id: "o-oak", title: "secretario" },
  { id: "pos-2", person_id: "p-dan", organization_id: "o-oak", title: "encargado" },
  { id: "pos-3", person_id: "p-ana", organization_id: "s-oakland-juvenil", title: "secretario", contact_email: "juvenil@iddioakland.org" },
];
const families = [{ id: "f-1", church_id: "o-oak", name: "Familia Morales" }];
const notifications = [];
// ---- practice only: a fuller pretend zone (the tests keep the small set above) ----
if (window.__PRACTICE) {
  const more = [["Bakersfield", "o-bak"], ["Watsonville", "o-wat"], ["Madera", "o-mad"]];
  for (const [n, cid] of more) { const c = O("church", n, "o-zsw", { id: cid, city: n }); orgs.push(c);
    for (const [sn, s] of [["Sociedad Femenil", "femenil"], ["Sociedad Varonil", "varonil"], ["Sociedad Juvenil", "juvenil"], ["Sociedad Infantil", "infantil"]]) orgs.push(O("society", sn, cid, { id: `s-${n.toLowerCase()}-${s}`, subtype: s })); }
  Object.assign(oak, { address: "1234 International Blvd", phone: "(510) 555-0142", service_times: "Sábado 10:00 · Miércoles 19:00", is_public: true });
  const FAM = [["Ramírez", [["José", "M", "1978-02-11", "varonil"], ["Elena", "F", "1981-07-23", "femenil"], ["Daniela", "F", "2007-04-02", "juvenil"], ["Mateo", "M", "2015-09-19", "infantil"]]],
    ["López", [["Ricardo", "M", "1969-12-01", "varonil"], ["Carmen", "F", "1972-05-30", "femenil"], ["Andrés", "M", "1999-01-14", "juvenil"]]],
    ["Hernández", [["Rosa", "F", "1985-03-08", "femenil"], ["Samuel", "M", "2012-11-25", "infantil"], ["Abigail", "F", "2018-06-17", "infantil"]]],
    ["Vásquez", [["Tomás", "M", "1958-08-09", "varonil"], ["Lucía", "F", "1960-10-21", "femenil"]]],
    ["Flores", [["Jonathan", "M", "1995-02-27", "juvenil"], ["Karla", "F", "1996-09-03", "juvenil"], ["Isaac", "M", "2021-12-12", "infantil"]]],
    ["Martínez", [["Gabriel", "M", "2003-05-05", "juvenil"], ["Sara", "F", "2006-08-14", "juvenil"]]],
    ["Cruz", [["Esteban", "M", "1988-04-19", "varonil"], ["Noemí", "F", "1990-01-28", "femenil"], ["Rebeca", "F", "2010-03-22", "infantil"]]]];
  let ph = 100;
  for (const [last, list] of FAM) { const fid = id("f"); families.push({ id: fid, church_id: "o-oak", name: "Familia " + last });
    list.forEach(([first, sex, bd, soc], i) => { const pid = id("p"); people.push(P("o-oak", first, last, { id: pid, sex, birth_date: bd, family_id: fid, family_role: i === 0 ? "head" : null, phone: `(510) 555-0${ph++}`, email: i < 2 ? `${first.toLowerCase()}.${last.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}@gmail.com` : null }));
      memberships.push({ person_id: pid, organization_id: "s-oakland-" + soc }); }); }
  people.find((p) => p.id === "p-me").birth_date = "1980-05-17"; people.find((p) => p.id === "p-dan").birth_date = "1975-09-02";
  people.find((p) => p.id === "p-marta").birth_date = "1979-11-30"; memberships.push({ person_id: "p-me", organization_id: "s-oakland-varonil" }, { person_id: "p-dan", organization_id: "s-oakland-varonil" });
  people.push(P("o-oak", "Felipe", "Ortega", { id: "p-fel", birth_date: "1950-01-09", status: "inactive" }));
  const byName = (f, l) => people.find((p) => p.first_name === f && p.last_name === l).id;
  positions.push({ id: "pos-4", person_id: byName("José", "Ramírez"), organization_id: "o-oak", title: "suplente" },
    { id: "pos-5", person_id: byName("Elena", "Ramírez"), organization_id: "o-oak", title: "tesorero" },
    { id: "pos-6", person_id: byName("Carmen", "López"), organization_id: "s-oakland-femenil", title: "lider" },
    { id: "pos-7", person_id: byName("Jonathan", "Flores"), organization_id: "s-oakland-juvenil", title: "lider" },
    { id: "pos-8", person_id: byName("Ricardo", "López"), organization_id: "s-oakland-varonil", title: "lider" },
    { id: "pos-9", person_id: byName("Rosa", "Hernández"), organization_id: "s-oakland-infantil", title: "lider" });
  // other churches of the zone, with their people in charge (for the zone view and the directory)
  const others = [["o-lodi", "Ruth", "Medina", "F"], ["o-bak", "Abel", "Torres", "M"], ["o-wat", "Ismael", "Cruz", "M"], ["o-mad", "Noé", "Sandoval", "M"]];
  others.forEach(([cid, f, l, sex], i) => { const e = P(cid, ["Joel", "Rubén", "Efraín", "Caleb"][i], ["Navarro", "Campos", "Delgado", "Ibarra"][i]); const s = P(cid, f, l, { sex }); people.push(e, s);
    positions.push({ id: id("pos"), person_id: e.id, organization_id: cid, title: "encargado" }, { id: id("pos"), person_id: s.id, organization_id: cid, title: "secretario" });
    const j = P(cid, ["Priscila", "Josué", "Miriam", "Lidia"][i], ["Vega", "Rojas", "Paz", "Soto"][i], { sex: i % 2 ? "M" : "F" }); people.push(j);
    const so = orgs.find((o) => o.parent_id === cid && o.subtype === "juvenil"); positions.push({ id: id("pos"), person_id: j.id, organization_id: so.id, title: "secretario", contact_email: `juvenil@iddi${orgs.find((o) => o.id === cid).name.toLowerCase()}.org` }); });
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  notifications.push({ id: "n-1", organization_id: "o-zsw", title: "Nuevo Encargado en Madera", body: "La zona nombró al Hno. Caleb Ibarra.", created_at: ago(2) },
    { id: "n-2", organization_id: "o-usa", title: "Convención juvenil nacional", body: "Inscripciones abiertas hasta el 15 de enero.", created_at: ago(4) },
    { id: "n-3", organization_id: "o-oak", title: "Recordatorio: informe mensual", body: "Vence el 5 de cada mes.", created_at: ago(6) });
}
window.__MOCK = { orgs, people, memberships, positions, families, notifications, calls: [] };

const desc = (root) => { const out = [root]; for (let i = 0; i < out.length; i++) orgs.filter((o) => o.parent_id === out[i]).forEach((o) => out.push(o.id)); return out; };
const adminOrgs = { local: ["o-oak"], enc: ["o-oak"], zone: ["o-zsw"], master: ["o-int"], society: [], none: [] }[role];
const managed = new Set(adminOrgs.flatMap(desc));
const myPositions = {
  local: [{ id: "pos-1", title: "secretario", organization_id: "o-oak", kind: "church", org_name: "Oakland" }],
  enc: [{ id: "pos-2", title: "encargado", organization_id: "o-oak", kind: "church", org_name: "Oakland" }],
  zone: [{ id: "pos-z", title: "secretario", organization_id: "o-zsw", kind: "zone", org_name: "Zona Suroeste" }],
  society: [{ id: "pos-3", title: "secretario", organization_id: "s-oakland-juvenil", kind: "society", org_name: "Sociedad Juvenil" }],
  master: [], none: [],
}[role];
const ok = (data) => ({ data, error: null });
const err = (message) => ({ data: null, error: { message } });
const readable = (p) => managed.has(p.church_id) || (role === "society" && memberships.some((m) => m.person_id === p.id && m.organization_id === "s-oakland-juvenil"));
const name = (pid) => { const p = people.find((x) => x.id === pid); return p ? p.first_name + " " + p.last_name : "?"; };

function query(table) {
  const st = { f: [], single: false, cols: "" };
  const run = () => {
    let rows = { people: people.filter(readable), memberships: memberships.filter((m) => readable(people.find((p) => p.id === m.person_id) || {})),
      families: families.filter((f) => managed.has(f.church_id)), positions: positions.filter((p) => !p.end_date), notifications }[table] || [];
    rows = rows.filter((r) => st.f.every((fn) => fn(r)));
    if (table === "memberships" && st.cols.includes("people(")) rows = rows.map((m) => ({ ...m, people: people.find((p) => p.id === m.person_id) }));
    if (st.single) return rows[0] ? ok(rows[0]) : err("Not found");
    return ok(rows);
  };
  const b = {
    select(c) { st.cols = c || ""; return b; },
    eq(c, v) { st.f.push((r) => r[c] === v); return b; },
    in(c, v) { st.f.push((r) => v.includes(r[c])); return b; },
    is(c, v) { st.f.push((r) => (r[c] ?? null) === v); return b; },
    order() { return b; }, limit() { return b; },
    single() { st.single = true; return b; },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  return b;
}

const canAppoint = (org, title) => {
  if (role === "master" || role === "zone") return true;
  const o = orgs.find((x) => x.id === org);
  if (o.kind === "church" && ["encargado", "suplente"].includes(title)) return false;
  return role === "enc";
};
const feedback = [];
const RPC = {
  set_my_preferences: (a) => { window.__MOCK.calls.push(["prefs", a]); return ok(null); },
  set_my_name: (a) => { window.__MOCK.calls.push(["name", a]); return ok(null); },
  submit_feedback: (a) => { window.__MOCK.calls.push(["feedback", a]); feedback.push({ id: id("fb"), created_at: new Date().toISOString(), email: "me@iddioakland.org", person_name: "Salomón Hernández", org_name: "Oakland", kind: a.p_kind, subject: a.p_subject, message: a.p_message, page: a.p_page, status: "new" }); return ok("fb"); },
  feedback_inbox: () => role === "master" ? ok(feedback.length ? feedback : [{ id: "fb-1", created_at: new Date().toISOString(), email: "x@iddioakland.org", person_name: "Marta Ruiz", org_name: "Oakland", kind: "idea", subject: "Agregar fecha de boda", message: "Sería útil.", page: "#/personas/miembros", status: "new" }]) : err("Not allowed"),
  set_feedback_status: (a) => { window.__MOCK.calls.push(["fbstatus", a]); return ok(null); },
  app_context: () => ok({ email: "me@iddioakland.org", is_master: role === "master", reads_feedback: role === "master", prefs: role === "enc" ? { language: "en", appearance: "dark", accent: "green" } : null, person: role === "master" || role === "none" ? null : { id: role === "society" ? "p-ana" : "p-me", first_name: role === "society" ? "Ana" : "Salomón", last_name: role === "society" ? "Morales" : "Hernández", sex: role === "society" ? "F" : "M", church_id: "o-oak" },
    positions: myPositions, admin_orgs: adminOrgs, society_orgs: role === "society" ? ["s-oakland-juvenil"] : [] }),
  org_tree: () => ok(role === "none" ? [] : orgs.map((o) => ({ ...o, managed: managed.has(o.id) }))),
  org_save: (a) => {
    const p = a.p; if (!p.id) { const o = O(p.kind, p.name, p.parent_id, p); delete o.id; o.id = id("o"); orgs.push(o); if (p.kind === "church") ["femenil","varonil","juvenil","infantil"].forEach((s) => orgs.push(O("society", "Sociedad " + s, o.id, { subtype: s }))); managed.add(o.id); window.__MOCK.calls.push(["org_save", p]); return ok(o.id); }
    Object.assign(orgs.find((o) => o.id === p.id), p); return ok(p.id);
  },
  person_save: (a) => {
    const p = a.p; window.__MOCK.calls.push(["person_save", p]);
    if (!p.first_name || !p.last_name) return err("Enter first and last name");
    if (!managed.has(p.church_id)) return err("Not allowed");
    if (p.id) { Object.assign(people.find((x) => x.id === p.id), p); return ok(p.id); }
    const n = P(p.church_id, p.first_name, p.last_name, p); n.id = id("p"); people.push(n); return ok(n.id);
  },
  person_photo_set: (a) => { window.__MOCK.calls.push(["photo", a]); if (!a.p_consent) return err("The person must give consent for the photo"); people.find((p) => p.id === a.p_person).photo_path = a.p_path; return ok(null); },
  family_save: (a) => { const f = { id: id("f"), church_id: a.p_church, name: a.p_name }; families.push(f); return ok(f.id); },
  membership_set: (a) => { window.__MOCK.calls.push(["membership", a]); const i = memberships.findIndex((m) => m.person_id === a.p_person && m.organization_id === a.p_org);
    if (a.p_on && i < 0) memberships.push({ person_id: a.p_person, organization_id: a.p_org }); if (!a.p_on && i >= 0) memberships.splice(i, 1); return ok(null); },
  society_suggestions: () => ok(people.filter((p) => p.birth_date && managed.has(p.church_id) && (new Date().getFullYear() - +p.birth_date.slice(0, 4)) >= 30 && memberships.some((m) => m.person_id === p.id && m.organization_id.endsWith("juvenil")))
    .map((p) => ({ person_id: p.id, person_name: p.first_name + " " + p.last_name, age: 32, church_id: p.church_id, from_society: "Sociedad Juvenil", reason: "Cumple 30 años o más" }))),
  position_assign: (a) => { const p = a.p; window.__MOCK.calls.push(["assign", p]); if (!canAppoint(p.organization_id, p.title)) return err("Not allowed");
    positions.filter((x) => x.organization_id === p.organization_id && x.title === p.title && !x.end_date).forEach((x) => (x.end_date = "today"));
    positions.push({ id: id("pos"), ...p }); if (p.title === "encargado") notifications.push({ id: id("n"), organization_id: "o-usa", title: "Nuevo Encargado local", body: name(p.person_id), created_at: new Date().toISOString() }); return ok("x"); },
  position_end: (a) => { if (!a.p_reason) return err("Enter the reason"); positions.find((p) => p.id === a.p_id).end_date = "today"; return ok(null); },
  directory: (a) => {
    const inScope = a.p_scope ? new Set(desc(a.p_scope)) : null;
    return ok(positions.filter((p) => !p.end_date).filter((p) => { const o = orgs.find((x) => x.id === p.organization_id); return (!a.p_subtype || o.subtype === a.p_subtype) && (!inScope || inScope.has(o.id)); })
      .map((p) => { const o = orgs.find((x) => x.id === p.organization_id); const ch = o.kind === "church" ? o : orgs.find((x) => x.id === o.parent_id);
        return { position_id: p.id, person_name: name(p.person_id), title: p.title, custom_title: p.custom_title || null, contact_email: p.contact_email || null, organization_id: o.id, org_name: o.name, org_kind: o.kind, subtype: o.subtype, church_name: ch && ch.kind === "church" ? ch.name : null, zone_name: "Zona Suroeste", country_name: "Administración Nacional Estados Unidos" }; }));
  },
};

export function createClient() {
  const listeners = [];
  return {
    auth: {
      getSession: async () => ok({ session: qs.get("out") ? null : { user: { id: "u-1" } } }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithOAuth: async () => { window.__signInCalled = true; return ok(null); },
      signOut: async () => { listeners.forEach((l) => l("SIGNED_OUT", null)); return ok(null); },
    },
    rpc: async (fn, args) => (RPC[fn] ? RPC[fn](args || {}) : err("mock: unknown rpc " + fn)),
    from: (t) => query(t),
    storage: { from: () => ({
      upload: async (path) => { window.__MOCK.calls.push(["upload", path]); return ok({ path }); },
      createSignedUrl: async (path) => ok({ signedUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }),
    }) },
  };
}
