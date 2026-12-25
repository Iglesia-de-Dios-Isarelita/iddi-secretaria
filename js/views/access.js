// Accesos y configuración: who can open each app (beyond their position), blocking access, and — for the
// Master Administrator — the church email domains and the administrators.
import { t, getLang } from "../i18n.js";
const locale = () => (getLang() === "es" ? "es-US" : "en-US");
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { empty, options, modal, toast, field } from "../ui.js";
import * as api from "../api.js";

const APPS = ["secretaria", "obreros", "congregacion"];
const fmt = (d) => new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(new Date(d));
const posLabel = (p) => (p.title === "otro" ? p.custom_title : t("pos_" + p.title)) + " · " + p.org;
const grantLabel = (g) => `${t("app_" + g.app)} · ${t("role_" + g.role)} · ${g.org}`;

const TITLES = { church: ["encargado", "suplente", "secretario", "tesorero"], zone: ["encargado", "secretario", "tesorero"], national: ["encargado", "secretario", "tesorero"],
  society: ["encargado", "secretario", "tesorero", "ayudante"], department: ["encargado", "secretario", "tesorero", "ayudante"] };

// Places this person can manage access for: where they are Encargado, Suplente or Secretario (and below), or Soporte IT.
function scopes(app) {
  const keep = (o) => !app.noOfficers(o.id); // El Salvador: no zone officers
  if (app.isMaster()) return app.orgs.filter((o) => ["international", "national", "zone", "church"].includes(o.kind) && keep(o)).map((o) => [o.id, o.name, o.kind]);
  const tops = [...(app.ctx.positions || []).filter((p) => ["encargado", "suplente", "secretario"].includes(p.title) && ["international", "national", "zone", "church"].includes(p.kind)).map((p) => p.organization_id), ...app.itOrgs()];
  const out = []; const add = (id) => { const o = app.byId.get(id); if (o && !out.some((x) => x[0] === id)) { if (keep(o)) out.push([o.id, o.name, o.kind]); app.childrenOf(id, ["national", "zone", "church"]).forEach((c) => add(c.id)); } };
  tops.forEach(add); return out;
}

export async function render(view, app, rest) {
  if (rest && rest[0] === "configuracion") return renderSettings(view, app);
  const list = scopes(app);
  if (!list.length) return setHTML(view, html`<section class="card glass"><p class="muted">${t("accNoScope")}</p></section>`);
  let scope = (list.find((s) => s[0] === app.churchId) || list[0])[0];
  setHTML(view, html`<section class="card glass stack">
    <p class="muted">${t("accIntro")}</p>
    <div class="filters">
      <label class="field"><span class="field-label">${t("hWhere")}</span><select id="a-scope">${options(list.map(([id, name, kind]) => [id, (kind === "church" ? "" : t("kind_" + kind) + " · ") + name]), scope)}</select></label>
      <label class="field grow"><span class="field-label">${t("search")}</span><input id="a-q" type="search" placeholder="${t("accSearchPh")}"></label>
      <span class="row"><button type="button" class="soft" id="a-name">${t("itName")}</button><button type="button" class="primary" id="a-grant">${t("accGrant")}</button></span>
    </div>
    ${app.roles().it ? html`<p class="note small">🛠 ${t("itIntro", { level: t("it_" + (app.ctx.it_kind || "church")) })}</p>` : ""}
    <div id="a-res"></div></section>
    <section class="card glass stack"><h2>${t("accHowTitle")}</h2><ul class="bul"><li>${t("accHow1")}</li><li>${t("accHow2")}</li><li>${t("accHow3")}</li><li>${t("accHow4")}</li><li>${t("accHowIt")}</li></ul></section>`);
  let rows = [], q = "";
  const canBlock = app.isMaster() || app.leadsAbove();
  const draw = () => {
    const qq = q.toLowerCase(); const shown = rows.filter((r) => !qq || [r.name, r.email, r.church].join(" ").toLowerCase().includes(qq));
    setHTML($("#a-res", view), shown.length ? html`<ul class="list acc-list">${shown.map((r) => html`<li class="acc-row${r.blocked ? " blocked" : ""}">
      <span class="who grow"><strong>${r.name}${r.blocked ? html` <span class="badge bad">${t("accBlocked")}</span>` : ""}</strong>
        <small>${r.email || t("accNoEmail")} · ${r.church} · ${r.signed_in ? (r.last_sign_in ? t("accLast", { d: fmt(r.last_sign_in) }) : t("accSignedIn")) : t("accNever")}</small>
        ${r.blocked ? html`<small class="hist-reason">${t("hReason")}: ${r.blocked_reason}</small>` : ""}
        <span class="chips">${r.positions.map((p) => html`<span class="chip">${posLabel(p)}</span>`)}${r.grants.map((g) => html`<span class="chip soft-chip">${grantLabel(g)}<button type="button" class="chip-x" data-end="${g.id}" aria-label="${t("accEnd")}: ${grantLabel(g)}">×</button></span>`)}</span></span>
      <span class="row"><button type="button" class="soft" data-give="${r.person_id}">${t("accGive")}</button>
        ${canBlock ? html`<button type="button" class="${r.blocked ? "soft" : "danger"}" data-block="${r.person_id}" data-on="${r.blocked ? "0" : "1"}">${r.blocked ? t("accUnblock") : t("accBlock")}</button>` : ""}</span></li>`)}</ul>` : empty(t("accEmpty")));
    $$("[data-end]", view).forEach((b) => b.addEventListener("click", () => endGrant(b.dataset.end)));
    $$("[data-give]", view).forEach((b) => b.addEventListener("click", () => grantDialog(rows.find((r) => r.person_id === b.dataset.give))));
    $$("[data-block]", view).forEach((b) => b.addEventListener("click", () => blockDialog(rows.find((r) => r.person_id === b.dataset.block), b.dataset.on === "1")));
  };
  const load = async () => {
    setHTML($("#a-res", view), html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
    try { rows = await api.accessList(scope); draw(); } catch (e) { setHTML($("#a-res", view), html`<p class="error-box">${friendlyError(e, t)}</p>`); }
  };
  const reason = (title, label, onOk) => {
    const m = modal(title, html`<form id="rf" class="stack" novalidate>${field(label, html`<textarea name="reason" rows="3" required minlength="3"></textarea>`)}
      <p class="error-box" id="rerr" role="alert" hidden></p><div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("confirm")}</button></div></form>`);
    const f = $("#rf", m.el);
    f.addEventListener("submit", async (e) => { e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
      try { await onOk(f.reason.value.trim()); m.close(); toast(t("saved")); load(); } catch (x) { btn.disabled = false; $("#rerr", m.el).textContent = friendlyError(x, t); $("#rerr", m.el).hidden = false; } });
  };
  const endGrant = (id) => reason(t("accEnd"), t("hReason"), (r) => api.accessEnd(id, r));
  const blockDialog = (row, on) => reason(on ? t("accBlockTitle", { name: row.name }) : t("accUnblockTitle", { name: row.name }), on ? t("accBlockWhy") : t("hReason"), (r) => api.accessBlock(row.person_id, on, r));
  async function grantDialog(row) {
    const where = list.filter(([id]) => id === scope || app.ancestor(id, app.byId.get(scope).kind)?.id === scope);
    const churchIds = where.filter((w) => w[2] === "church").map((w) => w[0]);
    let people = [];
    const itOnly = app.roles().itOnly;
    if (row) people = [{ id: row.person_id, first_name: row.name, last_name: "", email: row.email }];
    else if (itOnly) people = rows.map((r) => ({ id: r.person_id, first_name: r.name, last_name: "", email: r.email })); // IT never opens the member list
    else for (const c of churchIds.slice(0, 12)) people.push(...(await api.people(c)).filter((p) => p.status === "active"));
    const canGiveIt = !itOnly || app.ctx.it_kind === "national";
    const m = modal(t("accGrant"), html`<form id="gf" class="stack" novalidate>
      ${field(t("person"), html`<select name="person" required>${options(people.map((p) => [p.id, `${[p.first_name, p.last_name].filter(Boolean).join(" ")}${p.email ? " · " + p.email : ""}`]), row && row.person_id, t("choose"))}</select>`, t("accNeedsEmail"))}
      ${field(t("accApp"), html`<select name="app" required>${options(APPS.map((a) => [a, t("app_" + a)]), "secretaria")}</select>`)}
      <fieldset class="field" id="role-set"><legend class="field-label">${t("accRole")}</legend>
        <label class="check"><input type="radio" name="role" value="ayudante" checked><span><strong>${t("role_ayudante")}</strong><br><small class="muted">${t("role_ayudante_h")}</small></span></label>
        <label class="check"><input type="radio" name="role" value="lectura"><span><strong>${t("role_lectura")}</strong><br><small class="muted">${t("role_lectura_h")}</small></span></label>
        ${canGiveIt ? html`<label class="check"><input type="radio" name="role" value="it"><span><strong>${t("role_it")}</strong><br><small class="muted">${t("role_it_h")}</small></span></label>` : ""}</fieldset>
      ${field(t("hWhere"), html`<select name="org" required>${options(where.map(([id, name, kind]) => [id, (kind === "church" ? "" : t("kind_" + kind) + " · ") + name]), app.churchId && where.some((w) => w[0] === app.churchId) ? app.churchId : scope)}</select>`)}
      ${field(t("accNote"), html`<input name="note" maxlength="200" placeholder="${t("accNotePh")}">`)}
      <p class="error-box" id="gerr" role="alert" hidden></p>
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("accGrant")}</button></div></form>`);
    const f = $("#gf", m.el);
    const sync = () => { $("#role-set", m.el).hidden = f.app.value !== "secretaria"; };
    f.app.addEventListener("change", sync); sync();
    f.addEventListener("submit", async (e) => { e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
      try { await api.accessGrant(f.person.value, f.app.value, f.org.value, f.app.value === "secretaria" ? f.role.value : "usuario", f.note.value.trim()); m.close(); toast(t("saved")); load(); }
      catch (x) { btn.disabled = false; $("#gerr", m.el).textContent = friendlyError(x, t); $("#gerr", m.el).hidden = false; } });
  }
  $("#a-scope", view).addEventListener("change", (e) => { scope = e.target.value; load(); });
  $("#a-q", view).addEventListener("input", (e) => { q = e.target.value; draw(); });
  $("#a-grant", view).addEventListener("click", () => grantDialog(null));
  $("#a-name", view).addEventListener("click", () => nameDialog(app, list, scope, rows, load));
  await load();
}

export async function renderSettings(view, app) {
  if (!app.isMaster()) return setHTML(view, html`<section class="card glass"><p class="muted">${t("setOnlyMaster")}</p></section>`);
  let s;
  try { s = await api.settingsGet(); } catch (e) { return setHTML(view, html`<p class="error-box">${friendlyError(e, t)}</p>`); }
  setHTML(view, html`<section class="two">
    <div class="card glass stack"><h2>${t("setDomains")}</h2><p class="muted">${t("setDomainsHelp")}</p>
      <ul class="list">${s.domains.map((d) => html`<li><span class="who"><strong>@${d.domain}</strong><small>${d.active ? t("setActive") : t("setPaused")}</small></span><button type="button" class="soft" data-dom="${d.domain}" data-on="${d.active ? "0" : "1"}">${d.active ? t("setPause") : t("setResume")}</button></li>`)}</ul>
      <form id="dom-f" class="row" novalidate><input name="d" required placeholder="iddiejemplo.org" aria-label="${t("setDomainAdd")}" style="flex:1;min-width:180px"><button type="submit" class="primary">${t("add")}</button></form></div>
    <div class="card glass stack"><h2>${t("setAdmins")}</h2><p class="muted">${t("setAdminsHelp")}</p>
      <ul class="list">${s.admins.map((e) => html`<li><span class="who"><strong>${e}</strong></span>${e === (app.ctx.email || "").toLowerCase() ? html`<span class="muted small">${t("setYou")}</span>` : html`<button type="button" class="danger" data-adm="${e}">${t("remove")}</button>`}</li>`)}</ul>
      <form id="adm-f" class="row" novalidate><input name="e" type="email" required placeholder="nombre@iddioakland.org" aria-label="${t("setAdminAdd")}" style="flex:1;min-width:180px"><button type="submit" class="primary">${t("add")}</button></form></div></section>`);
  const run = async (fn) => { try { await fn(); toast(t("saved")); renderSettings(view, app); } catch (e) { toast(friendlyError(e, t), "error"); } };
  $$("[data-dom]", view).forEach((b) => b.addEventListener("click", () => run(() => api.settingsDomain(b.dataset.dom, b.dataset.on === "1"))));
  $$("[data-adm]", view).forEach((b) => b.addEventListener("click", () => {
    const m = modal(t("remove"), html`<p>${t("setRemoveAdmin", { e: b.dataset.adm })}</p><div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="button" class="danger" id="rm-ok">${t("remove")}</button></div>`);
    $("#rm-ok", m.el).addEventListener("click", () => { m.close(); run(() => api.settingsAdmin(b.dataset.adm, false)); });
  }));
  $("#dom-f", view).addEventListener("submit", (e) => { e.preventDefault(); run(() => api.settingsDomain(e.target.d.value, true)); });
  $("#adm-f", view).addEventListener("submit", (e) => { e.preventDefault(); if (e.target.reportValidity()) run(() => api.settingsAdmin(e.target.e.value, true)); });
}

// Naming a person in charge (Encargado, Secretario, Tesorero…) of a place in this person's reach. Soporte IT can also
// add the person with only their name and church email: it never opens the member list.
function nameDialog(app, list, scope, rows, onDone) {
  const top = app.byId.get(scope);
  const under = (id) => { let o = app.byId.get(id); while (o) { if (o.id === scope) return true; o = app.byId.get(o.parent_id); } return false; };
  const places = app.orgs.filter((o) => under(o.id) && TITLES[o.kind] && !app.noOfficers(o.id)
    && (app.isMaster() || app.itMay(o.id) || (o.managed && o.kind !== top.kind) || (app.leadsAbove() && o.managed)))
    .sort((a, b) => ["national", "zone", "church", "society", "department"].indexOf(a.kind) - ["national", "zone", "church", "society", "department"].indexOf(b.kind) || a.name.localeCompare(b.name));
  if (!places.length) return toast(t("itNothingHere"), "error");
  const label = (o) => (o.kind === "church" ? app.churchLabel(o.id) : ["society", "department"].includes(o.kind) ? `${o.name} · ${app.orgName(o.parent_id)}` : `${t("kind_" + o.kind)} · ${o.name}`);
  const churchesIn = (o) => (o.kind === "church" ? [o] : ["society", "department"].includes(o.kind) ? [app.byId.get(o.parent_id)] : app.orgs.filter((c) => c.kind === "church" && (() => { let x = app.byId.get(c.parent_id); while (x) { if (x.id === o.id) return true; x = app.byId.get(x.parent_id); } return false; })()));
  const m = modal(t("itName"), html`<form id="nf" class="stack" novalidate>
    ${field(t("hWhere") + " *", html`<select name="org" required>${options(places.map((o) => [o.id, label(o)]), "", t("choose"))}</select>`)}
    ${field(t("position") + " *", html`<select name="title" required></select>`)}
    <fieldset class="field"><legend class="field-label">${t("person")} *</legend>
      <label class="check"><input type="radio" name="who" value="list" checked><span>${t("itFromList")}</span></label>
      <select name="person" aria-label="${t("person")}">${options(rows.map((r) => [r.person_id, `${r.name}${r.email ? " · " + r.email : ""}`]), "", t("choose"))}</select>
      <label class="check"><input type="radio" name="who" value="new"><span>${t("itNewPerson")}</span></label>
      <div class="grid2" id="newp" hidden>
        <input name="first" maxlength="80" placeholder="${t("firstName")}" aria-label="${t("firstName")}"><input name="last" maxlength="80" placeholder="${t("lastName")}" aria-label="${t("lastName")}">
        <input name="email" type="email" maxlength="120" placeholder="nombre@iddisv.org" aria-label="${t("churchEmail")}"><select name="home" aria-label="${t("personChurch")}"></select>
      </div><small class="muted">${t("itNewPersonHelp")}</small></fieldset>
    <p class="error-box" id="nerr" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("itName")}</button></div></form>`);
  const f = $("#nf", m.el);
  const syncPlace = () => {
    const o = app.byId.get(f.org.value), homes = o ? churchesIn(o).filter(Boolean) : [];
    f.title.innerHTML = String(options(o ? TITLES[o.kind].map((x) => [x, t("pos_" + x)]) : [], "", t("choose")));
    f.home.innerHTML = String(options(homes.map((c) => [c.id, c.name]), homes.length === 1 ? homes[0].id : "", t("personChurch")));
  };
  const syncWho = () => { const isNew = f.who.value === "new"; $("#newp", m.el).hidden = !isNew; f.person.disabled = isNew; };
  f.org.addEventListener("change", syncPlace); $$("[name=who]", f).forEach((r) => r.addEventListener("change", syncWho)); syncPlace(); syncWho();
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); const err = $("#nerr", m.el); err.hidden = true;
    const show = (x) => { err.textContent = typeof x === "string" ? x : friendlyError(x, t); err.hidden = false; };
    if (!f.org.value || !f.title.value) return show(t("itChoosePlaceTitle"));
    const isNew = f.who.value === "new";
    if (!isNew && !f.person.value) return show(t("itChoosePerson"));
    if (isNew && (!f.first.value.trim() || !f.last.value.trim() || !f.email.value.trim() || !f.home.value)) return show(t("itNewPersonMissing"));
    const btn = $("[type=submit]", f); btn.disabled = true;
    try {
      const pid = isNew ? await api.itPersonAdd({ church_id: f.home.value, first_name: f.first.value.trim(), last_name: f.last.value.trim(), email: f.email.value.trim() }) : f.person.value;
      await api.positionAssign({ person_id: pid, organization_id: f.org.value, title: f.title.value, contact_email: isNew ? f.email.value.trim() : null });
      m.close(); toast(t("saved")); onDone();
    } catch (x) { btn.disabled = false; show(x); }
  });
}
