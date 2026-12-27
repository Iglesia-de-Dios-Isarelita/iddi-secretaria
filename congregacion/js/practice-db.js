// Stand-in for supabase-js for Congregación: sample church data kept in this tab only. Used by practice mode
// ("Probar con datos de ejemplo") and by the automated browser tests. Nothing leaves the browser.
// Page query: ?role=member|secretario|encargado|society|zone, ?out=1 (signed out).
const qs = new URLSearchParams(location.search);
const role = qs.get("role") || "member";
let seq = 0; const id = (p) => `${p}-n${++seq}`;
const today = () => new Date().toISOString().slice(0, 10);
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();

const O = (oid, kind, name, parent, extra = {}) => ({ id: oid, kind, name, parent_id: parent, subtype: null, active: true, ...extra });
const orgs = [O("o-int", "international", "Administración Internacional", null), O("o-usa", "national", "Administración Nacional Estados Unidos", "o-int"),
  O("o-zsw", "zone", "Zona Suroeste", "o-usa"),
  O("o-oak", "church", "Oakland", "o-zsw", { address: "1234 International Blvd, Oakland, CA", service_times: "Sábado 10:00 · Miércoles 19:00", phone: "(510) 555-0142" }),
  O("o-lodi", "church", "Lodi", "o-zsw"), O("o-mad", "church", "Madera", "o-zsw")];
for (const c of ["o-oak", "o-lodi", "o-mad"]) for (const s of ["femenil", "varonil", "juvenil", "infantil"])
  orgs.push(O(`s-${c.slice(2)}-${s}`, "society", "Sociedad " + s[0].toUpperCase() + s.slice(1), c, { subtype: s }));
const org = (oid) => orgs.find((o) => o.id === oid);
const desc = (root) => { const out = [root]; for (let i = 0; i < out.length; i++) orgs.filter((o) => o.parent_id === out[i]).forEach((o) => out.push(o.id)); return out; };
const anc = (oid) => { const out = []; let o = org(oid); while (o) { out.push(o.id); o = org(o.parent_id); } return out; };

const P = (pid, church, first, last, extra = {}) => ({ id: pid, church_id: church, first_name: first, last_name: last, sex: "M", birth_date: null, phone: null, email: null,
  address: null, preferred_language: "es", family_id: null, family_role: null, baptism_date: null, baptism_place: null, presentation_date: null, joined_date: null,
  came_from: null, status: "active", emergency_name: null, emergency_phone: null, abilities: null, ...extra });
const families = [{ id: "f-her", church_id: "o-oak", name: "Familia Hernández" }, { id: "f-ram", church_id: "o-oak", name: "Familia Ramírez" }];
const people = [
  P("p-rosa", "o-oak", "Rosa", "Hernández", { sex: "F", birth_date: "1985-03-08", phone: "(510) 555-0108", email: "rosa.hernandez@gmail.com", address: "88 Fruitvale Ave, Oakland", family_id: "f-her", family_role: "cabeza",
    baptism_date: "2003-08-16", baptism_place: "Oakland", joined_date: "2001-05-01", came_from: "Iglesia de Hayward", emergency_name: "Elena Ramírez", emergency_phone: "(510) 555-0120", abilities: "Canto, cocina" }),
  P("p-sam", "o-oak", "Samuel", "Hernández", { birth_date: "2012-11-25", family_id: "f-her", family_role: "hijo", presentation_date: "2013-02-09" }),
  P("p-abi", "o-oak", "Abigail", "Hernández", { sex: "F", birth_date: "2018-06-17", family_id: "f-her", family_role: "hija", presentation_date: "2018-09-01" }),
  P("p-me", "o-oak", "Salomón", "Hernández", { birth_date: "1980-05-17", email: "secretario@iddioakland.org", baptism_date: "1998-04-04" }),
  P("p-dan", "o-oak", "Daniel", "Pérez", { birth_date: "1975-09-02", email: "encargado@iddioakland.org", baptism_date: "1994-07-09" }),
  P("p-ana", "o-oak", "Ana", "Morales", { sex: "F", birth_date: "1994-03-01", email: "juvenil@iddioakland.org", baptism_date: "2010-06-12" }),
  P("p-jose", "o-oak", "José", "Ramírez", { birth_date: "1978-02-11", family_id: "f-ram", family_role: "cabeza", baptism_date: "1996-03-02" }),
  P("p-elena", "o-oak", "Elena", "Ramírez", { sex: "F", birth_date: "1981-07-23", family_id: "f-ram", family_role: "conyuge", baptism_date: "1999-10-10" }),
  P("p-dani", "o-oak", "Daniela", "Ramírez", { sex: "F", birth_date: "2007-04-02", family_id: "f-ram", family_role: "hija" }),
  P("p-luis", "o-oak", "Luis", "Castro", { birth_date: "1993-06-10", baptism_date: "2011-05-07" }),
  P("p-zone", "o-lodi", "Ruth", "Medina", { sex: "F", email: "suroeste@iddieua.org" }),
  P("p-joel", "o-lodi", "Joel", "Navarro"), P("p-caleb", "o-mad", "Caleb", "Ibarra"), P("p-lidia", "o-mad", "Lidia", "Soto", { sex: "F" }),
  P("p-fel", "o-oak", "Felipe", "Ortega", { birth_date: "1950-01-09", status: "inactive" }),
];
const memberships = [["p-rosa", "s-oak-femenil"], ["p-sam", "s-oak-infantil"], ["p-abi", "s-oak-infantil"], ["p-me", "s-oak-varonil"], ["p-dan", "s-oak-varonil"],
  ["p-ana", "s-oak-juvenil"], ["p-jose", "s-oak-varonil"], ["p-elena", "s-oak-femenil"], ["p-dani", "s-oak-juvenil"], ["p-luis", "s-oak-juvenil"]]
  .map(([p, o]) => ({ person_id: p, organization_id: o, since: "2020-01-01" }));
const positions = [
  { id: "pos-1", person_id: "p-me", organization_id: "o-oak", title: "secretario", start_date: "2024-01-06", is_public: true, contact_email: "secretaria@iddioakland.org" },
  { id: "pos-2", person_id: "p-dan", organization_id: "o-oak", title: "encargado", start_date: "2022-03-05", is_public: true, contact_email: "encargado@iddioakland.org" },
  { id: "pos-3", person_id: "p-jose", organization_id: "o-oak", title: "suplente", start_date: "2022-03-05" },
  { id: "pos-4", person_id: "p-elena", organization_id: "o-oak", title: "tesorero", start_date: "2023-01-07" },
  { id: "pos-5", person_id: "p-ana", organization_id: "s-oak-juvenil", title: "secretario", start_date: "2024-02-03", contact_email: "juvenil@iddioakland.org" },
  { id: "pos-6", person_id: "p-zone", organization_id: "o-zsw", title: "secretario", start_date: "2021-01-01", contact_email: "suroeste@iddieua.org" },
  { id: "pos-7", person_id: "p-joel", organization_id: "o-lodi", title: "encargado", start_date: "2020-01-01" },
  { id: "pos-8", person_id: "p-caleb", organization_id: "o-mad", title: "encargado", start_date: "2026-12-01" },
  { id: "pos-9", person_id: "p-lidia", organization_id: "o-mad", title: "secretario", start_date: "2025-01-01" },
  { id: "pos-0", person_id: "p-luis", organization_id: "s-oak-juvenil", title: "lider", start_date: "2019-01-01", end_date: "2023-12-31", end_reason: "Terminó su periodo" },
];
const announcements = [
  { id: "a-1", organization_id: "o-oak", society_subtype: null, title: "Santa Cena", body: "El sábado 20 de diciembre celebraremos la Santa Cena. Prepárese en oración.", status: "published", expires_on: null, author_person: "p-me", author_user: "u-me", published_at: ago(1), updated_at: ago(1), reject_reason: null },
  { id: "a-2", organization_id: "o-zsw", society_subtype: "juvenil", title: "Convivio juvenil de zona", body: "Todos los jóvenes de la Zona Suroeste: convivio en Lodi el 27 de diciembre, 2:00 p. m.", status: "published", expires_on: null, author_person: "p-zone", author_user: "u-zone", published_at: ago(3), updated_at: ago(3), reject_reason: null },
  { id: "a-3", organization_id: "o-usa", society_subtype: null, title: "Ayuno nacional", body: "Primer sábado de enero: ayuno nacional por la obra en Estados Unidos.", status: "published", expires_on: null, author_person: null, author_user: "u-x", published_at: ago(6), updated_at: ago(6), reject_reason: null },
  { id: "a-4", organization_id: "o-oak", society_subtype: "femenil", title: "Reunión de la Sociedad Femenil", body: "Domingo a las 4:00 p. m. en el salón.", status: "pending", expires_on: null, author_person: "p-me", author_user: "u-me", published_at: null, updated_at: ago(0.2), reject_reason: null },
];
const approvals = [{ announcement_id: "a-1", user_id: "u-dan", person_id: "p-dan", as_title: "encargado", approved_at: ago(1) }];
const prayers = [
  { id: "pr-1", person_id: "p-rosa", church_id: "o-oak", body: "Por la salud de mi mamá, que está en el hospital.", only_encargado: false, status: "praying", testimony: null, leader_note: "Estamos orando cada día, hermana.", created_at: ago(4) },
  { id: "pr-2", person_id: "p-jose", church_id: "o-oak", body: "Por trabajo estable para mi familia.", only_encargado: true, status: "open", testimony: null, leader_note: null, created_at: ago(1) },
];
const corrections = [{ id: "c-1", person_id: "p-jose", church_id: "o-oak", message: "Mi fecha de bautismo es 2 de marzo de 1996, no de 1997.", status: "open", note: null, created_at: ago(2), handled_at: null }];

// ---- who is signed in ----
const duties = [{ id: "du-1", person: "p-rosa", church: "Oakland", society: "Sociedad Femenil", service_date: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), service_time: "14:00:00", service_type: "femenil", role: "superintendente", role_label: null, status: "pendiente" }];
const ME = { member: "p-rosa", secretario: "p-me", encargado: "p-dan", society: "p-ana", zone: "p-zone" }[role] || "p-rosa";
const UID = { member: "u-rosa", secretario: "u-me", encargado: "u-dan", society: "u-ana", zone: "u-zone" }[role] || "u-rosa";
const meP = () => people.find((p) => p.id === ME);
const myPos = () => positions.filter((p) => p.person_id === ME && !p.end_date);
const isAdmin = () => myPos().length > 0;
const adminOrgs = () => myPos().filter((p) => ["encargado", "suplente", "secretario"].includes(p.title) && ["church", "zone", "national", "international"].includes(org(p.organization_id).kind)).map((p) => p.organization_id);
const societyOrgs = () => myPos().filter((p) => ["lider", "secretario"].includes(p.title) && org(p.organization_id).kind === "society").map((p) => p.organization_id);
const scope = () => new Set([...adminOrgs().flatMap(desc), ...societyOrgs()]);
const canManage = (oid) => adminOrgs().flatMap(desc).includes(oid);
const titlesAt = (oid) => myPos().filter((p) => p.organization_id === oid).map((p) => p.title);
const levelOf = (oid) => { const o = org(oid); return o.kind === "society" || o.kind === "department" ? o.parent_id : o.id; };
const nm = (pid) => { const p = people.find((x) => x.id === pid); return p ? p.first_name + " " + p.last_name : "—"; };
const subsOf = (pid) => memberships.filter((m) => m.person_id === pid).map((m) => org(m.organization_id));
const ageOf = (d) => d ? Math.floor((Date.now() - new Date(d + "T00:00:00")) / 3.15576e10) : null;
const ok = (data) => ({ data, error: null });
const err = (message) => ({ data: null, error: { message } });
window.__MOCK = { people, announcements, approvals, prayers, corrections, calls: [] };
const log = (k, a) => window.__MOCK.calls.push([k, a]);

function approvalTitle(a) {
  const lv = org(levelOf(a.organization_id)), ts = titlesAt(lv.id);
  if (lv.kind === "church") return ts.includes("encargado") ? "encargado" : ts.includes("suplente") ? "suplente" : null;
  if (lv.kind === "zone") return ts.includes("secretario") ? "secretario" : null;
  return ts.includes("encargado") ? "encargado" : ts.includes("secretario") ? "secretario" : null;
}
function ready(a) {
  const lv = org(levelOf(a.organization_id)), got = approvals.filter((x) => x.announcement_id === a.id).map((x) => x.as_title);
  if (lv.kind === "church") return got.includes("encargado") || got.includes("suplente");
  if (lv.kind === "zone") return got.includes("secretario");
  return got.includes("encargado") && got.includes("secretario");
}
const canWrite = (oid) => adminOrgs().includes(oid) || societyOrgs().includes(oid);
const prayerReader = (r) => titlesAt(r.church_id).some((t) => t === "encargado" || t === "suplente" || (t === "secretario" && !r.only_encargado));

const RPC = {
  set_my_preferences: (a) => { log("prefs", a); return ok(null); },
  cg_context: () => { const p = meP(), z = org(anc(p.church_id).find((x) => org(x).kind === "zone")), n = org(anc(p.church_id).find((x) => org(x).kind === "national"));
    return ok({ email: p.email, is_master: false, is_admin: isAdmin(), church_email: role !== "member", prefs: null,
      person: { id: p.id, first_name: p.first_name, last_name: p.last_name, sex: p.sex, church_id: p.church_id, church: org(p.church_id).name, zone: z && z.name, zone_id: z && z.id, country: n && n.name, country_id: n && n.id },
      positions: isAdmin() ? myPos().map((x) => ({ title: x.title, custom_title: null, organization_id: x.organization_id, kind: org(x.organization_id).kind, org_name: org(x.organization_id).name })) : [],
      write_orgs: isAdmin() ? [...adminOrgs(), ...societyOrgs()].map((oid) => ({ id: oid, name: org(oid).name, kind: org(oid).kind, subtype: org(oid).subtype })) : [],
      scopes: isAdmin() ? orgs.filter((o) => scope().has(o.id)).map((o) => ({ id: o.id, name: o.name, kind: o.kind, parent_id: o.parent_id, subtype: o.subtype })) : [] }); },
  my_duties: () => ok(duties.filter((d) => d.person === ME)),
  preaching_answer: (a) => { log("duty", a); const d = duties.find((x) => x.id === a.p_id && x.person === ME); if (!d) return err("Not allowed"); if (!a.p_accept && !a.p_note) return err("Enter the reason"); d.status = a.p_accept ? "confirmado" : "rechazado"; return ok(null); },
  cg_me: () => { const v = meP(); const fam = v.family_id && families.find((f) => f.id === v.family_id);
    return ok({ person: { ...v }, societies: subsOf(v.id).map((o) => ({ name: o.name, kind: o.kind, subtype: o.subtype, since: "2020-01-01" })),
      positions: myPos().map((p) => ({ title: p.title, custom_title: null, org_name: org(p.organization_id).name, since: p.start_date })),
      family: fam ? { name: fam.name, members: people.filter((f) => f.family_id === fam.id && f.id !== v.id && f.status === "active").map((f) => ({ id: f.id, first_name: f.first_name, last_name: f.last_name, sex: f.sex, family_role: f.family_role, birth_date: f.birth_date, baptism_date: f.baptism_date, presentation_date: f.presentation_date, societies: subsOf(f.id).map((o) => o.name) })) } : null,
      leaders: positions.filter((p) => p.organization_id === v.church_id && !p.end_date && ["encargado", "suplente", "secretario", "tesorero"].includes(p.title))
        .map((p) => ({ title: p.title, name: nm(p.person_id), email: p.is_public ? p.contact_email : null })),
      church: (({ name, address, city, phone, service_times }) => ({ name, address, city, phone, service_times }))(org(v.church_id)) }); },
  cg_announcements: () => { const v = meP(), mine = subsOf(v.id), up = anc(v.church_id);
    return ok(announcements.filter((a) => a.status === "published" && (!a.expires_on || a.expires_on >= today()) && (up.includes(a.organization_id) || mine.some((o) => o.id === a.organization_id))
      && (!a.society_subtype || mine.some((o) => o.subtype === a.society_subtype)))
      .sort((a, b) => b.published_at.localeCompare(a.published_at))
      .map((a) => ({ id: a.id, title: a.title, body: a.body, org_name: org(a.organization_id).name, org_kind: org(a.organization_id).kind, society_subtype: a.society_subtype, published_at: a.published_at, expires_on: a.expires_on }))); },
  cg_prayer_submit: (a) => { log("prayer", a); if ((a.p_body || "").trim().length < 3) return err("Write your request");
    const r = { id: id("pr"), person_id: ME, church_id: meP().church_id, body: a.p_body.trim(), only_encargado: !!a.p_only_encargado, status: "open", testimony: null, leader_note: null, created_at: new Date().toISOString() };
    prayers.push(r); return ok(r.id); },
  cg_my_prayers: () => ok(prayers.filter((r) => r.person_id === ME).sort((a, b) => b.created_at.localeCompare(a.created_at))),
  cg_prayer_answered: (a) => { const r = prayers.find((x) => x.id === a.p_id && x.person_id === ME); if (!r) return err("Not found"); r.status = "answered"; r.testimony = a.p_testimony; log("answered", a); return ok(null); },
  cg_correction_submit: (a) => { log("correction", a); if ((a.p_message || "").trim().length < 3) return err("Write what needs to change");
    corrections.push({ id: id("c"), person_id: ME, church_id: meP().church_id, message: a.p_message.trim(), status: "open", note: null, created_at: new Date().toISOString(), handled_at: null }); return ok("c"); },
  cg_my_corrections: () => ok(corrections.filter((c) => c.person_id === ME).slice().reverse()),
  cg_admin_counts: () => ok(isAdmin() ? { to_approve: announcements.filter((a) => a.status === "pending" && approvalTitle(a) && !approvals.some((x) => x.announcement_id === a.id && x.user_id === UID)).length,
    prayers: prayers.filter((r) => r.status === "open" && prayerReader(r)).length, corrections: corrections.filter((c) => c.status === "open" && canManage(c.church_id)).length } : {}),
  cg_churches: () => isAdmin() ? ok(orgs.filter((o) => o.kind === "church").map((o) => ({ id: o.id, name: o.name, zone_name: "Zona Suroeste", country_name: "Administración Nacional Estados Unidos" }))) : err("Not allowed"),
  cg_directory: (a) => { if (!isAdmin()) return err("Not allowed"); const inScope = a.p_scope ? new Set(desc(a.p_scope)) : null;
    return ok(positions.filter((p) => !p.end_date).filter((p) => { const o = org(p.organization_id); return (!a.p_subtype || o.subtype === a.p_subtype) && (!inScope || inScope.has(o.id)); })
      .map((p) => { const o = org(p.organization_id), ch = org(anc(o.id).find((x) => org(x).kind === "church") || "");
        return { person_name: nm(p.person_id), title: p.title, custom_title: null, contact_email: p.contact_email || null, organization_id: o.id, org_name: o.name, org_kind: o.kind, subtype: o.subtype,
          church_id: ch ? ch.id : null, church_name: ch ? ch.name : null, zone_name: "Zona Suroeste", country_name: "Administración Nacional Estados Unidos" }; })); },
  cg_members: (a) => { if (!scope().has(a.p_org)) return err("Not allowed"); const sc = new Set(desc(a.p_org));
    return ok(people.filter((p) => (sc.has(p.church_id) && canManage(p.church_id)) || memberships.some((m) => m.person_id === p.id && m.organization_id === a.p_org))
      .filter((p) => !a.p_society || subsOf(p.id).some((o) => o.subtype === a.p_society))
      .map((p) => ({ id: p.id, first_name: p.first_name, last_name: p.last_name, sex: p.sex, birth_date: p.birth_date, age: ageOf(p.birth_date), church_id: p.church_id, church_name: org(p.church_id).name,
        status: p.status, phone: p.phone, email: p.email, family_name: (families.find((f) => f.id === p.family_id) || {}).name || null, baptism_date: p.baptism_date, presentation_date: p.presentation_date,
        joined_date: p.joined_date, societies: subsOf(p.id).map((o) => ({ name: o.name, subtype: o.subtype })),
        positions: positions.filter((x) => x.person_id === p.id && !x.end_date).map((x) => ({ title: x.title, custom_title: null, org: org(x.organization_id).name })) }))
      .sort((x, y) => (x.church_name + x.last_name + x.first_name).localeCompare(y.church_name + y.last_name + y.first_name))); },
  cg_person_history: (a) => { const v = people.find((p) => p.id === a.p_person); if (!v) return err("Not allowed");
    return ok({ name: nm(v.id), status: v.status, birth_date: v.birth_date, joined_date: v.joined_date, came_from: v.came_from, baptism_date: v.baptism_date, baptism_place: v.baptism_place, presentation_date: v.presentation_date,
      church: org(v.church_id).name, societies: memberships.filter((m) => m.person_id === v.id).map((m) => ({ name: org(m.organization_id).name, since: m.since })),
      positions: positions.filter((p) => p.person_id === v.id).map((p) => ({ title: p.title, custom_title: null, org: org(p.organization_id).name, start: p.start_date, end: p.end_date || null, end_reason: p.end_reason || null })) }); },
  cg_level_summary: (a) => { if (!scope().has(a.p_org)) return err("Not allowed");
    return ok(orgs.filter((o) => o.kind === "church" && desc(a.p_org).includes(o.id) && scope().has(o.id)).map((c) => { const ps = people.filter((p) => p.church_id === c.id && p.status === "active"); const n = (s) => ps.filter((p) => subsOf(p.id).some((o) => o.subtype === s)).length;
      return { church_id: c.id, church_name: c.name, zone_name: "Zona Suroeste", members: ps.length, femenil: n("femenil"), varonil: n("varonil"), juvenil: n("juvenil"), infantil: n("infantil"), baptized: ps.filter((p) => p.baptism_date).length, presented: ps.filter((p) => p.presentation_date).length }; })); },
  cg_ann_list: () => { if (!isAdmin()) return err("Not allowed");
    return ok(announcements.filter((a) => canWrite(a.organization_id) || canManage(a.organization_id) || canWrite(levelOf(a.organization_id)) || approvalTitle(a)).filter((a) => a.status !== "draft" || a.author_user === UID)
      .sort((x, y) => (y.status === "pending") - (x.status === "pending") || y.updated_at.localeCompare(x.updated_at))
      .map((a) => { const lv = org(levelOf(a.organization_id));
        return { ...a, org_name: org(a.organization_id).name, org_kind: org(a.organization_id).kind, author: nm(a.author_person), mine: a.author_user === UID,
          approvals: approvals.filter((x) => x.announcement_id === a.id).map((x) => ({ name: nm(x.person_id), as: x.as_title, at: x.approved_at })),
          needed: lv.kind === "church" ? "church" : lv.kind === "zone" ? "zone" : "both",
          i_can_approve: a.status === "pending" && !!approvalTitle(a) && !approvals.some((x) => x.announcement_id === a.id && x.user_id === UID) }; })); },
  cg_ann_save: (a) => { const p = a.p; log("ann_save", p); let v = p.id && announcements.find((x) => x.id === p.id);
    const oid = v ? v.organization_id : p.organization_id;
    if (!oid || !canWrite(oid)) return err("Not allowed");
    if ((p.title || "").trim().length < 3) return err("Write a title"); if ((p.body || "").trim().length < 3) return err("Write the announcement");
    if (!v) { v = { id: id("a"), organization_id: oid, author_person: ME, author_user: UID, published_at: null }; announcements.push(v); }
    Object.assign(v, { title: p.title.trim(), body: p.body.trim(), society_subtype: org(oid).kind === "society" ? null : p.society_subtype || null, expires_on: p.expires_on || null, status: "draft", reject_reason: null, updated_at: new Date().toISOString() });
    return ok(v.id); },
  cg_ann_submit: (a) => { const v = announcements.find((x) => x.id === a.p_id); if (!v || !canWrite(v.organization_id)) return err("Not allowed"); log("ann_submit", a);
    for (let i = approvals.length - 1; i >= 0; i--) if (approvals[i].announcement_id === v.id) approvals.splice(i, 1);
    v.status = "pending"; const t = approvalTitle(v); if (t) approvals.push({ announcement_id: v.id, user_id: UID, person_id: ME, as_title: t, approved_at: new Date().toISOString() });
    if (ready(v)) { v.status = "published"; v.published_at = new Date().toISOString(); } return ok(v.status); },
  cg_ann_approve: (a) => { const v = announcements.find((x) => x.id === a.p_id); const t = v && approvalTitle(v); if (!v || v.status !== "pending" || !t) return err("Not allowed"); log("ann_approve", a);
    approvals.push({ announcement_id: v.id, user_id: UID, person_id: ME, as_title: t, approved_at: new Date().toISOString() });
    if (ready(v)) { v.status = "published"; v.published_at = new Date().toISOString(); } v.updated_at = new Date().toISOString(); return ok(v.status); },
  cg_ann_reject: (a) => { const v = announcements.find((x) => x.id === a.p_id); if (!v || !approvalTitle(v)) return err("Not allowed"); if (!a.p_reason) return err("Enter the reason");
    v.status = "rejected"; v.reject_reason = a.p_reason; log("ann_reject", a); return ok(null); },
  cg_ann_withdraw: (a) => { const v = announcements.find((x) => x.id === a.p_id); if (!v) return err("Not found"); if (!a.p_reason) return err("Enter the reason");
    if (!(v.author_user === UID || approvalTitle(v))) return err("Not allowed"); v.status = "withdrawn"; v.reject_reason = a.p_reason; log("ann_withdraw", a); return ok(null); },
  cg_prayer_inbox: () => ok(prayers.filter(prayerReader).map((r) => ({ ...r, person_name: nm(r.person_id), church_name: org(r.church_id).name }))
    .sort((x, y) => (["open", "praying"].includes(y.status) - ["open", "praying"].includes(x.status)) || y.created_at.localeCompare(x.created_at))),
  cg_prayer_mark: (a) => { const r = prayers.find((x) => x.id === a.p_id); if (!r || !prayerReader(r)) return err("Not allowed"); log("prayer_mark", a);
    if (r.status !== "answered") r.status = a.p_status; if (a.p_note) r.leader_note = a.p_note; return ok(null); },
  cg_correction_inbox: () => ok(corrections.filter((c) => canManage(c.church_id)).map((c) => ({ ...c, person_name: nm(c.person_id), church_name: org(c.church_id).name }))),
  cg_correction_mark: (a) => { const c = corrections.find((x) => x.id === a.p_id); if (!c || !canManage(c.church_id)) return err("Not allowed");
    if (a.p_status === "declined" && !a.p_note) return err("Enter the reason"); log("correction_mark", a); Object.assign(c, { status: a.p_status, note: a.p_note, handled_at: new Date().toISOString() }); return ok(null); },
};

export function createClient() {
  const listeners = [];
  let signedIn = !qs.get("out");
  return {
    auth: {
      getSession: async () => ok({ session: signedIn ? { user: { id: UID }, access_token: "practice" } : null }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithOtp: async ({ email }) => { log("otp", email); return /@gmail\.com$|@iddioakland\.org$/.test(email) && email !== "nadie@gmail.com" ? ok({}) : err("Database error saving new user"); },
      verifyOtp: async ({ token }) => { log("verify", token); if (token !== "123456") return err("Token has expired or is invalid"); signedIn = true; setTimeout(() => listeners.forEach((l) => l("SIGNED_IN", { user: { id: UID } })), 0); return ok({ session: {} }); },
      signInWithOAuth: async () => { window.__signInCalled = true; return ok(null); },
      signOut: async () => { signedIn = false; listeners.forEach((l) => l("SIGNED_OUT", null)); return ok(null); },
    },
    rpc: async (fn, args) => (RPC[fn] ? RPC[fn](args || {}) : err("practice: unknown function " + fn)),
    from: () => { throw new Error("Congregación never reads tables directly"); },
  };
}
