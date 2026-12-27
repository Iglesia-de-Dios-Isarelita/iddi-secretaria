// Personas › Sociedades y departamentos
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { boardPanel, pendingBox, wirePending } from "./society-board.js";
import { askReason } from "./corr-common.js";

const ageText = (o) => o.age_min == null && o.age_max == null ? "" : o.age_max == null ? t("agesFrom", { a: o.age_min }) : o.age_min == null ? t("agesTo", { b: o.age_max }) : t("agesRange", { a: o.age_min, b: o.age_max });
const sexText = (o) => o.sex_rule ? t(o.sex_rule === "F" ? "onlyWomen" : "onlyMen") : "";

export async function render(view, app) {
  // A society officer sees only his society; church staff see every society and department of the church.
  const mine = app.roles().societyOnly ? app.societyOrgs() : null;
  const churchId = mine ? (app.byId.get(mine[0]) || {}).parent_id : app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const orgs = app.societiesOf(churchId).filter((o) => !mine || mine.includes(o.id));
  if (mine) return ownStructure(view, app, orgs);
  const [people, pos, waiting] = await Promise.all([api.people(churchId), api.positions(orgs.map((o) => o.id)), api.boardPending(churchId).catch(() => [])]);
  const mem = await api.memberships(people.map((p) => p.id));
  const byId = new Map(people.map((p) => [p.id, p]));
  const count = (id) => mem.filter((m) => m.organization_id === id).length;
  const holder = (id, title) => { const p = pos.find((x) => x.organization_id === id && x.title === title); return p && byId.get(p.person_id) ? app.fullName(byId.get(p.person_id)) : "—"; };

  setHTML(view, html`${pendingBox(waiting)}
    <div class="row between wrap"><p class="muted" style="margin:0">${t("societiesHelp")}</p>${app.canEdit(churchId) ? html`<span class="row"><button type="button" class="soft" id="add-soc">+ ${t("newSociety")}</button><button type="button" class="soft" id="add-dep">+ ${t("newDepartment")}</button></span>` : ""}</div>
    <section class="grid kpis">${orgs.map((o) => html`
      <button type="button" class="kpi glass" data-org="${o.id}" style="text-align:left;border:0;cursor:pointer;color:inherit">
        <span>${o.kind === "society" ? t("societyWord") : t("departmentWord")}</span><strong style="font-size:20px">${o.name}</strong>
        <small>${t("membersN", { n: count(o.id) })}${ageText(o) ? " · " + ageText(o) : ""}${sexText(o) ? " · " + sexText(o) : ""}</small>
        <span class="small" style="display:block;margin-top:8px">${t("pos_encargado")}: ${holder(o.id, "encargado") !== "—" ? holder(o.id, "encargado") : holder(o.id, "lider")}<br>${t("pos_secretario")}: ${holder(o.id, "secretario")}</span>
      </button>`)}</section>`);

  wirePending(view, askReason, () => render(view, app));
  $$("[data-org]", view).forEach((b) => b.addEventListener("click", () => openSociety(app, orgs.find((o) => o.id === b.dataset.org), people, mem, pos, byId)));
  const addSoc = $("#add-soc", view); if (addSoc) addSoc.addEventListener("click", () => societyForm(app, churchId, null));
  const addDep = $("#add-dep", view); if (addDep) addDep.addEventListener("click", () => {
    const m = modal(t("newDepartment"), html`<form id="df" novalidate>
      ${field(t("name"), html`<input name="name" required minlength="2" maxlength="120" placeholder="${t("departmentPh")}">`)}
      <p class="error-box" id="err" role="alert" hidden></p>
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
    const fm = $("#df", m.el);
    fm.addEventListener("submit", async (e) => {
      e.preventDefault(); if (!fm.reportValidity()) return;
      try { await api.orgSave({ parent_id: churchId, kind: "department", name: fm.name.value.trim() }); await app.reloadOrgs(); m.close(); toast(t("saved")); app.rerender(); }
      catch (x) { const err = $("#err", m.el); err.textContent = friendlyError(x, t); err.hidden = false; }
    });
  });
}

function societyForm(app, churchId, o) {
  const m = modal(o ? t("societySettings") : t("newSociety"), html`<form id="sf" class="stack" novalidate>
    ${field(t("name") + " *", html`<input name="name" required minlength="2" maxlength="120" value="${o ? o.name : ""}" placeholder="${t("societyNamePh")}">`)}
    <div class="grid2">${field(t("ageFrom"), html`<input type="number" name="age_min" min="0" max="120" inputmode="numeric" value="${o && o.age_min != null ? o.age_min : ""}">`)}
      ${field(t("ageTo"), html`<input type="number" name="age_max" min="0" max="120" inputmode="numeric" value="${o && o.age_max != null ? o.age_max : ""}">`, t("ageToHint"))}</div>
    ${field(t("whoBelongs"), html`<select name="sex_rule">${options([["", t("menAndWomen")], ["F", t("onlyWomen")], ["M", t("onlyMen")]], o ? o.sex_rule || "" : "")}</select>`)}
    <p class="muted small">${t("societyAgesHelp")}</p>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  const f = $("#sf", m.el);
  f.addEventListener("submit", async (e) => { e.preventDefault(); if (!f.reportValidity()) return;
    try { await api.societySave({ id: o ? o.id : null, church_id: churchId, name: f.name.value.trim(), age_min: f.age_min.value, age_max: f.age_max.value, sex_rule: f.sex_rule.value });
      await app.reloadOrgs(); m.close(); toast(t("saved")); app.rerender(); }
    catch (x) { const err = $("#err", m.el); err.textContent = friendlyError(x, t); err.hidden = false; } });
}

function openSociety(app, org, people, mem, pos, byId) {
  const churchId = org.parent_id;
  const edit = app.canEdit(churchId) || app.leadsSociety(org.id);
  const inIt = new Set(mem.filter((m) => m.organization_id === org.id).map((m) => m.person_id));
  const members = people.filter((p) => inIt.has(p.id));
  const others = people.filter((p) => !inIt.has(p.id) && p.status === "active");
  const m = modal(org.name, html`
    <div id="bd-host"></div>
    ${org.kind === "society" && app.canEdit(churchId) ? html`<p><button type="button" class="ghost" id="cfg">⚙ ${t("societySettings")}${ageText(org) ? " · " + ageText(org) : ""}</button></p>` : ""}
    <h3 class="sub-h">${t("membersWord")}</h3>
    ${edit ? html`<form id="add" class="filters" novalidate>
      ${field(t("addPerson"), html`<select name="person" required>${options(others.map((p) => [p.id, app.fullName(p)]), "", t("choosePerson"))}</select>`)}
      <button type="submit" class="primary">${t("add")}</button>
    </form>` : ""}
    <p class="error-box" id="err" role="alert" hidden></p>
    ${members.length ? html`<ul class="list">${members.map((p) => html`<li><span>${app.fullName(p)}</span>${edit ? html`<button type="button" class="ghost" data-out="${p.id}">${t("remove")}</button>` : ""}</li>`)}</ul>` : empty(t("noMembers"))}`, { wide: true });
  boardPanel($("#bd-host", m.el), app, org.id, () => { m.close(); app.rerender(); });
  const err = $("#err", m.el);
  const act = async (fn) => { try { await fn(); m.close(); toast(t("saved")); app.rerender(); } catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } };
  const cfg = $("#cfg", m.el); if (cfg) cfg.addEventListener("click", () => { m.close(); societyForm(app, churchId, org); });
  if (edit) $("#add", m.el).addEventListener("submit", (e) => { e.preventDefault(); const f = e.currentTarget; if (!f.reportValidity()) return; act(() => api.membershipSet(f.person.value, org.id, true)); });
  $$("[data-out]", m.el).forEach((b) => b.addEventListener("click", () => act(() => api.membershipSet(b.dataset.out, org.id, false))));
}

// A sociedad's officer: the structure of his own sociedad, and its members.
let own = null;
async function ownStructure(view, app, orgs) {
  if (!orgs.length) return setHTML(view, empty(t("noMembers")));
  const at = location.hash, org = orgs.find((o) => o.id === own) || orgs[0]; own = org.id;
  const [members, all] = await Promise.all([api.peopleIn(org.id), app.leadsSociety(org.id) ? api.dutyPeople(org.parent_id, org.id).catch(() => []) : []]);
  if (location.hash !== at) return;
  const inIt = new Set(members.map((p) => p.id)), others = all.filter((p) => p.own && !inIt.has(p.id)), edit = app.leadsSociety(org.id);
  setHTML(view, html`<section class="card glass stack" data-own="${org.id}"><div class="row between wrap"><h2>${org.name}</h2>${orgs.length > 1 ? html`<select id="own" aria-label="${t("placeWord")}">${options(orgs.map((o) => [o.id, o.name]), org.id)}</select>` : ""}</div><div id="bd-host"></div></section>
    <section class="card glass stack"><h2>${t("bdMembers")} · ${members.length}</h2>
      ${edit ? html`<form id="add" class="filters" novalidate>${field(t("addPerson"), html`<select name="person" required>${options(others.map((p) => [p.id, p.name]), "", t("choosePerson"))}</select>`)}<button type="submit" class="primary">${t("add")}</button></form>` : ""}
      ${members.length ? html`<ul class="list">${members.map((p) => html`<li><span>${app.fullName(p)}</span>${edit ? html`<button type="button" class="ghost" data-out="${p.id}">${t("remove")}</button>` : ""}</li>`)}</ul>` : empty(t("noMembers"))}</section>`);
  boardPanel($("#bd-host", view), app, org.id);
  const act = async (fn) => { try { await fn(); toast(t("saved")); app.rerender(); } catch (x) { toast(friendlyError(x, t), "error"); } };
  const sel = $("#own", view); if (sel) sel.addEventListener("change", () => { own = sel.value; app.rerender(); });
  if (edit) $("#add", view).addEventListener("submit", (e) => { e.preventDefault(); const f = e.currentTarget; if (f.reportValidity()) act(() => api.membershipSet(f.person.value, org.id, true)); });
  $$("[data-out]", view).forEach((b) => b.addEventListener("click", () => act(() => api.membershipSet(b.dataset.out, org.id, false))));
}
