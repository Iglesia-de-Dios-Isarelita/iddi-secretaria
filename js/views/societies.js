// Personas › Sociedades y departamentos
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { assign } from "./board.js";

const OFFICERS = ["encargado", "secretario", "tesorero", "ayudante"];
const ageText = (o) => o.age_min == null && o.age_max == null ? "" : o.age_max == null ? t("agesFrom", { a: o.age_min }) : o.age_min == null ? t("agesTo", { b: o.age_max }) : t("agesRange", { a: o.age_min, b: o.age_max });
const sexText = (o) => o.sex_rule ? t(o.sex_rule === "F" ? "onlyWomen" : "onlyMen") : "";

export async function render(view, app) {
  // A society officer sees only his society; church staff see every society and department of the church.
  const mine = app.roles().societyOnly ? app.societyOrgs() : null;
  const churchId = mine ? (app.byId.get(mine[0]) || {}).parent_id : app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const orgs = app.societiesOf(churchId).filter((o) => !mine || mine.includes(o.id));
  const [people, pos] = await Promise.all([api.people(churchId), api.positions(orgs.map((o) => o.id))]);
  const mem = await api.memberships(people.map((p) => p.id));
  const byId = new Map(people.map((p) => [p.id, p]));
  const count = (id) => mem.filter((m) => m.organization_id === id).length;
  const holder = (id, title) => { const p = pos.find((x) => x.organization_id === id && x.title === title); return p && byId.get(p.person_id) ? app.fullName(byId.get(p.person_id)) : "—"; };

  setHTML(view, html`
    <div class="row between wrap"><p class="muted" style="margin:0">${mine ? t("mySocietyHelp") : t("societiesHelp")}</p>${app.canEdit(churchId) ? html`<span class="row"><button type="button" class="soft" id="add-soc">+ ${t("newSociety")}</button><button type="button" class="soft" id="add-dep">+ ${t("newDepartment")}</button></span>` : ""}</div>
    <section class="grid kpis">${orgs.map((o) => html`
      <button type="button" class="kpi glass" data-org="${o.id}" style="text-align:left;border:0;cursor:pointer;color:inherit">
        <span>${o.kind === "society" ? t("societyWord") : t("departmentWord")}</span><strong style="font-size:20px">${o.name}</strong>
        <small>${t("membersN", { n: count(o.id) })}${ageText(o) ? " · " + ageText(o) : ""}${sexText(o) ? " · " + sexText(o) : ""}</small>
        <span class="small" style="display:block;margin-top:8px">${t("pos_encargado")}: ${holder(o.id, "encargado") !== "—" ? holder(o.id, "encargado") : holder(o.id, "lider")}<br>${t("pos_secretario")}: ${holder(o.id, "secretario")}</span>
      </button>`)}</section>`);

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
  const canName = (title) => app.isMaster() || app.leadsAbove() || app.leadsChurch(churchId) || (title !== "encargado" && app.leadsSociety(org.id));
  const officer = (title) => { const p = pos.find((x) => x.organization_id === org.id && (x.title === title || (title === "encargado" && x.title === "lider"))); return p && byId.get(p.person_id) ? app.fullName(byId.get(p.person_id)) : null; };
  const inIt = new Set(mem.filter((m) => m.organization_id === org.id).map((m) => m.person_id));
  const members = people.filter((p) => inIt.has(p.id));
  const others = people.filter((p) => !inIt.has(p.id) && p.status === "active");
  const m = modal(org.name, html`
    ${org.kind === "society" ? html`<h3 class="sub-h">${t("societyOfficers")}</h3><ul class="list">${OFFICERS.map((title) => html`<li><span class="who"><strong>${t("pos_" + title)}</strong><small>${officer(title) || t("vacant")}</small></span>
      ${canName(title) ? html`<button type="button" class="soft" data-name="${title}">${officer(title) ? t("change") : t("assign")}</button>` : ""}</li>`)}</ul>
      ${app.canEdit(churchId) ? html`<p><button type="button" class="ghost" id="cfg">⚙ ${t("societySettings")}${ageText(org) ? " · " + ageText(org) : ""}</button></p>` : ""}
      <h3 class="sub-h">${t("membersWord")}</h3>` : ""}
    ${edit ? html`<form id="add" class="filters" novalidate>
      ${field(t("addPerson"), html`<select name="person" required>${options(others.map((p) => [p.id, app.fullName(p)]), "", t("choosePerson"))}</select>`)}
      <button type="submit" class="primary">${t("add")}</button>
    </form>` : ""}
    <p class="error-box" id="err" role="alert" hidden></p>
    ${members.length ? html`<ul class="list">${members.map((p) => html`<li><span>${app.fullName(p)}</span>${edit ? html`<button type="button" class="ghost" data-out="${p.id}">${t("remove")}</button>` : ""}</li>`)}</ul>` : empty(t("noMembers"))}`);
  const err = $("#err", m.el);
  const act = async (fn) => { try { await fn(); m.close(); toast(t("saved")); app.rerender(); } catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } };
  $$("[data-name]", m.el).forEach((b) => b.addEventListener("click", () => { m.close(); assign(app, org.id, b.dataset.name, people); }));
  const cfg = $("#cfg", m.el); if (cfg) cfg.addEventListener("click", () => { m.close(); societyForm(app, churchId, org); });
  if (edit) $("#add", m.el).addEventListener("submit", (e) => { e.preventDefault(); const f = e.currentTarget; if (!f.reportValidity()) return; act(() => api.membershipSet(f.person.value, org.id, true)); });
  $$("[data-out]", m.el).forEach((b) => b.addEventListener("click", () => act(() => api.membershipSet(b.dataset.out, org.id, false))));
}
