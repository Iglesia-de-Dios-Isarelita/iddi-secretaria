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
// practice only, "Encargado Nacional (El Salvador)": a country whose zones have no officers
if (role === "natsv") orgs.push(O("national", "Administración Nacional El Salvador", intl.id, { id: "o-sv" }), O("zone", "Zona Central", "o-sv", { id: "o-zsv" }), O("church", "San Salvador", "o-zsv", { id: "o-ss", city: "San Salvador" }));
for (const c of [oak, lodi]) for (const [n, s] of [["Sociedad Femenil", "femenil"], ["Sociedad Varonil", "varonil"], ["Sociedad Juvenil", "juvenil"], ["Sociedad Infantil", "infantil"]])
  orgs.push(O("society", n, c.id, { id: `s-${c.name.toLowerCase()}-${s}`, subtype: s }));
const P = (church, first, last, extra = {}) => ({ id: extra.id || id("p"), church_id: church, first_name: first, last_name: last, sex: "M", birth_date: null, phone: null, email: null, status: "active", family_id: null, family_role: null, photo_path: null, ...extra });
const people = [
  P("o-oak", "Salomón", "Hernández", { id: "p-me" }), P("o-oak", "Ana", "Morales", { id: "p-ana", sex: "F", birth_date: "1994-03-01" }),
  P("o-oak", "Luis", "Castro", { id: "p-luis", birth_date: "2004-06-10" }), P("o-oak", "Marta", "Ríos", { id: "p-marta", sex: "F" }),
  P("o-lodi", "Pedro", "Gil", { id: "p-pedro" }), P("o-oak", "Daniel", "Pérez", { id: "p-dan" }),
];
if (role === "natsv") people.push(P("o-ss", "Óscar", "Melgar", { id: "p-osc" }), P("o-ss", "René", "Aguilar", { id: "p-rene" }));
if (role === "zone") people.push(P("o-lodi", "Tomás", "Reyes", { id: "p-tomas", rank_pending: true }));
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
window.__MOCK = { orgs, people, memberships, positions, families, notifications, calls: [],
  settings: { domains: [{ domain: "iddieua.org", active: true }, { domain: "iddioakland.org", active: true }, { domain: "iddisv.org", active: true }], admins: ["me@iddioakland.org", "superuser@iddioakland.org"] } };

const desc = (root) => { const out = [root]; for (let i = 0; i < out.length; i++) orgs.filter((o) => o.parent_id === out[i]).forEach((o) => out.push(o.id)); return out; };
const adminOrgs = { local: ["o-oak"], enc: ["o-oak"], zone: ["o-zsw"], natsv: ["o-sv"], master: ["o-int"], society: [], none: [], preacher: [], it: [] }[role];
const managed = new Set(adminOrgs.flatMap(desc));
const myPositions = {
  local: [{ id: "pos-1", title: "secretario", organization_id: "o-oak", kind: "church", org_name: "Oakland" }],
  enc: [{ id: "pos-2", title: "encargado", organization_id: "o-oak", kind: "church", org_name: "Oakland" }],
  zone: [{ id: "pos-z", title: "secretario", organization_id: "o-zsw", kind: "zone", org_name: "Zona Suroeste" }],
  natsv: [{ id: "pos-n", title: "encargado", organization_id: "o-sv", kind: "national", org_name: "Administración Nacional El Salvador" }],
  society: [{ id: "pos-3", title: "secretario", organization_id: "s-oakland-juvenil", kind: "society", org_name: "Sociedad Juvenil" }],
  master: [], none: [], preacher: [], it: [],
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
  if (["master", "zone", "natsv"].includes(role)) return true;
  const o = orgs.find((x) => x.id === org);
  if (role === "it") return o.kind !== "national" && desc("o-usa").includes(org) && o.id !== "o-usa";
  if (o.kind === "church" && ["encargado", "suplente"].includes(title)) return false;
  return role === "enc";
};
const feedback = [];
// change history, kept in this tab like everything else
const auditLog = [];
const logIt = (action, entity, id, details = {}, orgId = null) => auditLog.unshift({ at: new Date().toISOString(), who: role === "society" ? "Ana Morales" : "Salomón Hernández", action, entity, entity_id: id, details, organization_id: orgId, reason: details.reason || null });
if (window.__PRACTICE) {
  const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
  auditLog.push({ at: ago(3), who: "Salomón Hernández", action: "update", entity: "person", entity_id: "p-ana", details: {}, organization_id: "o-oak", reason: "Corrigió el teléfono" },
    { at: ago(26), who: "Daniel Pérez", action: "appoint", entity: "position", entity_id: "pos-5", details: {}, organization_id: "o-oak", reason: null },
    { at: ago(50), who: "Salomón Hernández", action: "create", entity: "person", entity_id: "p-luis", details: {}, organization_id: "o-oak", reason: null },
    { at: ago(75), who: "Joel Navarro", action: "appoint", entity: "position", entity_id: "pos-x", details: {}, organization_id: "o-zsw", reason: "Nombramiento de la zona" });
}
const whatOf = (r) => r.entity === "person" || r.entity === "membership" ? name(r.entity_id) : r.entity === "position" ? (() => { const p = positions.find((x) => x.id === r.entity_id); return p ? t2(p.title) + " · " + name(p.person_id) : null; })() : r.entity === "access" ? r.details.person_name || null : null;
const t2 = (x) => ({ encargado: "Encargado", suplente: "Suplente", secretario: "Secretario", tesorero: "Tesorero", lider: "Líder", otro: "Otro" }[x] || x);
const grants = [];
// release 3: services, meetings, ceremonies
const services = [], meetings = [], attendanceRows = [], meetingNotes = [], ceremonies = [], marriages = [];
const chEvents = [{ id: "ce-1", church_id: "o-oak", event_date: "1987-01-01", date_precision: "year", kind: "fundacion", title: "Fundación de la iglesia (práctica)", body: "Datos de ejemplo: aquí va quién la fundó y dónde se reunían.", link: null, is_public: false, created_name: "Salomón Hernández" }];
const isoD = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const dAdd = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoD(d); };
if (window.__PRACTICE) {
  const sat = (k) => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 1) % 7) - 7 * k); return isoD(d); };
  const S = [["La fe que vence", "puntos_de_fe", "p-dan", ["Hebreos 11:1", "1 Juan 5:4"]], ["El sembrador", "parabolas", "p-me", ["Mateo 13:3-9"]], ["Las setenta semanas", "profetico", "p-dan", ["Daniel 9:24-27"]],
    ["Id y predicad", "evangelismo", null, ["Marcos 16:15", "Romanos 10:14"]], ["El buen samaritano", "parabolas", "p-dan", ["Lucas 10:25-37"]], ["El día del Señor", "puntos_de_fe", "p-me", ["Éxodo 20:8-11", "Isaías 58:13"]]];
  S.forEach(([title, topic, pr, refs], k) => services.push({ id: "sv-" + k, church_id: "o-oak", service_date: sat(k), service_time: "10:00:00", service_type: "sabado", preacher_person: pr, preacher_name: pr ? null : "Hno. Joel Navarro (Lodi)",
    title, topic, men: 14 + k % 3, women: 18 + (k * 2) % 5, youth: 9 + k % 4, children: 7 + k % 3, visitors: k % 3, notes: null, presentation_file: null, presentation_link: null, citations: refs.map((r) => ({ reference: r, comment: null })) }));
  services.forEach((x, k) => Object.assign(x, { superintendent_person: k % 2 ? "p-dan" : "p-me", program: [{ kind: "canto", text: "Canto " + (12 + k) }, { kind: "oracion", person: "p-luis" }, { kind: "canto", text: "Canto " + (48 + k) }, { kind: "oracion", name: "Hno. Joel Navarro (Lodi)" },
    { kind: "predicacion" }, { kind: "canto", text: "Canto " + (101 + k) }, { kind: "lectura_ley", person: "p-dan", refs: ["Deuteronomio 6:4-7", "Salmos 119:2, 5, 7"] }, { kind: "ley", person: "p-luis" }] }));
  [["Las bestias de Daniel 7", "profetico", 0], ["La segunda venida", "profetico", 1], ["El hijo pródigo", "parabolas", 2]].forEach(([title, topic, k]) => services.push({ id: "sv-l" + k, church_id: "o-lodi", service_date: sat(k), service_time: "10:00:00", service_type: "sabado",
    preacher_person: null, preacher_name: "Hno. Joel Navarro", title, topic, men: 9, women: 11, youth: 6, children: 4, visitors: k, notes: null, presentation_file: null, presentation_link: null, citations: [{ reference: "Daniel 7:1", comment: null }] }));
  meetings.push({ id: "mt-1", organization_id: "o-oak", title: "Junta de directiva", kind: "directiva", first_date: dAdd(-30), start_time: "19:00:00", place: "Salón de la iglesia", repeat: "biweekly", until: null, notes: null },
    { id: "mt-2", organization_id: "s-oakland-juvenil", title: "Ensayo del coro juvenil", kind: "sociedad", first_date: dAdd(-20), start_time: "18:00:00", place: "Iglesia", repeat: "weekly", until: null, notes: null },
    { id: "mt-3", organization_id: "o-zsw", title: "Reunión de secretarios de zona", kind: "zona", first_date: dAdd(9), start_time: "10:00:00", place: "Iglesia de Lodi", repeat: "none", until: null, notes: null });
  ceremonies.push({ id: "cr-1", church_id: "o-oak", kind: "bautismo", ceremony_date: dAdd(-40), person_id: "p-luis", officiant: "Hno. Daniel Pérez", place: "Río Russian", parents: null, notes: null },
    { id: "cr-2", church_id: "o-oak", kind: "presentacion", ceremony_date: dAdd(-12), person_id: people.find((p) => p.first_name === "Isaac").id, officiant: "Hno. Daniel Pérez", place: "Iglesia de Oakland", parents: "Jonathan y Karla Flores", notes: null });
}
// release 4: library, circulars, literature
const libDocs = [], circs = [], circTargets = [], litItems = [], litOrders = [];
const ancOf = (oid) => { const out = []; let o = orgs.find((x) => x.id === oid); while (o) { out.push(o.id); o = orgs.find((x) => x.id === o.parent_id); } return out; };
const canPub = (oid) => managed.has(oid) && ["zone", "national", "international"].includes((orgs.find((o) => o.id === oid) || {}).kind);
const seesOrg = (oid) => role === "master" || (role === "society" ? ["s-oakland-juvenil"] : [...managed]).some((m) => ancOf(m).includes(oid));
const orgN = (oid) => (orgs.find((o) => o.id === oid) || {}).name;
if (window.__PRACTICE) {
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  libDocs.push({ id: "ld-1", organization_id: "o-usa", category: "acuerdo", title: "Uso del uniforme en cultos especiales", number: "CN-2026-014", session: "Concilio Nacional 2026", status: "vigente", lang: "es", published_on: dAdd(-60), description: "Aplica a coros y directivas." },
    { id: "ld-2", organization_id: "o-usa", category: "acuerdo", title: "Horario de la Santa Cena", number: "CN-2025-031", session: "Concilio Nacional 2025", status: "derogado", status_note: "Reemplazado por CN-2026-003", lang: "es", published_on: dAdd(-400) },
    { id: "ld-3", organization_id: "o-zsw", category: "leccion", title: "Lección de Escuela Sabática", period: "2027 · 1er trimestre", status: "vigente", lang: "ambos", published_on: dAdd(-5), link: "https://drive.google.com/" },
    { id: "ld-4", organization_id: "o-int", category: "doctrinal", title: "Manual de doctrina: puntos de fe", status: "vigente", lang: "es", published_on: dAdd(-200) },
    { id: "ld-5", organization_id: "o-zsw", category: "reglamento", title: "Reglamento de la Sociedad Juvenil de zona", number: "CZ-R-2026-001", status: "vigente", lang: "es", published_on: dAdd(-90) });
  circs.push({ id: "ci-1", organization_id: "o-zsw", number: "CIR-CZ-2026-007", title: "Convención de zona en Lodi", body: "Amados hermanos:\n\nLes recordamos que la convención de zona será en Lodi. Favor de confirmar cuántos hermanos asistirán.\n\nPaz a vosotros.", audience: "all", ack_by: dAdd(10), sent_at: ago(3), sent_by_name: "Joel Navarro" },
    { id: "ci-2", organization_id: "o-usa", number: "CIR-CN-2026-021", title: "Informe anual de membresía", body: "Cada iglesia debe enviar su informe anual antes del 31 de enero.", audience: "all", ack_by: null, sent_at: ago(15), sent_by_name: "Secretaría Nacional" });
  orgs.filter((o) => o.kind === "church").forEach((c) => { circTargets.push({ circular_id: "ci-1", church_id: c.id, read_at: c.id === "o-lodi" ? ago(2) : null, ack_at: c.id === "o-lodi" ? ago(2) : null, ack_name: c.id === "o-lodi" ? "Ruth Medina" : null });
    circTargets.push({ circular_id: "ci-2", church_id: c.id, read_at: ago(10), ack_at: ago(10), ack_name: "Salomón Hernández", ack_note: "Se leyó el sábado" }); });
  litItems.push({ id: "li-1", organization_id: "o-zsw", name: "Lección de Escuela Sabática · 1er trimestre 2027", code: "ES-27-1", price: 3.5, lang: "es", active: true },
    { id: "li-2", organization_id: "o-zsw", name: "Lección para niños · 1er trimestre 2027", code: "EN-27-1", price: 2.75, lang: "es", active: true },
    { id: "li-3", organization_id: "o-usa", name: "Himnario «Cantad alegres»", code: "HIM-01", price: 12, lang: "es", active: true });
  litOrders.push({ id: "lo-1", number: "LIT-2026-0003", church_id: "o-oak", supplier_id: "o-zsw", status: "despachado", notes: null, supplier_note: "Enviado por correo", created_at: ago(9), updated_at: ago(2), created_name: "Salomón Hernández",
    lines: [{ name: "Lección de Escuela Sabática · 4º trimestre 2026", quantity: 30, price: 3.5 }] });
}
const TOPICS_P = ["profetico", "evangelismo", "puntos_de_fe", "parabolas"];
const occurrences = (m, from, to) => { const out = []; let d = new Date(m.first_date + "T12:00:00"); const end = new Date((m.until && m.until < to ? m.until : to) + "T12:00:00");
  for (let i = 0; i < 400 && d <= end; i++) { const s = isoD(d); if (s >= from) out.push(s); if (m.repeat === "none") break; if (m.repeat === "monthly") d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + (m.repeat === "weekly" ? 7 : 14)); } return out; };
const ancestorsOf = (oid) => { const out = []; let o = orgs.find((x) => x.id === oid); while (o) { out.push(o.id); o = orgs.find((x) => x.id === o.parent_id); } return out; };
const canWriteOrg = (oid) => managed.has(oid) || (role === "society" && oid === "s-oakland-juvenil");
const blocked = new Map();
// release 7 state
const roll = {}, rollTaken = {}, svVisitors = {}, visitors = [], followups = [], assignments = [], away = [], notices = [], transfers = [], minutes = [], agreements = [];
const AGES = { infantil: [0, 12, null], juvenil: [13, 29, null], femenil: [30, null, "F"], varonil: [30, null, "M"] };
orgs.filter((o) => o.kind === "society" && AGES[o.subtype]).forEach((o) => { const [x, y, z] = AGES[o.subtype]; Object.assign(o, { age_min: x, age_max: y, sex_rule: z }); });
const societyFor = (church, age, sex) => { if (age == null) return null; const c = orgs.filter((o) => o.parent_id === church && o.kind === "society" && (o.age_min == null || age >= o.age_min) && (o.age_max == null || age <= o.age_max) && (!o.sex_rule || o.sex_rule === sex));
  c.sort((x, y) => ((x.age_max ?? 120) - (x.age_min ?? 0)) - ((y.age_max ?? 120) - (y.age_min ?? 0))); return c[0] ? c[0].id : null; };
const myAssign = () => assignments.filter((x) => x.preacher_person === "p-me");
if (window.__PRACTICE) {
  people.find((p) => p.id === "p-dan").preaches = true; people.find((p) => p.id === "p-me").preaches = true;
  minutes.push({ id: "mn-1", organization_id: "o-oak", meeting_date: dAdd(-20), title: "Junta de directiva", attendees: "Hno. Daniel Pérez, Hno. Salomón Hernández, Hna. Marta Ríos", body: "Se oró y se leyó el acta anterior. Se habló del techo del salón y de la convención de zona." });
  agreements.push({ id: "ag-1", minute_id: "mn-1", organization_id: "o-oak", number: "AL-" + dAdd(-20).slice(0, 4) + "-001", body: "Pedir tres presupuestos para reparar el techo del salón.", status: "vigente" },
    { id: "ag-2", minute_id: "mn-1", organization_id: "o-oak", number: "AL-" + dAdd(-20).slice(0, 4) + "-002", body: "Enviar a la zona la lista de hermanos que van a la convención.", status: "cumplido" });
  transfers.push({ id: "tr-1", person_id: "p-pedro", from_church: "o-lodi", to_church: "o-oak", status: "pendiente", note: "Se mudó a Oakland por trabajo", requested_at: new Date(Date.now() - 2 * 864e5).toISOString(), requested_name: "Ruth Medina" });
  const jose = people.find((p) => p.first_name === "José"), elena = people.find((p) => p.first_name === "Elena");
  if (jose && elena) marriages.push({ id: "mr-1", church_id: "o-oak", marriage_date: dAdd(-75), spouse1_id: jose.id, spouse1_name: null, spouse2_id: elena.id, spouse2_name: null,
    officiant: "Hno. Daniel Pérez", witness1: "Ricardo López", witness2: "Carmen López", license_no: null, place: "Iglesia de Oakland", notes: null });
  const lodiP = people.find((p) => p.church_id === "o-lodi"); if (lodiP) lodiP.preaches = true;
  assignments.push({ id: "pa-1", church_id: "o-lodi", service_date: dAdd(7), service_time: "10:00:00", service_type: "sabado", preacher_person: "p-me", status: "pendiente", note: "Tema: la fe", requested_name: "Ruth Medina" });
  notices.push({ id: "n-1", person_id: "p-me", title: "Le piden predicar en Lodi", body: dAdd(7), created_at: new Date().toISOString(), read_at: null });
  visitors.push({ id: "vi-1", church_id: "o-oak", first_name: "Marcos", last_name: "Rivas", age: 34, sex: "M", phone: "(510) 555-0199", visits: 1, last_seen: dAdd(-7) },
    { id: "vi-2", church_id: "o-oak", first_name: "Emma", last_name: "Rivas", age: 9, sex: "F", phone: null, visits: 3, last_seen: dAdd(-7) });
  followups.push({ id: "fu-1", church_id: "o-oak", society_id: "s-oakland-varonil", kind: "visita", visitor_id: "vi-1", status: "pendiente", created_at: new Date(Date.now() - 9 * 864e5).toISOString() },
    { id: "fu-2", church_id: "o-oak", society_id: "s-oakland-infantil", kind: "visita", visitor_id: "vi-2", status: "contactado", note: "Llamamos a su mamá", created_at: new Date(Date.now() - 3 * 864e5).toISOString() });
  const last = services.filter((x) => x.church_id === "o-oak").sort((x, y) => y.service_date.localeCompare(x.service_date))[1];
  if (last) { roll[last.id] = people.filter((p) => p.church_id === "o-oak").slice(0, 30).map((p) => p.id); rollTaken[last.id] = { present: roll[last.id].length, visitors: 2 }; svVisitors[last.id] = ["vi-1", "vi-2"]; }
  // the Sociedad Juvenil example: three of its own services, one roll call still to take, visitors to follow up
  if (role === "society") {
    const sat = (k) => dAdd(-((new Date().getDay() + 1) % 7) - 7 * k);
    [["Jóvenes con propósito", "evangelismo", 4, 5, 2], ["La parábola de los talentos", "parabolas", 3, 5, 1], ["Daniel y sus amigos", "profetico", 4, 4, 0]].forEach(([title, topic, m, w, v], k) =>
      services.push({ ...last, id: "sv-j" + k, society_id: "s-oakland-juvenil", service_date: sat(k), service_time: "16:00:00", title, topic, men: 0, women: 0, youth: m + w, children: 0, visitors: v }));
    const mine = memberships.filter((x) => x.organization_id === "s-oakland-juvenil").map((x) => x.person_id);
    [1, 2].forEach((k) => { roll["sv-j" + k] = mine.slice(0, 8 - k); rollTaken["sv-j" + k] = { present: 8 - k, visitors: 2 - k }; });
    visitors.push({ ...visitors[0], id: "vi-j1", first_name: "Kevin", last_name: "Portillo", age: 19 }, { ...visitors[0], id: "vi-j2", first_name: "Emily", last_name: "Rosales", age: 17, sex: "F" });
    followups.push({ id: "fu-j1", church_id: "o-oak", society_id: "s-oakland-juvenil", kind: "visita", visitor_id: "vi-j1", status: "pendiente", created_at: new Date(Date.now() - 8 * 864e5).toISOString() },
      { id: "fu-j2", church_id: "o-oak", society_id: "s-oakland-juvenil", kind: "visita", visitor_id: "vi-j2", status: "contactado", note: "Quiere venir al ensayo del coro", created_at: new Date(Date.now() - 2 * 864e5).toISOString() });
  }
}
const RPC = {
  report_stats: (a) => { const ch = orgs.filter((o) => o.kind === "church" && desc(a.p_org).includes(o.id) && (managed.has(o.id)));
    const mon = []; for (let d = a.p_from.slice(0, 7); d <= (a.p_to < dAdd(0) ? a.p_to : dAdd(0)).slice(0, 7); ) { mon.push(d); const x = new Date(d + "-15"); x.setMonth(x.getMonth() + 1); d = isoD(x).slice(0, 7); }
    return ok(ch.map((c) => { const sv = services.filter((x) => x.church_id === c.id && x.service_date >= a.p_from && x.service_date <= a.p_to); const att = sv.reduce((s2, x) => s2 + x.men + x.women + x.youth + x.children + x.visitors, 0);
      const months = new Set(sv.map((x) => x.service_date.slice(0, 7)));
      return { church_id: c.id, church: c.name, zone: orgN(c.parent_id), members: people.filter((p) => p.church_id === c.id && p.status === "active").length, new_members: c.id === "o-oak" ? 2 : 0,
        baptisms: ceremonies.filter((x) => x.church_id === c.id && x.kind === "bautismo" && x.ceremony_date >= a.p_from && x.ceremony_date <= a.p_to).length,
        presentations: ceremonies.filter((x) => x.church_id === c.id && x.kind === "presentacion" && x.ceremony_date >= a.p_from && x.ceremony_date <= a.p_to).length,
        services: sv.length, attendance: att, avg_attendance: sv.length ? Math.round(att / sv.length) : 0, visitors: sv.reduce((s2, x) => s2 + x.visitors, 0), meetings: c.id === "o-oak" ? 3 : 0,
        circulars_pending: circTargets.filter((x) => x.church_id === c.id && !x.ack_at).length, last_service: services.filter((x) => x.church_id === c.id).map((x) => x.service_date).sort().pop() || null,
        months_missing: mon.filter((m) => !months.has(m)).length, months: mon.length }; })); },
  report_trends: (a) => { const ch = new Set(orgs.filter((o) => o.kind === "church" && desc(a.p_org).includes(o.id)).map((o) => o.id)); const out = [];
    for (let i = a.p_months - 1; i >= 0; i--) { const x = new Date(); x.setDate(15); x.setMonth(x.getMonth() - i); const m = isoD(x).slice(0, 7); const sv = services.filter((s2) => ch.has(s2.church_id) && s2.service_date.startsWith(m));
      const seed = (i * 7 + 3) % 5; const fake = !sv.length && i > 1 && window.__PRACTICE ? 3 + seed : 0;
      out.push({ month: m + "-01", services: sv.length + fake, avg_attendance: sv.length ? Math.round(sv.reduce((s2, y) => s2 + y.men + y.women + y.youth + y.children + y.visitors, 0) / sv.length) : fake ? 44 + seed * 3 : 0,
        visitors: sv.reduce((s2, y) => s2 + y.visitors, 0) + (fake ? seed : 0), baptisms: ceremonies.filter((c) => ch.has(c.church_id) && c.kind === "bautismo" && c.ceremony_date.startsWith(m)).length, new_members: fake ? seed % 2 : 0,
        profetico: sv.filter((y) => y.topic === "profetico").length + (fake ? 1 : 0), evangelismo: sv.filter((y) => y.topic === "evangelismo").length + (fake && seed > 2 ? 1 : 0),
        puntos_de_fe: sv.filter((y) => y.topic === "puntos_de_fe").length + (fake ? 1 : 0), parabolas: sv.filter((y) => y.topic === "parabolas").length + (fake ? seed % 2 : 0), sin_tema: sv.filter((y) => !y.topic).length }); }
    return ok(out); },
  report_topics: (a) => ok(orgs.filter((o) => o.kind === "church" && desc(a.p_org).includes(o.id)).map((c) => { const sv = services.filter((x) => x.church_id === c.id); const r = { church_id: c.id, church: c.name, zone: orgN(c.parent_id), services: sv.length };
    TOPICS_P.forEach((k) => { const l = sv.filter((x) => x.topic === k); r[k] = l.length; r["last_" + k] = l.map((x) => x.service_date).sort().pop() || null; }); return r; })),
  library_list: (a) => ok(libDocs.filter((d) => !d.removed && seesOrg(d.organization_id) && (!a.p_category || d.category === a.p_category)
      && (!a.p_q || [d.title, d.number, d.description, d.session].join(" ").toLowerCase().includes(a.p_q.toLowerCase())))
    .sort((x, y) => y.published_on.localeCompare(x.published_on)).map((d) => ({ ...d, org_name: orgN(d.organization_id), has_file: !!d.file_id, can_edit: canPub(d.organization_id) }))),
  library_save: (a) => { const p = a.p; window.__MOCK.calls.push(["library", p]); const old = libDocs.find((d) => d.id === p.id); const org = old ? old.organization_id : p.organization_id;
    if (!canPub(org)) return err("Not allowed"); if (!p.title) return err("Enter the title"); if (p.status === "derogado" && !p.status_note) return err("Say why it was repealed");
    let num = p.number; if (!num && ["acuerdo", "reglamento"].includes(p.category)) num = "CZ-" + (p.category === "reglamento" ? "R-" : "") + new Date().getFullYear() + "-" + String(libDocs.length + 1).padStart(3, "0");
    if (old) Object.assign(old, { ...p, number: num || null, file_id: p.file_id || old.file_id }); else libDocs.push({ ...p, id: id("ld"), organization_id: org, number: num || null, status: "vigente" }); return ok("ld"); },
  library_remove: (a) => { libDocs.find((d) => d.id === a.p_id).removed = true; return ok(null); },
  circulars_inbox: (a) => ok(circTargets.filter((x) => x.church_id === a.p_church).map((x) => { const c = circs.find((y) => y.id === x.circular_id);
    return { ...c, org_name: orgN(c.organization_id), has_file: !!c.file_id, read_at: x.read_at, ack_at: x.ack_at, ack_name: x.ack_name, ack_note: x.ack_note, can_ack: managed.has(a.p_church) }; })
    .sort((x, y) => y.sent_at.localeCompare(x.sent_at))),
  circular_mark_read: (a) => { const x = circTargets.find((y) => y.circular_id === a.p_id && y.church_id === a.p_church); if (x && !x.read_at) x.read_at = new Date().toISOString(); return ok(null); },
  circular_ack: (a) => { window.__MOCK.calls.push(["ack", a]); if (!managed.has(a.p_church)) return err("Not allowed"); const x = circTargets.find((y) => y.circular_id === a.p_id && y.church_id === a.p_church);
    if (x.ack_at) return err("Already acknowledged"); Object.assign(x, { ack_at: new Date().toISOString(), read_at: x.read_at || new Date().toISOString(), ack_name: name("p-me"), ack_note: a.p_note }); return ok(null); },
  circulars_sent: (a) => ok(circs.filter((c) => desc(a.p_org).includes(c.organization_id) && managed.has(c.organization_id)).sort((x, y) => y.sent_at.localeCompare(x.sent_at)).map((c) => {
    const tg = circTargets.filter((x) => x.circular_id === c.id); return { ...c, org_name: orgN(c.organization_id), has_file: !!c.file_id, churches: tg.length, acknowledged: tg.filter((x) => x.ack_at).length, can_edit: canPub(c.organization_id) }; })),
  circular_targets_list: (a) => ok(circTargets.filter((x) => x.circular_id === a.p_id).map((x) => { const c = orgs.find((o) => o.id === x.church_id); return { ...x, church: c.name, zone: orgN(c.parent_id) }; })
    .sort((x, y) => (!!x.ack_at - !!y.ack_at) || x.church.localeCompare(y.church))),
  circular_send: (a) => { const p = a.p; window.__MOCK.calls.push(["circular", p]); if (!canPub(p.organization_id)) return err("Not allowed"); if (!p.title || !p.body) return err("Enter the title and the text");
    const list = orgs.filter((o) => o.kind === "church" && desc(p.organization_id).includes(o.id) && (p.audience === "all" || p.churches.includes(o.id))); if (!list.length) return err("Choose at least one church");
    const cid = id("ci"); circs.push({ id: cid, organization_id: p.organization_id, number: "CIR-CZ-" + new Date().getFullYear() + "-" + String(circs.length + 8).padStart(3, "0"), title: p.title, body: p.body, audience: p.audience, ack_by: p.ack_by, link: p.link || null, file_id: p.file_id, sent_at: new Date().toISOString(), sent_by_name: name("p-me") });
    list.forEach((c) => circTargets.push({ circular_id: cid, church_id: c.id })); return ok(cid); },
  circular_withdraw: (a) => { Object.assign(circs.find((c) => c.id === a.p_id), { withdrawn_at: new Date().toISOString(), withdrawn_reason: a.p_reason }); return ok(null); },
  literature_items_list: (a) => ok(litItems.filter((i) => (ancOf(a.p_org).includes(i.organization_id)) && (i.active || canPub(i.organization_id))).map((i) => ({ ...i, org_name: orgN(i.organization_id), can_edit: canPub(i.organization_id) }))),
  literature_item_save: (a) => { const p = a.p; if (!canPub(p.organization_id)) return err("Not allowed"); const old = litItems.find((i) => i.id === p.id);
    const row = { ...p, price: p.price === "" || p.price == null ? null : +p.price }; if (old) Object.assign(old, row); else litItems.push({ ...row, id: id("li") }); return ok("li"); },
  literature_order_save: (a) => { const p = a.p; window.__MOCK.calls.push(["order", p]); if (!managed.has(p.church_id)) return err("Not allowed");
    const lines = p.lines.map((l) => { const it = litItems.find((i) => i.id === l.item_id); return it ? { name: it.name, quantity: l.quantity, price: it.price } : { name: l.name, quantity: l.quantity, price: null }; });
    litOrders.unshift({ id: id("lo"), number: "LIT-" + new Date().getFullYear() + "-" + String(litOrders.length + 4).padStart(4, "0"), church_id: p.church_id, supplier_id: p.supplier_id, status: "enviado", notes: p.notes || null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), created_name: name("p-me"), lines }); return ok("lo"); },
  literature_order_status: (a) => { window.__MOCK.calls.push(["order_status", a]); const o = litOrders.find((x) => x.id === a.p_id);
    if (["preparando", "despachado"].includes(a.p_status) && !managed.has(o.supplier_id)) return err("Not allowed"); if (a.p_status === "recibido" && !managed.has(o.church_id)) return err("Not allowed");
    Object.assign(o, { status: a.p_status, updated_at: new Date().toISOString(), supplier_note: managed.has(o.supplier_id) && a.p_note ? a.p_note : o.supplier_note }); return ok(null); },
  literature_orders_list: (a) => ok(litOrders.filter((o) => a.p_side === "supplier" ? o.supplier_id === a.p_org : desc(a.p_org).includes(o.church_id)).map((o) => ({ ...o, church: orgN(o.church_id), supplier: orgN(o.supplier_id),
    total: o.lines.some((l) => l.price != null) ? o.lines.reduce((s2, l) => s2 + (l.price || 0) * l.quantity, 0) : null, can_supply: managed.has(o.supplier_id), can_receive: managed.has(o.church_id) }))),
  services_list: (a) => { const sc = new Set(desc(a.p_org)); return ok(services.filter((x) => sc.has(x.church_id) && x.service_date >= a.p_from && x.service_date <= a.p_to)
    .sort((x, y) => y.service_date.localeCompare(x.service_date)).map((x) => ({ ...x, church: (orgs.find((o) => o.id === x.church_id) || {}).name, preacher: x.preacher_person ? name(x.preacher_person) : x.preacher_name, total: x.men + x.women + x.youth + x.children + x.visitors }))); },
  service_save: (a) => { const p = a.p; window.__MOCK.calls.push(["service", p]);
    if (!(p.citations || []).length || !p.citations[0].reference) return err("Enter at least the first Bible citation");
    if (!p.preacher_person && !p.preacher_name) return err("Choose who preached");
    const row = { ...p, church_id: p.church_id || (services.find((x) => x.id === p.id) || {}).church_id, preacher_name: p.preacher_person ? null : p.preacher_name, preacher_person: p.preacher_person || null };
    if (!managed.has(row.church_id)) return err("Not allowed");
    if (p.id) Object.assign(services.find((x) => x.id === p.id), row); else { row.id = id("sv"); services.push(row); }
    logIt(p.id ? "service_update" : "service_add", "organization", row.church_id, {}, row.church_id); return ok(row.id || p.id); },
  service_delete: (a) => { if (!a.p_reason) return err("Enter the reason"); services.splice(services.findIndex((x) => x.id === a.p_id), 1); return ok(null); },
  meetings_list: (a) => { const mine = new Set([...desc(a.p_org), ...ancestorsOf(a.p_org)]); const out = [];
    for (const m of meetings.filter((x) => !x.cancelled && mine.has(x.organization_id))) for (const d of occurrences(m, a.p_from, a.p_to)) {
      const present = attendanceRows.filter((r) => r.meeting_id === m.id && r.occurrence === d).length, n = meetingNotes.find((r) => r.meeting_id === m.id && r.occurrence === d);
      out.push({ meeting_id: m.id, occurrence: d, title: m.title, kind: m.kind, start_time: m.start_time, place: m.place, repeat: m.repeat, until: m.until, notes: m.notes, organization_id: m.organization_id,
        org_name: (orgs.find((o) => o.id === m.organization_id) || {}).name, present, visitors: n ? n.visitors : 0, can_edit: canWriteOrg(m.organization_id) }); }
    return ok(out.sort((x, y) => x.occurrence.localeCompare(y.occurrence))); },
  meeting_save: (a) => { const p = a.p; window.__MOCK.calls.push(["meeting", p]); const org = p.id ? meetings.find((x) => x.id === p.id).organization_id : p.organization_id;
    if (!canWriteOrg(org)) return err("Not allowed"); if (!p.title || !p.first_date) return err("Enter the name and the date");
    if (p.id) Object.assign(meetings.find((x) => x.id === p.id), { ...p, organization_id: org, until: p.repeat === "none" ? null : p.until || null }); else meetings.push({ ...p, id: id("mt"), until: p.repeat === "none" ? null : p.until || null });
    return ok("mt"); },
  meeting_cancel: (a) => { meetings.find((x) => x.id === a.p_id).cancelled = true; return ok(null); },
  meeting_people: (a) => { const m = meetings.find((x) => x.id === a.p_id); const o = orgs.find((x) => x.id === m.organization_id);
    const list = o.kind === "church" ? people.filter((p) => p.church_id === o.id && p.status === "active") : o.kind === "society" ? people.filter((p) => memberships.some((x) => x.person_id === p.id && x.organization_id === o.id))
      : people.filter((p) => positions.some((x) => x.person_id === p.id && !x.end_date && desc(o.id).includes(x.organization_id)));
    return ok(list.map((p) => ({ person_id: p.id, name: p.first_name + " " + p.last_name, church: (orgs.find((x) => x.id === p.church_id) || {}).name, present: attendanceRows.some((r) => r.meeting_id === m.id && r.occurrence === a.p_occurrence && r.person_id === p.id) }))); },
  meeting_attendance_set: (a) => { window.__MOCK.calls.push(["attendance", a]); if (a.p_occurrence > dAdd(0)) return err("Take attendance on the day or after");
    for (let i = attendanceRows.length - 1; i >= 0; i--) if (attendanceRows[i].meeting_id === a.p_id && attendanceRows[i].occurrence === a.p_occurrence) attendanceRows.splice(i, 1);
    a.p_present.forEach((pid) => attendanceRows.push({ meeting_id: a.p_id, occurrence: a.p_occurrence, person_id: pid }));
    const n = meetingNotes.find((r) => r.meeting_id === a.p_id && r.occurrence === a.p_occurrence); if (n) Object.assign(n, { visitors: a.p_visitors, notes: a.p_notes }); else meetingNotes.push({ meeting_id: a.p_id, occurrence: a.p_occurrence, visitors: a.p_visitors, notes: a.p_notes });
    return ok(null); },
  meeting_notes_get: (a) => ok(meetingNotes.find((r) => r.meeting_id === a.p_id && r.occurrence === a.p_occurrence) || null),
  push_subscribe: (a) => { (window.__pushCalls ||= []).push(["push_subscribe", a]); return ok(null); }, push_unsubscribe: (a) => { (window.__pushCalls ||= []).push(["push_unsubscribe", a]); return ok(null); },
  // Historia de la iglesia
  church_timeline: (a) => { const c = a.p_church, edit = managed.has(c), byYear = (dates, kind, one, many) => Object.entries(dates.reduce((m, d) => ((m[d.slice(0, 4)] = (m[d.slice(0, 4)] || 0) + 1), m), {}))
      .map(([y, n]) => ({ id: null, source: kind, event_date: `${y}-12-31`, date_precision: "year", kind, title: `${n} ${n === 1 ? one : many}`, body: null, link: null, is_public: false, created_name: null, can_edit: false }));
    const rows = [...chEvents.filter((e) => e.church_id === c && !e.removed_at).map((e) => ({ ...e, source: "evento", can_edit: edit })),
      ...positions.filter((x) => x.organization_id === c && ["encargado", "suplente"].includes(x.title)).map((x) => ({ id: x.id, source: "encargado", event_date: x.start_date || "2015-02-01", date_precision: "day", kind: "encargado",
        title: name(x.person_id) + (x.title === "suplente" ? " · Suplente" : ""), body: null, link: null, is_public: false, created_name: null, can_edit: false })),
      ...byYear(people.filter((x) => x.church_id === c && x.baptism_date).map((x) => x.baptism_date), "bautismos", "bautismo", "bautismos"),
      ...byYear(marriages.filter((m) => m.church_id === c && !m.removed_at).map((m) => m.marriage_date), "matrimonios", "matrimonio", "matrimonios")];
    return ok(rows.sort((x, y) => y.event_date.localeCompare(x.event_date))); },
  church_event_save: (a) => { const p = a.p; window.__MOCK.calls.push(["church_event_save", p]); const c = p.id ? chEvents.find((e) => e.id === p.id).church_id : p.church_id;
    if (!managed.has(c)) return err("Not allowed"); if (!p.title) return err("Enter the title"); if (p.link && !p.link.startsWith("https://")) return err("The link must start with https://");
    const row = { church_id: c, event_date: p.event_date, date_precision: p.date_precision || "day", kind: p.kind || "otro", title: p.title, body: p.body || null, link: p.link || null, is_public: !!p.is_public };
    if (p.id) Object.assign(chEvents.find((e) => e.id === p.id), row); else chEvents.push({ ...row, id: id("ce"), created_name: name("p-me") }); return ok("ce"); },
  church_event_remove: (a) => { window.__MOCK.calls.push(["church_event_remove", a]); if (!a.p_reason) return err("Enter the reason"); chEvents.find((e) => e.id === a.p_id).removed_at = new Date().toISOString(); return ok(null); },
  ceremonies_list: (a) => { const sc = new Set(desc(a.p_org)); return ok(ceremonies.filter((c) => sc.has(c.church_id) && (!a.p_year || +c.ceremony_date.slice(0, 4) === a.p_year)).sort((x, y) => y.ceremony_date.localeCompare(x.ceremony_date))
    .map((c) => ({ ...c, person: name(c.person_id), church: (orgs.find((o) => o.id === c.church_id) || {}).name }))); },
  ceremony_save: (a) => { const p = a.p; window.__MOCK.calls.push(["ceremony", p]); const per = people.find((x) => x.id === p.person_id); if (!per || !managed.has(per.church_id)) return err("Not allowed");
    if (p.id) Object.assign(ceremonies.find((x) => x.id === p.id), p); else ceremonies.push({ ...p, id: id("cr"), church_id: per.church_id });
    if (p.kind === "bautismo") { per.baptism_date = p.ceremony_date; per.baptism_place = p.place || per.baptism_place; } else per.presentation_date = p.ceremony_date;
    return ok("cr"); },
  marriages_list: (a) => { const sc = new Set(desc(a.p_org)); const sn = (pid, n) => (pid ? name(pid) : n);
    return ok(marriages.filter((m) => !m.removed && sc.has(m.church_id) && (!a.p_year || +m.marriage_date.slice(0, 4) === a.p_year)).sort((x, y) => y.marriage_date.localeCompare(x.marriage_date))
      .map((m) => ({ ...m, spouse1: sn(m.spouse1_id, m.spouse1_name), spouse2: sn(m.spouse2_id, m.spouse2_name), church: (orgs.find((o) => o.id === m.church_id) || {}).name }))); },
  marriage_save: (a) => { const p = a.p; window.__MOCK.calls.push(["marriage", p]); const ch = p.id ? (marriages.find((x) => x.id === p.id) || {}).church_id : p.church_id;
    if (!ch || !managed.has(ch)) return err("Not allowed"); if (!p.marriage_date) return err("Choose the date"); if (p.marriage_date > dAdd(0)) return err("Record it after it happens");
    if ((!p.spouse1_id && !p.spouse1_name) || (!p.spouse2_id && !p.spouse2_name)) return err("Enter both spouses"); if (p.spouse1_id && p.spouse1_id === p.spouse2_id) return err("Choose two different people");
    const row = { ...p, church_id: ch, spouse1_name: p.spouse1_id ? null : p.spouse1_name, spouse2_name: p.spouse2_id ? null : p.spouse2_name };
    if (p.id) Object.assign(marriages.find((x) => x.id === p.id), row); else marriages.push({ ...row, id: id("mr") }); return ok("mr"); },
  marriage_remove: (a) => { window.__MOCK.calls.push(["marriage_remove", a]); const m = marriages.find((x) => x.id === a.p_id); if (!m) return err("Not found");
    if (!managed.has(m.church_id)) return err("Not allowed"); if ((a.p_reason || "").trim().length < 3) return err("Say why"); m.removed = true; return ok(null); },
  person_marriages: (a) => ok(marriages.filter((m) => !m.removed && (m.spouse1_id === a.p_person || m.spouse2_id === a.p_person)).map((m) => {
    const other = m.spouse1_id === a.p_person ? 2 : 1; return { id: m.id, marriage_date: m.marriage_date, spouse_id: m["spouse" + other + "_id"], spouse: m["spouse" + other + "_id"] ? name(m["spouse" + other + "_id"]) : m["spouse" + other + "_name"],
      church: (orgs.find((o) => o.id === m.church_id) || {}).name, place: m.place }; })),
  churches_all: () => ok(orgs.filter((o) => o.kind === "church").map((o) => ({ id: o.id, name: o.name, zone: orgN(o.parent_id), country: orgN((orgs.find((z) => z.id === o.parent_id) || {}).parent_id) }))),
  transfers_list: (a) => { const d = desc(a.p_org); return ok(transfers.filter((x) => d.includes(x.from_church) || d.includes(x.to_church)).map((x) => { const pe = people.find((p) => p.id === x.person_id) || {};
    return { ...x, person: name(x.person_id), birth_date: pe.birth_date, from_name: orgN(x.from_church), to_name: orgN(x.to_church), can_decide: x.status === "pendiente" && managed.has(x.to_church),
      can_cancel: x.status === "pendiente" && managed.has(x.from_church), direction: d.includes(x.to_church) ? "in" : "out" }; }).sort((x, y) => (y.status === "pendiente") - (x.status === "pendiente") || y.requested_at.localeCompare(x.requested_at))); },
  transfer_request: (a) => { window.__MOCK.calls.push(["transfer", a]); const pe = people.find((p) => p.id === a.p_person); if (!pe || !managed.has(pe.church_id)) return err("Not allowed");
    if (pe.status !== "active") return err("Only active members can be transferred"); if (!a.p_to || a.p_to === pe.church_id) return err("Choose the church that receives the member");
    if (transfers.some((x) => x.person_id === pe.id && x.status === "pendiente")) return err("This member already has a transfer waiting");
    transfers.push({ id: id("tr"), person_id: pe.id, from_church: pe.church_id, to_church: a.p_to, status: "pendiente", note: a.p_note, requested_at: new Date().toISOString(), requested_name: name("p-me") }); return ok("tr"); },
  transfer_cancel: (a) => { window.__MOCK.calls.push(["transfer_cancel", a]); Object.assign(transfers.find((x) => x.id === a.p_id), { status: "cancelado", decided_at: new Date().toISOString(), decision_note: a.p_reason }); return ok(null); },
  transfer_decide: (a) => { window.__MOCK.calls.push(["transfer_decide", a]); const x = transfers.find((y) => y.id === a.p_id); if (!x || !managed.has(x.to_church)) return err("Not allowed");
    if (!a.p_accept && !a.p_note) return err("Enter the reason");
    Object.assign(x, { status: a.p_accept ? "aceptado" : "rechazado", decided_at: new Date().toISOString(), decided_name: name("p-me"), decision_note: a.p_note });
    if (a.p_accept) { const pe = people.find((p) => p.id === x.person_id); pe.came_from = orgN(pe.church_id); pe.church_id = x.to_church; pe.family_id = null; } return ok(null); },
  minutes_list: (a) => { const ok2 = managed.has(a.p_org) || myPositions.some((x) => x.organization_id === a.p_org); if (!ok2) return err("Not allowed");
    return ok(minutes.filter((m) => m.organization_id === a.p_org && !m.removed && (!a.p_year || +m.meeting_date.slice(0, 4) === a.p_year)).sort((x, y) => y.meeting_date.localeCompare(x.meeting_date))
      .map((m) => ({ ...m, org_name: orgN(m.organization_id), created_name: name("p-me"), can_edit: true, agreements: agreements.filter((g) => g.minute_id === m.id).sort((x, y) => x.number.localeCompare(y.number)) }))); },
  agreements_list: (a) => ok(agreements.filter((g) => g.organization_id === a.p_org && (!a.p_status || g.status === a.p_status) && !(minutes.find((m) => m.id === g.minute_id) || {}).removed)
    .map((g) => { const m = minutes.find((x) => x.id === g.minute_id); return { ...g, meeting_date: m.meeting_date, minute_title: m.title }; }).sort((x, y) => y.number.localeCompare(x.number))),
  minute_save: (a) => { const p = a.p; window.__MOCK.calls.push(["minute", p]); const org = p.id ? minutes.find((m) => m.id === p.id).organization_id : p.organization_id;
    if (!managed.has(org) && !myPositions.some((x) => x.organization_id === org)) return err("Not allowed"); if (!p.meeting_date) return err("Choose the date"); if (p.meeting_date > dAdd(0)) return err("Record it after it happens");
    let m = p.id && minutes.find((x) => x.id === p.id); if (!m) { m = { id: id("mn"), organization_id: org }; minutes.push(m); }
    Object.assign(m, { meeting_date: p.meeting_date, title: p.title, attendees: p.attendees, body: p.body, present: p.present || [], details: p.details || {} });
    const kind = (orgs.find((o) => o.id === org) || {}).kind, pre = kind === "church" ? "AL" : kind === "society" ? "AS" : "AD", yr = p.meeting_date.slice(0, 4);
    for (const g of p.agreements || []) { if (g.id) { const x = agreements.find((y) => y.id === g.id); if (x && x.status === "vigente") x.body = g.body; continue; }
      const n = agreements.filter((y) => y.organization_id === org && y.number.startsWith(pre + "-" + yr)).length + 1;
      agreements.push({ id: id("ag"), minute_id: m.id, organization_id: org, number: `${pre}-${yr}-${String(n).padStart(3, "0")}`, body: g.body, status: "vigente" }); }
    return ok(m.id); },
  minute_docs: (a) => ok(minutes.filter((m) => m.organization_id === a.p_org).map((m) => ({ id: m.id, present: m.present || [], details: m.details || {} }))),
  minute_remove: (a) => { window.__MOCK.calls.push(["minute_remove", a]); const m = minutes.find((x) => x.id === a.p_id); if (agreements.some((g) => g.minute_id === m.id && g.status !== "vigente")) return err("This record has agreements already fulfilled or repealed"); m.removed = true; return ok(null); },
  agreement_status: (a) => { window.__MOCK.calls.push(["agreement", a]); if (a.p_status === "derogado" && !(a.p_note || "").trim()) return err("Say why it was repealed");
    Object.assign(agreements.find((g) => g.id === a.p_id), { status: a.p_status, status_note: a.p_note }); return ok(null); },
  sermons_search: (a) => { const q = (a.p_q || "").toLowerCase(); const scope = a.p_place ? desc(a.p_place) : null;
    const list = services.filter((s2) => (s2.title || (s2.citations || []).length) && (!a.p_topic || s2.topic === a.p_topic) && (!scope || scope.includes(s2.church_id)))
      .map((s2) => ({ id: s2.id, service_date: s2.service_date, church: orgN(s2.church_id), zone: orgN((orgs.find((o) => o.id === s2.church_id) || {}).parent_id), title: s2.title, topic: s2.topic,
        preacher: s2.preacher_person ? name(s2.preacher_person) : s2.preacher_name, citations: s2.citations || [], presentation_link: s2.presentation_link, presentation_file: s2.presentation_file }))
      .filter((r) => !q || [r.title, r.preacher, r.church, ...r.citations.map((c) => c.reference + " " + (c.comment || ""))].some((x) => (x || "").toLowerCase().includes(q)))
      .sort((x, y) => y.service_date.localeCompare(x.service_date));
    return ok(list.slice(a.p_offset || 0, (a.p_offset || 0) + 30).map((r) => ({ ...r, total_count: list.length }))); },
  calendar_practice: (a) => { window.__MOCK.calls.push(["calendar", a]); return ok({ status: "error", note: "not_authorized" }); },
  calendar_mine: () => ok([]),
  it_person_add: (a) => { const p = a.p; window.__MOCK.calls.push(["it_person", p]); if (!p.email || !/@iddi(oakland|eua|sv)\.org$/i.test(p.email)) return err("Use a church email");
    const old = people.find((x) => (x.email || "").toLowerCase() === p.email.toLowerCase()); if (old) return ok(old.id);
    const np = P(p.church_id, p.first_name, p.last_name, { email: p.email.toLowerCase() }); people.push(np); return ok(np.id); },
  finance_links: (a) => ok(positions.filter((x) => x.organization_id === a.p_church && x.title === "tesorero" && !x.end_date).map((x) => ({ position_id: x.id, finance_status: x.finance_status || null, finance_note: x.finance_note || null }))),
  finance_link_practice: (a) => { window.__MOCK.calls.push(["finance", a]); return ok({ status: "enviado", note: "Esperando aprobación en Finanzas" }); },
  finance_link_mark: (a) => { const x = positions.find((y) => y.id === a.p_position); if (!x) return err("Not allowed"); Object.assign(x, { finance_status: a.p_status, finance_note: a.p_note }); return ok(null); },
  region_summary: (a) => { const o = orgs.find((x) => x.id === a.p_org); if (!o || ["church", "society", "department"].includes(o.kind) || !desc(a.p_org).length) return err("Not allowed");
    const chs = orgs.filter((x) => x.kind === "church" && desc(a.p_org).includes(x.id)); const tot = (s2) => s2.men + s2.women + s2.youth + s2.children + s2.visitors;
    const avg = (l) => (l.length ? Math.round(l.reduce((x, y) => x + tot(y), 0) / l.length) : null);
    return ok({ churches: chs.map((c) => { const sv = services.filter((x) => x.church_id === c.id && !x.society_id);
      return { id: c.id, name: c.name, parent: c.parent_id !== a.p_org ? orgN(c.parent_id) : null, members: people.filter((p) => p.church_id === c.id && p.status === "active").length,
        last_service: sv.map((x) => x.service_date).sort().at(-1) || null, services_30: sv.filter((x) => x.service_date > dAdd(-30)).length,
        avg_att: avg(sv.filter((x) => x.service_date > dAdd(-60))), avg_prev: avg(sv.filter((x) => x.service_date <= dAdd(-60) && x.service_date > dAdd(-120))),
        circ_pending: circTargets.filter((t) => t.church_id === c.id && !t.ack_at && !(circs.find((x) => x.id === t.circular_id) || {}).withdrawn_at).length,
        vacant: ["encargado", "suplente", "secretario", "tesorero"].filter((ti) => !positions.some((x) => x.organization_id === c.id && x.title === ti && !x.end_date)),
        fu_overdue: followups.filter((f) => f.church_id === c.id && f.status === "pendiente" && Date.parse(f.created_at) < Date.now() - 7 * 864e5).length,
        transfers_in: transfers.filter((x) => x.to_church === c.id && x.status === "pendiente").length }; }).sort((x, y) => x.name.localeCompare(y.name)),
      orders: litOrders.filter((x) => x.supplier_id === a.p_org && ["enviado", "preparando"].includes(x.status)).map((x) => ({ id: x.id, number: x.number, church: orgN(x.church_id), status: x.status, created_at: x.created_at })),
      circulars: circs.filter((x) => x.organization_id === a.p_org && !x.withdrawn_at).sort((x, y) => y.sent_at.localeCompare(x.sent_at)).slice(0, 5)
        .map((x) => ({ id: x.id, number: x.number, title: x.title, sent_at: x.sent_at, total: circTargets.filter((t) => t.circular_id === x.id).length, acked: circTargets.filter((t) => t.circular_id === x.id && t.ack_at).length })) }); },
  week_activity: (a) => ok({ meetings: RPC.meetings_list({ p_org: a.p_church, p_from: dAdd(0), p_to: dAdd(7) }).data.map((m) => ({ title: m.title, date: m.occurrence, time: m.start_time, org: m.org_name, id: m.meeting_id })),
    last_service: (() => { const s = RPC.services_list({ p_org: a.p_church, p_from: dAdd(-14), p_to: dAdd(0) }).data[0]; return s ? { date: s.service_date, title: s.title, preacher: s.preacher, total: s.total } : null; })() }),
  people_import: (a) => { window.__MOCK.calls.push(["import", a]); if (!managed.has(a.p_church)) return err("Not allowed");
    let created = 0, skipped = 0; const errors = [];
    for (const r of a.p_rows) {
      if (!r.first_name || !r.last_name) { errors.push({ row: r._row, message: "Enter first and last name" }); continue; }
      if (people.some((p) => p.church_id === a.p_church && p.first_name.toLowerCase() === r.first_name.toLowerCase() && p.last_name.toLowerCase() === r.last_name.toLowerCase() && (p.birth_date || "") === (r.birth_date || ""))) { skipped++; errors.push({ row: r._row, message: "already" }); continue; }
      let fid = null; if (r.family) { const f = families.find((x) => x.church_id === a.p_church && x.name.toLowerCase() === r.family.toLowerCase()); fid = f ? f.id : id("f"); if (!f) families.push({ id: fid, church_id: a.p_church, name: r.family }); }
      const { family, societies, _row, ...rest } = r; const n = P(a.p_church, r.first_name, r.last_name, { ...rest, family_id: fid }); n.id = id("p"); people.push(n); created++;
      for (const s of (societies || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)) { const o = orgs.find((x) => x.parent_id === a.p_church && (x.subtype === s || x.name.toLowerCase() === s || x.name.toLowerCase() === "sociedad " + s)); if (o) memberships.push({ person_id: n.id, organization_id: o.id }); }
    }
    logIt("import", "organization", a.p_church, {}, a.p_church); return ok({ created, skipped, errors }); },
  history: (a) => { const scope = a.p_org ? new Set(desc(a.p_org)) : null;
    return ok(auditLog.filter((r) => (a.p_person ? r.entity_id === a.p_person || r.details.person === a.p_person || positions.some((p) => p.id === r.entity_id && p.person_id === a.p_person) : !scope || !r.organization_id || scope.has(r.organization_id) || r.organization_id === "o-zsw"))
      .filter((r) => !a.p_entity || r.entity === a.p_entity).slice(0, a.p_limit || 200).map((r) => ({ ...r, what: whatOf(r), org_name: r.organization_id ? (orgs.find((o) => o.id === r.organization_id) || {}).name : null }))); },
  home_summary: (a) => { const today = new Date(); today.setHours(0, 0, 0, 0);
    const bd = people.filter((p) => p.church_id === a.p_church && p.status === "active" && p.birth_date).map((p) => { const [y, m, d] = p.birth_date.split("-").map(Number); let n = new Date(today.getFullYear(), m - 1, d); if (n < today) n = new Date(today.getFullYear() + 1, m - 1, d); return { id: p.id, name: p.first_name + " " + p.last_name, date: n.toISOString().slice(0, 10), age: n.getFullYear() - y, n }; })
      .filter((b) => (b.n - today) / 864e5 <= 7).sort((x, y) => x.n - y.n).map(({ n, ...b }) => b);
    const act = people.filter((p) => p.church_id === a.p_church && p.status === "active");
    return ok({ birthdays: bd, new_members: 2, missing: { birth: act.filter((p) => !p.birth_date).length, phone: act.filter((p) => !p.phone && (!p.birth_date || +p.birth_date.slice(0, 4) < today.getFullYear() - 18)).length, society: act.filter((p) => !memberships.some((m) => m.person_id === p.id)).length },
      recent: RPC.history({ p_org: a.p_church, p_limit: 6 }).data }); },
  access_list: (a) => { const scope = new Set(desc(a.p_org));
    const ids = new Set([...positions.filter((p) => !p.end_date && scope.has(p.organization_id)).map((p) => p.person_id), ...grants.filter((g) => !g.ended && scope.has(g.organization_id)).map((g) => g.person_id), ...blocked.keys()]);
    return ok(people.filter((p) => ids.has(p.id) && scope.has(p.church_id) || (ids.has(p.id) && positions.some((x) => x.person_id === p.id && scope.has(x.organization_id)))).map((p) => ({ person_id: p.id, name: p.first_name + " " + p.last_name, email: p.email || (positions.some((x) => x.person_id === p.id) ? (p.first_name + "." + p.last_name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") + "@iddioakland.org" : null),
      church: (orgs.find((o) => o.id === p.church_id) || {}).name, signed_in: ["p-me", "p-dan", "p-ana"].includes(p.id), last_sign_in: ["p-me", "p-dan"].includes(p.id) ? new Date(Date.now() - 864e5).toISOString() : null,
      blocked: blocked.has(p.id), blocked_reason: blocked.get(p.id) || null,
      positions: positions.filter((x) => x.person_id === p.id && !x.end_date).map((x) => ({ title: x.title, custom_title: x.custom_title || null, org: (orgs.find((o) => o.id === x.organization_id) || {}).name, kind: (orgs.find((o) => o.id === x.organization_id) || {}).kind })),
      grants: grants.filter((g) => g.person_id === p.id && !g.ended).map((g) => ({ ...g, org: (orgs.find((o) => o.id === g.organization_id) || {}).name })) })).sort((x, y) => x.name.localeCompare(y.name))); },
  access_grant: (a) => { window.__MOCK.calls.push(["grant", a]); if (role === "society") return err("Not allowed");
    if (grants.some((g) => g.person_id === a.p_person && g.app === a.p_app && g.organization_id === a.p_org && !g.ended)) return err("This person already has that access");
    const p = people.find((x) => x.id === a.p_person); if (p && !p.email) p.email = (p.first_name + "." + p.last_name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") + "@iddioakland.org";
    const g = { id: id("g"), person_id: a.p_person, app: a.p_app, role: a.p_role, organization_id: a.p_org, note: a.p_note, since: new Date().toISOString() }; grants.push(g);
    logIt("grant", "access", g.id, { person: a.p_person, person_name: name(a.p_person), reason: a.p_note }, a.p_org); return ok(g.id); },
  access_end: (a) => { if (!a.p_reason) return err("Enter the reason"); const g = grants.find((x) => x.id === a.p_id); g.ended = true; logIt("revoke", "access", g.id, { person: g.person_id, person_name: name(g.person_id), reason: a.p_reason }, g.organization_id); return ok(null); },
  access_block: (a) => { window.__MOCK.calls.push(["block", a]); if (!["zone", "master"].includes(role)) return err("Only the zone or a higher level can block access"); if (!a.p_reason) return err("Enter the reason");
    if (a.p_on) blocked.set(a.p_person, a.p_reason); else blocked.delete(a.p_person); logIt(a.p_on ? "block" : "unblock", "person", a.p_person, { reason: a.p_reason }, "o-oak"); return ok(null); },
  settings_get: () => role === "master" ? ok(window.__MOCK.settings) : err("Not allowed"),
  settings_domain: (a) => { const d = window.__MOCK.settings.domains.find((x) => x.domain === a.p_domain); if (d) d.active = a.p_active; else window.__MOCK.settings.domains.push({ domain: a.p_domain.toLowerCase(), active: true }); return ok(null); },
  settings_admin: (a) => { const s = window.__MOCK.settings.admins; if (a.p_on) s.push(a.p_email.toLowerCase()); else s.splice(s.indexOf(a.p_email), 1); return ok(null); },
  set_my_preferences: (a) => { window.__MOCK.calls.push(["prefs", a]); return ok(null); },
  set_my_name: (a) => { window.__MOCK.calls.push(["name", a]); return ok(null); },
  submit_feedback: (a) => { window.__MOCK.calls.push(["feedback", a]); feedback.push({ id: id("fb"), created_at: new Date().toISOString(), email: "me@iddioakland.org", person_name: "Salomón Hernández", org_name: "Oakland", kind: a.p_kind, subject: a.p_subject, message: a.p_message, page: a.p_page, status: "new" }); return ok("fb"); },
  feedback_inbox: () => role === "master" ? ok(feedback.length ? feedback : [{ id: "fb-1", created_at: new Date().toISOString(), email: "x@iddioakland.org", person_name: "Marta Ruiz", org_name: "Oakland", kind: "idea", subject: "Agregar fecha de boda", message: "Sería útil.", page: "#/personas/miembros", status: "new" }]) : err("Not allowed"),
  set_feedback_status: (a) => { window.__MOCK.calls.push(["fbstatus", a]); return ok(null); },
  app_context: () => ok({ email: "me@iddioakland.org", is_master: role === "master", reads_feedback: role === "master", manages_access: ["local", "enc", "zone", "natsv", "master", "it"].includes(role), it_orgs: role === "it" ? [{ organization_id: "o-usa", kind: "national", org_name: "Administración Nacional Estados Unidos" }] : [], it_kind: role === "it" ? "national" : null, no_zone_officers: ["o-zsv"], access: [], prefs: role === "enc" ? { language: "en", appearance: "dark", accent: "green" } : null, person: role === "master" || role === "none" ? null : { id: role === "society" ? "p-ana" : "p-me", first_name: role === "society" ? "Ana" : "Salomón", last_name: role === "society" ? "Morales" : "Hernández", sex: role === "society" ? "F" : "M", church_id: "o-oak" },
    positions: myPositions, admin_orgs: adminOrgs, society_orgs: role === "society" ? ["s-oakland-juvenil"] : [] }),
  org_tree: () => ok(role === "none" ? [] : orgs.map((o) => ({ ...o, managed: managed.has(o.id), readable: managed.has(o.id) }))),
  org_save: (a) => {
    const p = a.p; if (!p.id) { const o = O(p.kind, p.name, p.parent_id, p); delete o.id; o.id = id("o"); orgs.push(o); if (p.kind === "church") ["femenil","varonil","juvenil","infantil"].forEach((s) => orgs.push(O("society", "Sociedad " + s, o.id, { subtype: s }))); managed.add(o.id); window.__MOCK.calls.push(["org_save", p]); return ok(o.id); }
    Object.assign(orgs.find((o) => o.id === p.id), p); return ok(p.id);
  },
  person_save: (a) => {
    const p = a.p; window.__MOCK.calls.push(["person_save", p]);
    if (!p.first_name || !p.last_name) return err("Enter first and last name");
    if (!managed.has(p.church_id)) return err("Not allowed");
    if (p.id) { Object.assign(people.find((x) => x.id === p.id), p); logIt("update", "person", p.id, { reason: p.reason || null }, p.church_id); return ok(p.id); }
    const n = P(p.church_id, p.first_name, p.last_name, p); n.id = id("p"); people.push(n); logIt("create", "person", n.id, {}, p.church_id); return ok(n.id);
  },
  person_photo_set: (a) => { window.__MOCK.calls.push(["photo", a]); if (!a.p_consent) return err("The person must give consent for the photo"); people.find((p) => p.id === a.p_person).photo_path = a.p_path; return ok(null); },
  family_save: (a) => { const f = { id: id("f"), church_id: a.p_church, name: a.p_name }; families.push(f); return ok(f.id); },
  membership_set: (a) => { window.__MOCK.calls.push(["membership", a]); const i = memberships.findIndex((m) => m.person_id === a.p_person && m.organization_id === a.p_org);
    if (a.p_on && i < 0) memberships.push({ person_id: a.p_person, organization_id: a.p_org }); if (!a.p_on && i >= 0) memberships.splice(i, 1); return ok(null); },
  society_suggestions: () => ok(people.filter((p) => p.birth_date && managed.has(p.church_id) && (new Date().getFullYear() - +p.birth_date.slice(0, 4)) >= 30 && memberships.some((m) => m.person_id === p.id && m.organization_id.endsWith("juvenil")))
    .map((p) => ({ person_id: p.id, person_name: p.first_name + " " + p.last_name, age: 32, church_id: p.church_id, from_society: "Sociedad Juvenil", reason: "Cumple 30 años o más" }))),
  position_assign: (a) => { const p = a.p; window.__MOCK.calls.push(["assign", p]); if (!canAppoint(p.organization_id, p.title)) return err("Not allowed");
    positions.filter((x) => x.organization_id === p.organization_id && x.title === p.title && !x.end_date).forEach((x) => (x.end_date = "today"));
    const np = { id: id("posn"), ...p }; positions.push(np); logIt("appoint", "position", np.id, {}, p.organization_id); if (p.title === "encargado") notifications.push({ id: id("n"), organization_id: "o-usa", title: "Nuevo Encargado local", body: name(p.person_id), created_at: new Date().toISOString() }); return ok(np.id); },
  position_end: (a) => { if (!a.p_reason) return err("Enter the reason"); positions.find((p) => p.id === a.p_id).end_date = "today"; return ok(null); },
  directory: (a) => {
    const inScope = a.p_scope ? new Set(desc(a.p_scope)) : null;
    return ok(positions.filter((p) => !p.end_date).filter((p) => { const o = orgs.find((x) => x.id === p.organization_id); return (role !== "society" || (o.subtype === "juvenil" && ["encargado", "lider", "secretario", "tesorero"].includes(p.title))) && (!a.p_subtype || o.subtype === a.p_subtype) && (!inScope || inScope.has(o.id)); })
      .map((p) => { const o = orgs.find((x) => x.id === p.organization_id); const ch = o.kind === "church" ? o : orgs.find((x) => x.id === o.parent_id);
        return { position_id: p.id, person_name: name(p.person_id), title: p.title, custom_title: p.custom_title || null, contact_email: p.contact_email || null, organization_id: o.id, org_name: o.name, org_kind: o.kind, subtype: o.subtype, church_name: ch && ch.kind === "church" ? ch.name : null, zone_name: "Zona Suroeste", country_name: "Administración Nacional Estados Unidos" }; }));
  },
  // ---- Release 7 (practice) ----
  society_save: (a) => { const p = a.p; window.__MOCK.calls.push(["society_save", p]); if (!managed.has(p.church_id || (orgs.find((o) => o.id === p.id) || {}).parent_id)) return err("Not allowed");
    const v = { name: p.name, age_min: p.age_min === "" || p.age_min == null ? null : +p.age_min, age_max: p.age_max === "" || p.age_max == null ? null : +p.age_max, sex_rule: p.sex_rule || null };
    if (v.age_min != null && v.age_max != null && v.age_max < v.age_min) return err("The highest age is below the lowest");
    if (p.id) Object.assign(orgs.find((o) => o.id === p.id), v); else { const o = O("society", p.name, p.church_id, { ...v, subtype: p.name.toLowerCase() }); orgs.push(o); managed.add(o.id); } return ok("s"); },
  service_people: (a) => { const OB = ["p-me", "p-dan", "p-luis", "p-pedro"], mem = (x) => memberships.some((m) => m.person_id === x.id && m.organization_id === a.p_society);
    if (!managed.has(a.p_church) && role !== "society") return err("Not allowed");
    return ok(people.filter((x) => x.church_id === a.p_church && x.status === "active" && (OB.includes(x.id) || managed.has(a.p_church) || mem(x))).map((x) => ({ id: x.id, name: name(x.id), is_obrero: OB.includes(x.id) }))
      .sort((x, y) => y.is_obrero - x.is_obrero || x.name.localeCompare(y.name))); },
  services_list: (a) => { const isSoc = (orgs.find((o) => o.id === a.p_org) || {}).kind === "society"; const sc = new Set(desc(a.p_org));
    return ok(services.filter((x) => (isSoc ? x.society_id === a.p_org : sc.has(x.church_id)) && x.service_date >= a.p_from && x.service_date <= a.p_to)
      .sort((x, y) => y.service_date.localeCompare(x.service_date)).map((x) => { const k = rollTaken[x.id];
        return { ...x, church: orgN(x.church_id), society: x.society_id ? orgN(x.society_id) : null, preacher: x.preacher_person ? name(x.preacher_person) : x.preacher_name,
          superintendent: x.superintendent_person ? name(x.superintendent_person) : x.superintendent_name || null, program: (x.program || []).map((y) => ({ ...y, name: y.person ? name(y.person) : y.name })),
          total: x.men + x.women + x.youth + x.children + x.visitors, roll_taken: !!k, roll_present: k ? k.present : 0, roll_visitors: k ? k.visitors : 0,
          can_edit: managed.has(x.church_id) || (role === "society" && x.society_id === "s-oakland-juvenil") }; })); },
  service_save: (a) => { const p = a.p; window.__MOCK.calls.push(["service", p]);
    if (!(p.citations || []).length || !p.citations[0].reference) return err("Enter at least the first Bible citation");
    if (!p.preacher_person && !p.preacher_name) return err("Choose who preached");
    const old = services.find((x) => x.id === p.id); const church = old ? old.church_id : p.church_id, soc = old ? old.society_id : (p.society_id || null);
    if (!(managed.has(church) || (role === "society" && soc === "s-oakland-juvenil"))) return err("Not allowed");
    const row = { ...p, church_id: church, society_id: soc, preacher_name: p.preacher_person ? null : p.preacher_name, preacher_person: p.preacher_person || null };
    if (old) Object.assign(old, row); else { row.id = id("sv"); services.push(row); } return ok(row.id); },
  service_roll_get: (a) => { const sv = services.find((x) => x.id === a.p_service); const grp = people.filter((pe) => pe.church_id === sv.church_id && pe.status === "active" && (!sv.society_id || memberships.some((m) => m.person_id === pe.id && m.organization_id === sv.society_id)));
    const pres = roll[a.p_service] || [];
    return ok({ taken: !!rollTaken[a.p_service], can_edit: managed.has(sv.church_id) || (role === "society" && sv.society_id === "s-oakland-juvenil"),
      people: grp.map((pe) => ({ id: pe.id, name: pe.first_name + " " + pe.last_name, sex: pe.sex, present: pres.includes(pe.id), times: Object.values(roll).filter((r) => r.includes(pe.id)).length })),
      visitors: (svVisitors[a.p_service] || []).map((vid) => { const v = visitors.find((x) => x.id === vid); return { id: v.id, name: v.first_name + (v.last_name ? " " + v.last_name : ""), age: v.age, visits: v.visits }; }) }); },
  visitors_search: (a) => ok(visitors.filter((v) => v.church_id === a.p_church && (a.p_q || "").length >= 2 && (v.first_name + " " + (v.last_name || "")).toLowerCase().includes(a.p_q.toLowerCase())).map((v) => ({ id: v.id, name: v.first_name + (v.last_name ? " " + v.last_name : ""), age: v.age, visits: v.visits, last_seen: v.last_seen }))),
  service_roll_save: (a) => { window.__MOCK.calls.push(["roll", a]); const sv = services.find((x) => x.id === a.p_service); let nv = 0, fu = 0;
    roll[a.p_service] = [...a.p_present]; svVisitors[a.p_service] = [];
    for (const v of a.p_visitors) { let vid = v.id;
      if (vid) { const x = visitors.find((y) => y.id === vid); x.visits += 1; }
      else { if (!v.first_name) return err("Enter the visitor's name"); vid = id("vi"); const age = v.age === "" || v.age == null ? null : +v.age;
        visitors.push({ id: vid, church_id: sv.church_id, first_name: v.first_name, last_name: v.last_name || null, age, sex: v.sex || null, phone: v.phone || null, visits: 1, last_seen: sv.service_date }); nv++;
        const soc = societyFor(sv.church_id, age, v.sex) || sv.society_id; followups.push({ id: id("fu"), church_id: sv.church_id, society_id: soc, kind: "visita", visitor_id: vid, status: "pendiente", created_at: new Date().toISOString() }); fu++; }
      svVisitors[a.p_service].push(vid); }
    rollTaken[a.p_service] = { present: a.p_present.length, visitors: a.p_visitors.length }; return ok({ present: a.p_present.length, new_visitors: nv, followups: fu }); },
  followups_list: (a) => { const isSoc = (orgs.find((o) => o.id === a.p_org) || {}).kind === "society";
    return ok(followups.filter((f) => (isSoc ? f.society_id === a.p_org : desc(a.p_org).includes(f.church_id)) && (!a.p_open || f.status !== "cerrado")).map((f) => {
      const v = visitors.find((x) => x.id === f.visitor_id), pe = people.find((x) => x.id === f.person_id);
      return { ...f, name: pe ? pe.first_name + " " + pe.last_name : v.first_name + (v.last_name ? " " + v.last_name : ""), phone: pe ? pe.phone : v.phone, age: v ? v.age : null, visits: v ? v.visits : null,
        society: f.society_id ? orgN(f.society_id) : null, church: orgN(f.church_id), updated_at: f.created_at, overdue: f.status === "pendiente" && Date.now() - Date.parse(f.created_at) > 7 * 864e5 }; })); },
  followup_update: (a) => { window.__MOCK.calls.push(["followup", a]); Object.assign(followups.find((f) => f.id === a.p_id), { status: a.p_status, note: a.p_note || null, updated_name: name("p-me") }); return ok(null); },
  followup_summary: (a) => { const g = {}; followups.filter((f) => f.church_id === a.p_church && f.status !== "cerrado").forEach((f) => { const k = f.society_id || "none";
      g[k] = g[k] || { society_id: f.society_id || null, society: f.society_id ? orgN(f.society_id) : "Iglesia", pending: 0, contacted: 0, visited: 0, overdue: 0, new_visitors: 0 };
      if (f.status === "pendiente") g[k].pending++; if (f.status === "contactado") g[k].contacted++; if (f.status === "visitado") g[k].visited++;
      if (f.status === "pendiente" && Date.now() - Date.parse(f.created_at) > 7 * 864e5) g[k].overdue++; if (f.kind === "visita") g[k].new_visitors++; }); return ok(Object.values(g)); },
  attendance_days: (a) => { const days = [...new Set(services.filter((x) => x.church_id === a.p_church && x.service_date <= dAdd(0)).map((x) => x.service_date))].sort().slice(-(a.p_days || 12));
    return ok(days.map((d) => { const sv = services.filter((x) => x.church_id === a.p_church && x.service_date === d);
      return { day: d, counted: Math.max(0, ...sv.filter((x) => !x.society_id).map((x) => x.men + x.women + x.youth + x.children + x.visitors)), in_rolls: new Set(sv.flatMap((x) => roll[x.id] || [])).size, visitors: new Set(sv.flatMap((x) => svVisitors[x.id] || [])).size, services: sv.length }; })); },
  person_set_preaches: (a) => { window.__MOCK.calls.push(["preaches", a]); people.find((p) => p.id === a.p_person).preaches = a.p_on; return ok(null); },
  preaching_cancel: (a) => { Object.assign(assignments.find((x) => x.id === a.p_id), { status: "cancelado" }); return ok(null); },
  my_duties: () => ok(myAssign().map((x) => ({ ...x, church: orgN(x.church_id), society: x.society_id ? orgN(x.society_id) : null, role: x.role || "predicador" }))),
  preaching_answer: (a) => { window.__MOCK.calls.push(["answer", a]); const x = assignments.find((y) => y.id === a.p_id); if (!a.p_accept && !a.p_note) return err("Enter the reason");
    Object.assign(x, { status: a.p_accept ? "confirmado" : "rechazado", answer_note: a.p_note || null }); return ok(null); },
  my_unavailable: () => ok(away.filter((u) => u.person_id === "p-me")),
  unavailable_add: (a) => { if (a.p_to < a.p_from) return err("Check the dates"); away.push({ id: id("aw"), person_id: "p-me", from_date: a.p_from, to_date: a.p_to, note: a.p_note }); return ok("aw"); },
  unavailable_remove: (a) => { const i = away.findIndex((u) => u.id === a.p_id); if (i >= 0) away.splice(i, 1); return ok(null); },
  my_notices: () => ok(notices.filter((n) => n.person_id === "p-me")),
  my_notices_read: () => { notices.forEach((n) => { n.read_at = n.read_at || new Date().toISOString(); }); return ok(null); },
};
// ---- Obreros (Release 2): registered obreros, Exaltación with tests, suspensions, documents, salidas and moves ----
{
  const zoneLead = ["zone", "natsv", "master"].includes(role), now = () => new Date().toISOString();
  const ob = [{ person_id: "p-dan", rank: "ministro", since: "2001-03-10", status: "active" }, { person_id: "p-me", rank: "diacono", since: "2012-06-01", status: "active" },
    { person_id: "p-luis", rank: "ayuda", since: "2022-01-15", status: "active" }, { person_id: "p-pedro", rank: "ayuda", since: null, status: "active" }];
  const noOff = (church) => church === "o-ss", stepOrg = (church) => (noOff(church) ? "o-sv" : "o-zsw"), isLocal = (church) => role === "master" || myPositions.some((p) => p.organization_id === church);
  if (role === "natsv") ob.push({ person_id: "p-osc", rank: "ayuda", since: "2018-04-01", status: "active" }, { person_id: "p-rene", rank: "ministro", since: "2005-02-01", status: "active" });
  const obRanks = [{ person_id: "p-luis", rank: "ayuda", from_date: "2022-01-15", note: "Registro inicial" }];
  const QS = ["¿Cómo es su testimonio en la iglesia?", "¿Cumple fielmente sus asignaciones?", "¿Cómo trata a los hermanos?", "¿Recomienda esta promoción?"];
  const exams = [{ id: "ex-1", organization_id: "o-zsw", rank: "diacono", title: "Examen de Diácono · Zona Suroeste", instructions: "Preguntas orales; anote los puntos.", pass_pct: 70, active: true, updated_at: now(),
    questions: [{ text: "Explique los deberes del diácono", points: 40 }, { text: "Cite 1 Timoteo 3:8-13", points: 30 }, { text: "¿Cómo sirve en la Santa Cena?", points: 30 }] }];
  const promos = [{ id: "pr-1", person_id: "p-luis", church_id: "o-oak", from_rank: "ayuda", to_rank: "diacono", status: "visit", requested_at: now(), requested_name: "Salomón Hernández", reason: "Fiel en sus asignaciones por tres años.",
    visit_date: dAdd(0), review_notes: "Expediente completo.", feedback_code: "abc123practica", grade: null, feedback: [{ answers: QS.map((q, i) => ({ q, a: ["Muy bueno", "Sí, siempre", "Con respeto", "Sí"][i] })), at: now() }], signatures: [] },
    { id: "pr-2", person_id: "p-pedro", church_id: "o-lodi", from_rank: "ayuda", to_rank: "diacono", status: "requested", requested_at: now(), requested_name: "Ruth Medina", reason: null, signatures: [] }];
  if (role === "natsv") { promos.push({ id: "pr-sv", person_id: "p-osc", church_id: "o-ss", from_rank: "ayuda", to_rank: "diacono", status: "visit", requested_at: now(), requested_name: "René Aguilar", reason: "Sirve con fidelidad.", visit_date: dAdd(0), feedback_code: "svpractica", feedback: [], signatures: [] });
    exams.push({ ...exams[0], id: "ex-sv", organization_id: "o-sv", title: "Examen nacional de Diácono" }); }
  const susp = role === "master" ? [{ id: "sp-0", person_id: "p-luis", church_id: "o-oak", status: "proposed", start_date: dAdd(0), planned_end: null, reason: "Ejemplo de práctica", letter: null, letter_audience: "local_leaders", signatures: [{ step: "zone", role: "Zona", name: "Joel Navarro", at: now() }] }] : [];
  const startSusp = (s) => { s.status = "active"; const o = ob.find((x) => x.person_id === s.person_id); if (o) o.status = "suspended"; };
  const certs = [], obDocs = [{ id: "fd-1", person_id: "p-luis", church_id: "o-oak", name: "Credencial anterior.pdf", doc_type: "credencial", size_bytes: 120000, created_at: now() }];
  const sal = [{ id: "sl-1", person_id: "p-dan", church_id: "o-oak", kind: "viaje", from_date: dAdd(5), to_date: dAdd(12), destination: "Guadalajara, México", visiting: null, note: "Visita familiar", status: "pending" }];
  const moves = [{ id: "mv-1", person_id: "p-pedro", from_church: "o-lodi", to_church: "o-oak", reason: "Cambio de trabajo", status: "pending", requested_at: now(),
    steps: [{ level: "local", org: "o-lodi", status: "approved", by_name: "Ruth Medina" }, { level: "zone", org: "o-zsw", status: "pending" }, { level: "zone_new", org: "o-zsw", status: "pending" }] }];
  const asks = [{ id: "ask-1", church_id: "o-oak", service_date: dAdd(9), service_time: "10:00:00", service_type: "sabado", min_rank: "ayuda", note: "Tema: Evangelismo", status: "open", requested_name: "Salomón Hernández", created_at: now() }];
  if (role === "natsv") asks.push({ id: "ask-sv", church_id: "o-ss", service_date: dAdd(12), service_time: "10:00:00", service_type: "sabado", min_rank: null, note: null, status: "open", requested_name: "René Aguilar", created_at: now() });
  const sees = (church) => managed.has(church) || zoneLead;
  const inScope = (org, church) => desc(org).includes(church);
  const dAddFrom = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return isoD(d); };
  const hol = [{ id: "hol-1", organization_id: "o-usa", name: "Pascua", start_date: dAdd(45), end_date: dAdd(51), opens_days: 90, note: "Fechas de práctica: la administración nacional pone las reales.", active: true },
    { id: "hol-2", organization_id: "o-usa", name: "Pentecostés", start_date: dAdd(160), end_date: dAdd(161), opens_days: 90, note: null, active: true }];
  window.__MOCK.holidays = hol;
  const P = (id) => people.find((x) => x.id === id) || {};
  const grade = (pr) => pr.grade;
  window.__MOCK.obreros = { ob, promos, exams, certs, susp, sal, moves };
  Object.assign(RPC, {
    obreros_list: (a) => ok(ob.filter((o) => inScope(a.p_org, P(o.person_id).church_id)).map((o) => { const pe = P(o.person_id);
      return { ...o, name: name(o.person_id), church_id: pe.church_id, church: orgN(pe.church_id), email: pe.email, phone: pe.phone,
        pending_docs: obDocs.filter((d) => d.person_id === o.person_id).length, open_promotion: (promos.find((p) => p.person_id === o.person_id && ["requested", "review", "visit"].includes(p.status)) || {}).status || null }; })),
    obrero_candidates: (a) => ok(people.filter((p) => p.church_id === a.p_church && p.status === "active" && !ob.some((o) => o.person_id === p.id)).map((p) => ({ person_id: p.id, name: name(p.id), email: p.email }))),
    obrero_pending: (a) => ok([...people.filter((p) => p.rank_pending && p.status === "active" && !ob.some((o) => o.person_id === p.id)).map((p) => [p, null]), ...ob.filter((o) => !o.since).map((o) => [P(o.person_id), o])]
      .filter(([p]) => inScope(a.p_org, p.church_id)).map(([p, o]) => ({ person_id: p.id, name: name(p.id), church_id: p.church_id, church: orgN(p.church_id), rank: o ? o.rank : null, need: o ? "since" : "rank", phone: p.phone, can_edit: managed.has(p.church_id) }))),
    obrero_since_set: (a) => { window.__MOCK.calls.push(["obrero_since_set", a]); const o = ob.find((x) => x.person_id === a.p_person); if (!o || o.since) return err("Not allowed"); o.since = a.p_since; return ok(null); },
    obrero_save: (a) => { window.__MOCK.calls.push(["obrero_save", a]); const pe = P(a.p_person); if (!pe.id || pe.status !== "active") return err("Choose an active person"); pe.rank_pending = false; if (!managed.has(pe.church_id)) return err("Not allowed");
      ob.push({ person_id: a.p_person, rank: a.p_rank, since: a.p_since, status: "active" }); obRanks.push({ person_id: a.p_person, rank: a.p_rank, from_date: a.p_since, note: "Registro inicial" }); return ok(null); },
    obrero_file: (a) => { const o = ob.find((x) => x.person_id === a.p_person) || null;
      return ok({ obrero: o, person: { id: a.p_person, name: name(a.p_person) }, ranks: obRanks.filter((r) => r.person_id === a.p_person).concat(o && !obRanks.some((r) => r.person_id === a.p_person) ? [{ rank: o.rank, from_date: o.since, note: "Registro inicial" }] : []),
        documents: obDocs.filter((d) => d.person_id === a.p_person).map((d) => ({ ...d, review_status: "pending" })), certificates: certs.filter((c) => c.person_id === a.p_person), promotions: [], salidas: [], moves: [] }); },
    churches_all: () => ok(orgs.filter((o) => o.kind === "church").map((o) => ({ id: o.id, name: o.name, zone: orgN(o.parent_id), country: "Estados Unidos" }))),
    promotion_request: (a) => { window.__MOCK.calls.push(["promotion_request", a]); const o = ob.find((x) => x.person_id === a.p_person); if (!o) return err("This person is not registered as an obrero"); if (!isLocal(P(a.p_person).church_id)) return err("Only the local church requests an Exaltación");
      if (promos.some((p) => p.person_id === a.p_person && ["requested", "review", "visit"].includes(p.status))) return err("There is already a promotion in progress");
      const R = ["laico", "ayuda", "diacono", "ministro"]; promos.unshift({ id: id("pr"), person_id: a.p_person, church_id: P(a.p_person).church_id, from_rank: o.rank, to_rank: R[R.indexOf(o.rank) + 1], status: "requested", requested_at: now(), requested_name: name("p-me"), reason: a.p_reason, signatures: [] }); return ok("pr"); },
    promotions_list: (a) => ok(promos.filter((p) => inScope(a.p_org, p.church_id)).map((p) => ({ id: p.id, person_id: p.person_id, person: name(p.person_id), church: orgN(p.church_id), from_rank: p.from_rank, to_rank: p.to_rank,
      status: p.status, requested_at: p.requested_at, visit_date: p.visit_date || null, signed: p.signatures.map((s) => s.step), can_act: zoneLead }))),
    promotion_get: (a) => { const p = promos.find((x) => x.id === a.p_id); if (!p) return err("Not found");
      return ok({ ...p, person: name(p.person_id), church: orgN(p.church_id), zone: noOff(p.church_id) ? "Zona Central" : "Zona Suroeste", step_level: noOff(p.church_id) ? "national" : "zone", can_act: zoneLead, can_grade: zoneLead, requested_by_name: p.requested_name,
        feedback: zoneLead ? p.feedback || [] : null, exams: zoneLead ? exams.filter((e) => e.active && e.rank === p.to_rank && e.organization_id === stepOrg(p.church_id)).map((e) => ({ ...e, org_name: orgN(e.organization_id) })) : null,
        grade: p.grade || null, certificate: certs.find((c) => c.code === p.certificate_code) || null, file: RPC.obrero_file({ p_person: p.person_id }).data }); },
    promotion_step: (a) => { window.__MOCK.calls.push(["promotion_step", a]); const p = promos.find((x) => x.id === a.p_id); if (!zoneLead) return err("Not allowed");
      if (a.p_action === "review" && p.status === "requested") Object.assign(p, { status: "review", review_notes: a.p_notes });
      else if (a.p_action === "visit" && ["review", "visit"].includes(p.status)) { if (!a.p_date || a.p_date < dAdd(0)) return err("Choose the day of the visit"); Object.assign(p, { status: "visit", visit_date: a.p_date, feedback_code: p.feedback_code || "code" + p.id, feedback: p.feedback || [] }); }
      else if (a.p_action === "reject") { if (!a.p_notes) return err("Enter the reason"); Object.assign(p, { status: "rejected", decision_note: a.p_notes }); }
      else return err("That step is not possible now"); return ok(null); },
    promotion_grade: (a) => { window.__MOCK.calls.push(["promotion_grade", a]); const p = promos.find((x) => x.id === a.p_id), e = exams.find((x) => x.id === a.p_exam); if (!zoneLead) return err("Not allowed");
      if (!e) return err("Choose the test for this jerarquía"); if (a.p_scores.length !== e.questions.length) return err("Grade every question");
      let total = 0, max = 0; for (let i = 0; i < e.questions.length; i++) { const v = a.p_scores[i]; if (!(v >= 0 && v <= e.questions[i].points)) return err("Each grade must be between 0 and the question's points"); total += v; max += e.questions[i].points; }
      const pct = Math.round((1000 * total) / max) / 10; p.grade = { exam_id: e.id, title: e.title, scores: a.p_scores, total, max, pct, passed: pct >= e.pass_pct, pass_pct: e.pass_pct, notes: a.p_notes, by: name("p-me"), at: now() };
      return ok({ total, max, pct, passed: p.grade.passed, pass_pct: e.pass_pct }); },
    promotion_sign: (a) => { window.__MOCK.calls.push(["promotion_sign", a]); const p = promos.find((x) => x.id === a.p_id); if (!zoneLead) return err("Not allowed");
      if (p.status !== "visit") return err("The visit must be done first"); if (!grade(p) || !grade(p).passed) return err("The test must be passed first");
      if (!a.p_sig || !a.p_sig.picture) return err("Sign first");
      const nat = noOff(p.church_id), need = nat ? 1 : 2, step = nat ? "national" : p.signatures.some((s) => s.step === "zone_secretario") ? "zone_encargado" : "zone_secretario";
      if (p.signatures.some((s) => s.step === step)) return err("This step is already signed");
      p.signatures.push({ step, name: role === "master" ? "Administrador" : name("p-me"), role: nat ? "Encargado Nacional" : step === "zone_secretario" ? "Secretario de zona" : "Encargado de zona", method: a.p_sig.method, picture: a.p_sig.picture, at: now() });
      let code = null, acta = null; if (p.signatures.length === need) { code = "IDDI-" + Math.random().toString(36).slice(2, 8).toUpperCase(); acta = "ZSW-2026-" + String(promos.length).padStart(3, "0");
        Object.assign(p, { status: "approved", certificate_code: code, acta_number: acta, decided_at: now() }); ob.find((o) => o.person_id === p.person_id).rank = p.to_rank;
        certs.push({ code, person_id: p.person_id, title: "Exaltación a " + p.to_rank, issued_at: now(), kind: "promotion", file_id: null }); }
      return ok({ step, approved: p.signatures.length === need, code, acta }); },
    certificate_attach: (a) => { window.__MOCK.calls.push(["certificate_attach", a]); const c = certs.find((x) => x.code === a.p_code); if (!c) return err("Not found"); c.file_id = a.p_file; return ok(null); },
    certificate_verify: (a) => { const c = certs.find((x) => x.code === String(a.p_code).toUpperCase()); return ok(c ? { valid: true, title: c.title, person: name(c.person_id), issued_at: c.issued_at, kind: c.kind } : { valid: false, missing: true }); },
    exams_list: (a) => ok(exams.filter((e) => ancestorsOf(a.p_org).concat(desc(a.p_org)).includes(e.organization_id)).map((e) => ({ ...e, org_name: orgN(e.organization_id), org_kind: "zone",
      max_points: e.questions.reduce((s, q) => s + q.points, 0), can_edit: zoneLead, used: promos.filter((p) => p.grade && p.grade.exam_id === e.id).length }))),
    exam_save: (a) => { window.__MOCK.calls.push(["exam_save", a.p]); const p = a.p; if (!zoneLead) return err("Not allowed"); if (!p.title || p.title.trim().length < 3) return err("Enter the title");
      if (!p.questions.length) return err("Add the questions"); if (p.questions.some((q) => !(q.points > 0 && q.points <= 100))) return err("Each question needs its points (1 to 100)");
      const old = exams.find((e) => e.id === p.id); if (old) Object.assign(old, p, { updated_at: now() }); else exams.push({ ...p, id: id("ex"), updated_at: now() }); return ok("ex"); },
    suspensions_list: (a) => ok(susp.filter((s) => inScope(a.p_org, s.church_id)).map((s) => ({ ...s, person: name(s.person_id), church: orgN(s.church_id), reason: zoneLead ? s.reason : null,
      can_co_approve: s.status === "proposed" && role === "master", can_end: s.status === "active" && zoneLead }))),
    suspension_propose: (a) => { window.__MOCK.calls.push(["suspension_propose", a]); if (!zoneLead) return err("Not allowed"); if (!a.p_reason) return err("Enter the reason");
      susp.unshift({ id: id("sp"), person_id: a.p_person, church_id: P(a.p_person).church_id, status: "proposed", start_date: dAdd(0), planned_end: a.p_planned_end, reason: a.p_reason, letter: a.p_letter, letter_audience: a.p_audience,
        signatures: [noOff(P(a.p_person).church_id) ? { step: "national", role: "Nacional", name: name("p-me"), at: now() } : { step: "zone", role: "Zona", name: name("p-me"), at: now() }] });
      if (noOff(P(a.p_person).church_id)) startSusp(susp[0]); return ok("sp"); },
    suspension_decide: (a) => { window.__MOCK.calls.push(["suspension_decide", a]); const s = susp.find((x) => x.id === a.p_id); if (a.p_ok) {
      const step = s.signatures.some((g) => g.step === "national_secretario") ? "national_encargado" : "national_secretario";
      s.signatures.push({ step, role: step === "national_secretario" ? "Secretario Nacional" : "Encargado Nacional", name: "Administrador", at: now() }); if (step === "national_encargado") startSusp(s); } else s.status = "rejected"; return ok(null); },
    suspension_end: (a) => { const s = susp.find((x) => x.id === a.p_id); s.status = "ended"; const o = ob.find((x) => x.person_id === s.person_id); if (o) o.status = "active"; return ok(null); },
    documents_pending: (a) => ok(obDocs.filter((d) => inScope(a.p_org, d.church_id)).map((d) => ({ ...d, person: name(d.person_id), church: orgN(d.church_id) }))),
    document_review: (a) => { window.__MOCK.calls.push(["document_review", a]); if (!a.p_ok && !a.p_note) return err("Enter the reason"); const i = obDocs.findIndex((d) => d.id === a.p_file);
      if (obDocs[i].person_id === "p-me") return err("Someone else must approve your own documents"); obDocs.splice(i, 1); return ok(null); },
    salidas_list: (a) => ok(sal.filter((s) => inScope(a.p_org, s.church_id)).map((s) => ({ ...s, person: name(s.person_id), church: orgN(s.church_id), can_decide: s.status === "pending" && managed.has(s.church_id) && s.person_id !== "p-me" }))),
    salida_decide: (a) => { window.__MOCK.calls.push(["salida_decide", a]); const s = sal.find((x) => x.id === a.p_id); if (s.person_id === "p-me" && role !== "master") return err("Not allowed"); s.status = a.p_ok ? "approved" : "rejected"; return ok(null); },
    moves_list: (a) => ok(moves.filter((m) => m.steps.some((s) => desc(a.p_org).includes(s.org))).map((m) => ({ ...m, person: name(m.person_id), from_church: orgN(m.from_church), to_church: orgN(m.to_church),
      steps: m.steps.map((s) => ({ ...s, org_name: orgN(s.org) })), can_decide: m.status === "pending" && managed.has((m.steps.find((s) => s.status === "pending") || {}).org) }))),
    preacher_requests_list: (a) => ok(asks.filter((r) => inScope(a.p_org, r.church_id)).map((r) => { const x = assignments.find((y) => y.id === r.assignment_id), gone = x && ["rechazado", "cancelado"].includes(x.status);
      const st = r.status !== "assigned" ? r.status : gone ? "declined" : x.status === "confirmado" ? "confirmed" : "waiting", open = ["open", "declined"].includes(st);
      return { ...r, church: orgN(r.church_id), status: st, preacher: x ? name(x.preacher_person) : null, preacher_church: x ? orgN(P(x.preacher_person).church_id) : null, answer_note: x ? x.answer_note : null,
        approver: orgN(stepOrg(r.church_id)), can_decide: open && zoneLead, can_cancel: (open || st === "waiting" || st === "confirmed") && managed.has(r.church_id) }; })),
    preacher_request_roles: () => ok(asks.map((r) => ({ id: r.id, role: r.role || "predicador" }))),
    preacher_request_create: (a) => { const p = a.p; window.__MOCK.calls.push(["ask_create", p]); if (!managed.has(p.church_id)) return err("Not allowed"); if (!p.service_date || p.service_date < dAdd(0)) return err("Choose a date from today on");
      if (asks.some((r) => r.church_id === p.church_id && r.service_date === p.service_date && r.service_type === p.service_type && r.status === "open")) return err("There is already a request for that service");
      asks.push({ ...p, id: id("ask"), min_rank: p.min_rank || null, service_time: p.service_time || null, status: "open", requested_name: name("p-me"), created_at: now() }); return ok("ask"); },
    preacher_request_candidates: (a) => { const r = asks.find((x) => x.id === a.p_id), R = ["laico", "ayuda", "diacono", "ministro"]; if (!zoneLead) return err("Not allowed");
      return ok(ob.filter((o) => o.status === "active" && (!r.min_rank || R.indexOf(o.rank) >= R.indexOf(r.min_rank))).map((o) => { const c = P(o.person_id).church_id;
        return { person_id: o.person_id, name: name(o.person_id), rank: o.rank, church: orgN(c), zone: orgN((orgs.find((x) => x.id === c) || {}).parent_id), country: "", near: stepOrg(c) === stepOrg(r.church_id) ? 0 : 2,
          busy: assignments.filter((x) => x.preacher_person === o.person_id && x.service_date === r.service_date && ["pendiente", "confirmado"].includes(x.status)).map((x) => orgN(x.church_id)).join(", ") || null,
          away: o.person_id === "p-dan" && r.id === "ask-1", upcoming: assignments.filter((x) => x.preacher_person === o.person_id && ["pendiente", "confirmado"].includes(x.status)).length }; })); },
    preacher_request_assign: (a) => { window.__MOCK.calls.push(["ask_assign", a]); if (!zoneLead) return err("Not allowed"); const r = asks.find((x) => x.id === a.p_id), aid = id("pa");
      assignments.push({ id: aid, church_id: r.church_id, service_date: r.service_date, service_time: r.service_time, service_type: r.service_type, role: r.role || "predicador", preacher_person: a.p_person, status: "pendiente", note: r.note, requested_name: name("p-me") });
      Object.assign(r, { status: "assigned", assignment_id: aid }); return ok(null); },
    preacher_request_reject: (a) => { window.__MOCK.calls.push(["ask_reject", a]); if (!zoneLead) return err("Not allowed"); Object.assign(asks.find((x) => x.id === a.p_id), { status: "rejected", decision_note: a.p_note }); return ok(null); },
    preacher_request_cancel: (a) => { window.__MOCK.calls.push(["ask_cancel", a]); const r = asks.find((x) => x.id === a.p_id); const x = assignments.find((y) => y.id === r.assignment_id); if (x) x.status = "cancelado"; Object.assign(r, { status: "cancelled", decision_note: a.p_reason }); return ok(null); },
    // Fiestas: the national level sets them; the board opens 90 days before
    holidays_list: (a) => ok(hol.filter((h) => desc(a.p_org).length && (h.active || managed.has(h.organization_id))).map((h) => { const opens = dAddFrom(h.start_date, -h.opens_days);
      const mine = asks.filter((r) => r.holiday_id === h.id && inScope(a.p_org, r.church_id) && ["open", "assigned"].includes(r.status));
      return { ...h, country: orgN(h.organization_id), opens_on: opens, is_open: dAdd(0) >= opens, days_left: Math.round((new Date(h.start_date) - new Date(dAdd(0))) / 864e5), can_edit: managed.has(h.organization_id),
        asked: mine.length, booked: mine.filter((r) => r.status === "assigned").length }; })),
    holiday_save: (a) => { const p = a.p; window.__MOCK.calls.push(["holiday_save", p]); if (!managed.has(p.organization_id)) return err("Not allowed");
      if (!p.name) return err("Enter the name"); if (!p.start_date || !p.end_date || p.end_date < p.start_date) return err("Check the dates");
      if ((new Date(p.end_date) - new Date(p.start_date)) / 864e5 > 21) return err("A holiday lasts at most three weeks");
      const row = { organization_id: p.organization_id, name: p.name, start_date: p.start_date, end_date: p.end_date, opens_days: Number(p.opens_days) || 90, note: p.note || null, active: p.active !== false };
      if (p.id) Object.assign(hol.find((h) => h.id === p.id), row); else hol.push({ ...row, id: id("hol") }); return ok("hol"); },
    holiday_board: (a) => { const h = hol.find((x) => x.id === a.p_holiday); if (dAdd(0) < dAddFrom(h.start_date, -h.opens_days) && !managed.has(h.organization_id)) return err("The board opens later");
      const days = []; for (let d = h.start_date; d <= h.end_date; d = dAddFrom(d, 1)) days.push(d);
      return ok(ob.filter((o) => o.status === "active" && P(o.person_id).church_id && !["o-ss"].includes(P(o.person_id).church_id)).map((o) => { const c = P(o.person_id).church_id;
        const cells = days.map((d) => { const x = assignments.find((y) => y.preacher_person === o.person_id && y.service_date === d && ["pendiente", "confirmado"].includes(y.status));
          const away = o.person_id === "p-dan" && d === days[1];
          return { day: d, state: away ? "away" : x ? "taken" : "free", at: x ? orgN(x.church_id) : null }; });
        return { person_id: o.person_id, name: name(o.person_id), rank: o.rank, church: orgN(c), zone: orgN((orgs.find((x) => x.id === c) || {}).parent_id), near: 0, days: cells, free_days: cells.filter((x) => x.state === "free").length }; })); },
    holiday_request: (a) => { const p = a.p; window.__MOCK.calls.push(["holiday_request", p]); const h = hol.find((x) => x.id === p.holiday_id);
      if (!h) return err("Choose the holiday"); if (p.service_date < h.start_date || p.service_date > h.end_date) return err("Choose a day of the holiday"); if (!managed.has(p.church_id)) return err("Not allowed");
      const note = [h.name, p.preferred_person ? "Prefieren a " + name(p.preferred_person) : null, p.note || null].filter(Boolean).join(" · ");
      asks.push({ id: id("ask"), church_id: p.church_id, service_date: p.service_date, service_time: p.service_time || null, service_type: "especial", min_rank: null, note, status: "open", holiday_id: h.id, requested_name: name("p-me"), created_at: now() });
      return ok("ask"); },
    move_request: (a) => { window.__MOCK.calls.push(["move_request", a]); if (moves.some((m) => m.person_id === a.p_person && m.status === "pending")) return err("There is already a move in progress");
      moves.unshift({ id: id("mv"), person_id: a.p_person, from_church: P(a.p_person).church_id, to_church: a.p_to, reason: a.p_reason, status: "pending", requested_at: now(),
        steps: [{ level: "local", org: P(a.p_person).church_id, status: "approved", by_name: name("p-me") }, { level: "zone", org: "o-zsw", status: "pending" }] }); return ok("mv"); },
    move_decide: (a) => { window.__MOCK.calls.push(["move_decide", a]); const m = moves.find((x) => x.id === a.p_id), st = m.steps.find((s) => s.status === "pending");
      Object.assign(st, { status: a.p_ok ? "approved" : "rejected", by_name: name("p-me") }); if (!a.p_ok) m.status = "rejected"; else if (!m.steps.some((s) => s.status === "pending")) m.status = "approved"; return ok(null); },
  });
}

// ---- structure of a sociedad ----
{
  const props = [], now = () => new Date().toISOString(), lead = (x) => (x === "lider" ? "encargado" : x), same = (a, b) => lead(a.title) === lead(b.title) && (a.title !== "otro" || (a.custom_title || "").toLowerCase() === (b.custom_title || "").toLowerCase());
  const mine = (org) => myPositions.some((p) => p.organization_id === org), done = {}, me = role === "society" ? "Ana Morales" : role === "enc" ? "Daniel Pérez" : "Salomón Hernández";
  if (window.__PRACTICE) { const j = (f) => (people.find((p) => p.first_name === f && p.church_id === "o-oak") || {}).id;
    if (role !== "society") props.push({ id: "bp-1", organization_id: "s-oakland-juvenil", person_id: j("Sara"), title: "tesorero", custom_title: null, status: "pending", proposed_name: "Ana Morales", proposed_at: now() }, { id: "bp-2", organization_id: "s-oakland-juvenil", person_id: j("Gabriel"), title: "otro", custom_title: "Departamento social", status: "pending", proposed_name: "Ana Morales", proposed_at: now() });
    positions.push({ id: "pos-esp", person_id: j("Karla"), organization_id: "s-oakland-juvenil", title: "otro", custom_title: "Departamento espiritual" });
    minutes.push({ id: "mn-j", organization_id: "s-oakland-juvenil", meeting_date: dAdd(-9), title: "Reunión de la directiva", attendees: "", body: "Se revisaron las actividades del mes y se repartieron las responsabilidades.\nSe habló de visitar a los jóvenes que no han venido.", details: { start_time: "14:00", end_time: "15:10", place: "el salón de la iglesia", presides: "Jonathan Flores", secretary: "Ana Morales", prayer_open: "Luis Castro", prayer_close: "Karla Flores", agenda: "Culto juvenil de enero\nVisitas", next_date: dAdd(21) },
      present: [{ person: j("Jonathan"), name: "Jonathan Flores", role: "Encargado", grp: "directiva" }, { person: "p-ana", name: "Ana Morales", role: "Secretario", grp: "directiva" }, { person: "p-luis", name: "Luis Castro", grp: "miembro" }, { name: "Hno. Abel Torres (visita)", grp: "otro" }] });
    agreements.push({ id: "ag-j", minute_id: "mn-j", organization_id: "s-oakland-juvenil", number: "AS-" + dAdd(-9).slice(0, 4) + "-001", body: "Visitar a dos jóvenes cada semana.", status: "vigente" }); }
  const put = (p) => { positions.filter((x) => x.organization_id === p.organization_id && !x.end_date && same(x, p)).forEach((x) => { x.end_date = "today"; }); positions.push({ id: id("posn"), ...p });
    const h = positions.filter((x) => x.organization_id === p.organization_id && !x.end_date).map((x) => lead(x.title)); if (!done[p.organization_id] && ["encargado", "secretario", "tesorero"].every((k) => h.includes(k))) { done[p.organization_id] = now(); notifications.unshift({ id: id("n"), organization_id: "o-oak", title: "Directiva completa: " + orgN(p.organization_id), body: "", created_at: now() }); } };
  Object.assign(RPC, {
    board_get: (a) => { if (!managed.has(a.p_org) && !mine(a.p_org)) return err("Not allowed"); const o = orgs.find((x) => x.id === a.p_org), can = canAppoint(a.p_org, "secretario");
      return ok({ id: o.id, name: o.name, kind: o.kind, completed_at: done[o.id] || null, can_name: can, can_name_leader: canAppoint(a.p_org, "encargado"), can_propose: !can && mine(a.p_org), can_decide: canAppoint(a.p_org, "encargado"),
        held: positions.filter((p) => p.organization_id === o.id && !p.end_date).map((p) => ({ position_id: p.id, person_id: p.person_id, person: name(p.person_id), title: p.title, custom_title: p.custom_title || null, contact_email: p.contact_email || null })), proposals: props.filter((p) => p.organization_id === o.id && ["pending", "rejected"].includes(p.status)).map((p) => ({ ...p, person: name(p.person_id), by: p.proposed_name })) }); },
    board_pending: (a) => (managed.has(a.p_church) ? ok(props.filter((p) => p.status === "pending" && (orgs.find((o) => o.id === p.organization_id) || {}).parent_id === a.p_church).map((p) => ({ ...p, org_name: orgN(p.organization_id), person: name(p.person_id), by_name: p.proposed_name, now_person: null, can_decide: canAppoint(p.organization_id, "encargado") }))) : err("Not allowed")),
    board_set: (a) => { const p = a.p; window.__MOCK.calls.push(["board_set", p]); const can = canAppoint(p.organization_id, p.title); if (!can && (!mine(p.organization_id) || p.title === "encargado")) return err("Not allowed");
      props.filter((x) => x.organization_id === p.organization_id && ["pending", "rejected"].includes(x.status) && same(x, p)).forEach((x) => { x.status = "replaced"; }); if (can) { put(p); return ok("named"); } props.push({ id: id("bp"), ...p, status: "pending", proposed_name: me, proposed_at: now() }); return ok("proposed"); },
    board_decide: (a) => { window.__MOCK.calls.push(["board_decide", a]); const p = props.find((x) => x.id === a.p_id); if (!canAppoint(p.organization_id, "encargado")) return err("Not allowed"); if (!a.p_ok && !a.p_note) return err("Enter the reason"); Object.assign(p, { status: a.p_ok ? "approved" : "rejected", note: a.p_note }); if (a.p_ok) put({ person_id: p.person_id, organization_id: p.organization_id, title: p.title, custom_title: p.custom_title }); return ok(null); },
  });
}
// ---- schedule (Programa) and official letters ----
{
  const OBR = ["p-me", "p-dan", "p-luis", "p-pedro", "p-osc", "p-rene"], par = (i) => (orgs.find((o) => o.id === i) || {}).parent_id, kind = (i) => (orgs.find((o) => o.id === i) || {}).kind, P = (i) => people.find((p) => p.id === i), now = () => new Date().toISOString();
  const may = (church, soc) => managed.has(church) || (role === "society" && soc === "s-oakland-juvenil"), on = (x) => ["pendiente", "confirmado"].includes(x.status);
  const grp = (p, church, soc) => (OBR.includes(p.id) && (p.church_id === church || (kind(soc) !== "department" && par(p.church_id) === par(church))) ? "obrero" : p.church_id === church && soc ? "grey" : null);
  const app = (i) => OBR.includes(i) || i === "p-ana" || people.indexOf(P(i)) % 2 === 0, lab = (x) => ({ predicador: "Predicador", superintendente: "Superintendente", dinamica: "Dinámica", refrigerio: "Refrigerio" }[x.role || "predicador"] || x.role_label);
  const mins = (h) => (h ? +h.slice(0, 2) * 60 + +h.slice(3, 5) : null), clash = (p, church, d, h) => assignments.some((x) => x.preacher_person === p && x.service_date === d && on(x) && x.church_id !== church && (mins(x.service_time) === null || mins(h) === null || Math.abs(mins(x.service_time) - mins(h)) < 180));
  if (window.__PRACTICE && role !== "natsv") { const sat = (k) => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay()) % 7) + 7 * k); return isoD(d); };
    [[1, "superintendente", "p-ana", "confirmado"], [1, "predicador", "p-luis", "confirmado"], [1, "refrigerio", null, "confirmado", "Familia Ramírez"], [2, "superintendente", "p-luis", "rechazado"], [2, "predicador", "p-pedro", "pendiente"]].forEach(([k, r, p, status, nm]) => assignments.push({ id: id("pa"), church_id: "o-oak", society_id: "s-oakland-juvenil", service_date: sat(k), service_time: "14:00:00", service_type: "juvenil", role: r, preacher_person: p, person_name: nm || null, no_app: !p, status, answer_note: status === "rechazado" ? "Estaré de viaje" : null, requested_name: "Ana Morales" })); }
  const letters = []; let ln = 0;
  const names = { local: "Salomón Hernández", enc: "Daniel Pérez", zone: "Salomón Hernández", natsv: "Salomón Hernández", master: "Administrador" }, my = names[role] || "Salomón Hernández";
  const stepsOf = (l) => { const k = kind(l.origin), nat = k === "church" ? par(par(l.origin)) : k === "zone" ? par(l.origin) : k === "national" ? l.origin : null, sv = nat === "o-sv", out = [];
    if (k !== "national") out.push({ turn: 0, label: "origin", oid: l.origin }); if (k === "church" && l.reach !== "church" && !sv) out.push({ turn: 1, label: "zone", oid: par(l.origin) });
    if (k === "national" || l.reach === "national") sv ? out.push({ turn: 2, label: "national", oid: nat }) : ["national_secretario", "national_encargado"].forEach((x) => out.push({ turn: 2, label: x, oid: nat }));
    if (l.reach === "international") orgs.filter((o) => o.kind === "national" && o.id !== nat).forEach((o) => out.push({ turn: 3, label: "country", oid: o.id })); return out.map((s) => ({ ...s, org: orgN(s.oid), ...(l.sigs.find((g) => g.label === s.label && g.oid === s.oid) || {}) })); };
  const missing = (l) => { const m = stepsOf(l).filter((s) => !s.name), t = Math.min(...m.map((s) => s.turn)); return m.filter((s) => s.turn === t); };
  const mineStep = (l, org) => (l.status === "review" ? missing(l).find((s) => s.oid === org && (role === "master" || myPositions.some((p) => p.organization_id === org))) : null);
  const signIt = (l, s, nm, sig = {}) => { l.sigs.push({ label: s.label, oid: s.oid, name: nm, role: (s.label === "national_encargado" ? "Encargado" : "Secretario") + " · " + orgN(s.oid), at: now(), picture: sig.picture || null });
    if (!missing(l).length) Object.assign(l, { status: "approved", approved_at: now(), number: `CAR-${{ church: "IG", zone: "CZ", national: "CN", international: "CI" }[kind(l.origin)]}-${now().slice(0, 4)}-${String(++ln).padStart(3, "0")}` }); };
  const L = (origin, reach, title, body, signers, extra = {}) => { const l = { id: id("lt"), origin, reach, reach_org: reach === "church" ? origin : reach === "international" ? "o-int" : reach === "zone" ? (kind(origin) === "zone" ? origin : par(origin)) : kind(origin) === "church" ? par(par(origin)) : kind(origin) === "zone" ? par(origin) : origin, audience: "office", addressee: null, title, body, link: null, status: "review", sigs: [], sent_at: now(), created_name: signers[0], ...extra }; signers.forEach((n) => signIt(l, missing(l)[0], n)); letters.unshift(l); return l; };
  if (window.__PRACTICE) {
    L("o-oak", "church", "Constancia de membresía", "Por medio de la presente hacemos constar que la hermana Elena Ramírez es miembro activo de esta iglesia.", ["Salomón Hernández"], { addressee: "A quien corresponda" });
    L("o-oak", "zone", "Permiso para usar el salón de la zona", "Pedimos permiso para usar el salón el domingo 14 para la reunión de jóvenes.", ["Salomón Hernández"]);
    L("o-lodi", "national", "Ayuda para reparar el techo", "La iglesia de Lodi pide el apoyo de la administración nacional para reparar el techo del templo.", ["Ruth Medina"]);
    const back = L("o-oak", "national", "Invitación al aniversario", "Invitamos a la administración nacional al aniversario de la iglesia.", ["Salomón Hernández"]); Object.assign(back, { status: "returned", decision_note: "Falta la fecha del aniversario.", decided_name: "Joel Navarro" });
    L("o-zsw", "zone", "Reunión de encargados", "Los esperamos el primer domingo del mes a las 10:00.", ["Joel Navarro"], { audience: "churches" });
    if (role === "natsv") L("o-usa", "international", "Carta de comunión entre naciones", "Proponemos una carta de comunión firmada por todos los países.", ["Marta Solís", "Elías Prado"]);
    if (role === "natsv") L("o-ss", "national", "Pedido de himnarios", "La iglesia de San Salvador pide cuarenta himnarios.", ["Óscar Melgar"]);
  }
  const up = (i) => { const out = []; let o = i; while (o) { out.push(o); o = par(o); } return out; };
  const box = (l, org) => { const st = stepsOf(l); if (l.origin === org) return "mine"; if (["review", "returned"].includes(l.status)) return st.some((s) => s.oid === org && s.turn <= Math.min(...missing(l).map((x) => x.turn))) ? "steps" : null;
    if (l.status !== "approved" || l.reach === "church") return null; return st.some((s) => s.oid === org) || l.reach_org === org || (l.reach === "international" && kind(org) === "national") || (l.audience === "churches" && up(org).includes(l.reach_org)) ? "in" : null; };
  const view = (l, org) => ({ ...l, box: box(l, org), origin: orgN(l.origin), origin_org: l.origin, reach_name: orgN(l.reach_org), my_turn: !!mineStep(l, org), waiting: l.status === "review" ? missing(l) : [] });
  Object.assign(RPC, {
    duty_people: (a) => (may(a.p_church, a.p_society) ? ok(people.filter((p) => p.status === "active").map((p) => ({ id: p.id, name: name(p.id), church: orgN(p.church_id), grp: grp(p, a.p_church, a.p_society), own: p.church_id === a.p_church, has_app: app(p.id) })).filter((p) => p.grp).sort((x, y) => y.own - x.own || x.name.localeCompare(y.name))) : err("Not allowed")),
    duty_days: (a) => ok([...assignments.filter((x) => x.preacher_person && on(x) && x.service_date >= a.p_from && x.service_date <= a.p_to).map((x) => ({ person_id: x.preacher_person, service_date: x.service_date, service_time: x.service_time, church: orgN(x.church_id), same_church: x.church_id === a.p_church, part: lab(x), away: false })),
      ...away.flatMap((u) => { const out = []; for (let d = new Date(u.from_date + "T12:00:00"); isoD(d) <= u.to_date; d.setDate(d.getDate() + 1)) out.push({ person_id: u.person_id, service_date: isoD(d), away: true }); return out; })]),
    duties_list: (a) => ok(assignments.filter((x) => (x.society_id === a.p_org || desc(a.p_org).includes(x.church_id)) && x.service_date >= a.p_from && x.service_date <= a.p_to).sort((x, y) => (x.service_date + (x.service_time || "99")).localeCompare(y.service_date + (y.service_time || "99")))
      .map((x) => ({ ...x, role: x.role || "predicador", role_label: x.role_label || null, society_id: x.society_id || null, society: x.society_id ? orgN(x.society_id) : null, church: orgN(x.church_id), person_id: x.preacher_person || null, person: x.preacher_person ? name(x.preacher_person) : x.person_name, person_church: x.preacher_person ? orgN(P(x.preacher_person).church_id) : null, is_obrero: OBR.includes(x.preacher_person), no_app: !!x.no_app, can_edit: may(x.church_id, x.society_id) }))),
    duties_save: (a) => { const p = a.p; window.__MOCK.calls.push(["duties", p]); if (!may(p.church_id, p.society_id)) return err("Not allowed"); const skipped = []; let saved = 0;
      p.cancel.forEach((i) => { const x = assignments.find((y) => y.id === i); if (x) x.status = "cancelado"; });
      p.add.forEach((d) => { const who = d.person && P(d.person), why = d.service_date < dAdd(0) ? "date" : !who && !d.name ? "who" : who && !grp(who, p.church_id, p.society_id) ? "who" : ["predicador", "superintendente"].includes(d.role) && assignments.some((x) => on(x) && x.church_id === p.church_id && (x.society_id || null) === (p.society_id || null) && x.service_date === d.service_date && x.service_type === d.service_type && (x.service_time || "").slice(0, 5) === (d.service_time || "") && (x.role || "predicador") === d.role) ? "taken"
          : who && away.some((u) => u.person_id === d.person && d.service_date >= u.from_date && d.service_date <= u.to_date) ? "away" : who && clash(d.person, p.church_id, d.service_date, d.service_time) ? "busy" : null;
        if (why) return skipped.push({ date: d.service_date, role: d.role, person: d.person, name: who ? name(d.person) : d.name, why }); const no_app = !who || !app(d.person); saved++;
        assignments.push({ id: id("pa"), church_id: p.church_id, society_id: p.society_id || null, service_date: d.service_date, service_time: d.service_time ? d.service_time + ":00" : null, service_type: d.service_type, role: d.role, role_label: d.label || null, preacher_person: d.person || null, person_name: who ? null : d.name, no_app, status: no_app ? "confirmado" : "pendiente", note: d.note || null, requested_name: my }); });
      return ok({ saved, cancelled: p.cancel.length, skipped }); },
    letters_list: (a) => ok(letters.map((l) => view(l, a.p_org)).filter((l) => l.box)),
    letter_get: (a) => { const l = letters.find((x) => x.id === a.p_id), v = l && view(l, a.p_org); if (!v || !v.box) return err("Not allowed"); const own = myPositions.some((p) => p.organization_id === l.origin) || role === "master"; return ok({ ...v, steps: stepsOf(l), can_edit: l.status === "returned" && own, can_cancel: ["review", "returned"].includes(l.status) && own }); },
    letter_send: (a) => { window.__MOCK.calls.push(["letter_send", a]); const p = a.p; let l = p.id && letters.find((x) => x.id === p.id); if (l) Object.assign(l, { sigs: [], status: "review", decision_note: null, sent_at: now() }); const n = L(l ? l.origin : p.origin_org, p.reach, p.title, p.body, [], { audience: p.audience, addressee: p.addressee || null, link: p.link || null, created_name: my }); if (l) letters.splice(letters.indexOf(l), 1); signIt(n, missing(n)[0], my, a.p_sig); return ok(n.id); },
    letter_decide: (a) => { window.__MOCK.calls.push(["letter_decide", a]); const l = letters.find((x) => x.id === a.p_id), s = mineStep(l, a.p_org); if (!s) return err("Not allowed"); if (a.p_ok) signIt(l, s, my, a.p_sig); else { if (!a.p_note) return err("Enter the reason"); Object.assign(l, { status: "returned", decision_note: a.p_note, decided_name: my }); } return ok(null); },
    letter_cancel: (a) => { window.__MOCK.calls.push(["letter_cancel", a]); Object.assign(letters.find((x) => x.id === a.p_id), { status: "cancelled", decision_note: a.p_reason, decided_name: my }); return ok(null); },
  });
}

{ const baseCtx = RPC.app_context; RPC.app_context = () => { const base = baseCtx().data;
  return ok({ ...base, person: base.person ? { ...base.person, preaches: role === "local" || role === "preacher" } : null, my_preaching: myAssign().filter((x) => ["pendiente", "confirmado"].includes(x.status)).length, notices_unread: notices.filter((n) => !n.read_at).length }); }; }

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
