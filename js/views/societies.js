// Personas › Sociedades y departamentos
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";

export async function render(view, app) {
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const orgs = app.societiesOf(churchId);
  const [people, pos] = await Promise.all([api.people(churchId), api.positions(orgs.map((o) => o.id))]);
  const mem = await api.memberships(people.map((p) => p.id));
  const byId = new Map(people.map((p) => [p.id, p]));
  const count = (id) => mem.filter((m) => m.organization_id === id).length;
  const holder = (id, title) => { const p = pos.find((x) => x.organization_id === id && x.title === title); return p && byId.get(p.person_id) ? app.fullName(byId.get(p.person_id)) : "—"; };

  setHTML(view, html`
    <div class="row between"><p class="muted" style="margin:0">${t("societiesHelp")}</p>${app.canEdit(churchId) ? html`<button type="button" class="soft" id="add-dep">+ ${t("newDepartment")}</button>` : ""}</div>
    <section class="grid kpis">${orgs.map((o) => html`
      <button type="button" class="kpi glass" data-org="${o.id}" style="text-align:left;border:0;cursor:pointer;color:inherit">
        <span>${o.kind === "society" ? t("societyWord") : t("departmentWord")}</span><strong style="font-size:20px">${o.name}</strong>
        <small>${t("membersN", { n: count(o.id) })}</small>
        <span class="small" style="display:block;margin-top:8px">${t("pos_lider")}: ${holder(o.id, "lider")}<br>${t("pos_secretario")}: ${holder(o.id, "secretario")}</span>
      </button>`)}</section>`);

  $$("[data-org]", view).forEach((b) => b.addEventListener("click", () => openSociety(app, orgs.find((o) => o.id === b.dataset.org), people, mem)));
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

function openSociety(app, org, people, mem) {
  const edit = app.canEdit(app.churchId);
  const inIt = new Set(mem.filter((m) => m.organization_id === org.id).map((m) => m.person_id));
  const members = people.filter((p) => inIt.has(p.id));
  const others = people.filter((p) => !inIt.has(p.id) && p.status === "active");
  const m = modal(org.name, html`
    ${edit ? html`<form id="add" class="filters" novalidate>
      ${field(t("addPerson"), html`<select name="person" required>${options(others.map((p) => [p.id, app.fullName(p)]), "", t("choosePerson"))}</select>`)}
      <button type="submit" class="primary">${t("add")}</button>
    </form>` : ""}
    <p class="error-box" id="err" role="alert" hidden></p>
    ${members.length ? html`<ul class="list">${members.map((p) => html`<li><span>${app.fullName(p)}</span>${edit ? html`<button type="button" class="ghost" data-out="${p.id}">${t("remove")}</button>` : ""}</li>`)}</ul>` : empty(t("noMembers"))}`);
  const err = $("#err", m.el);
  const act = async (fn) => { try { await fn(); m.close(); toast(t("saved")); app.rerender(); } catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } };
  if (edit) $("#add", m.el).addEventListener("submit", (e) => { e.preventDefault(); const f = e.currentTarget; if (!f.reportValidity()) return; act(() => api.membershipSet(f.person.value, org.id, true)); });
  $$("[data-out]", m.el).forEach((b) => b.addEventListener("click", () => act(() => api.membershipSet(b.dataset.out, org.id, false))));
}
