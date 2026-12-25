// Obreros › Encargados y suplentes: one view of every church the person oversees.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { endPos } from "./board.js";
import { empty, modal, field, options, toast } from "../ui.js";
import * as api from "../api.js";

export async function render(view, app) {
  const churches = app.churches();
  if (!churches.length) return setHTML(view, empty(t("noChurches")));
  const scopes = [...new Set(churches.map((c) => c.parent_id))];
  const held = (await Promise.all(scopes.map((z) => api.directory(null, z)))).flat();
  const who = (c, title) => held.find((h) => h.organization_id === c && h.title === title);
  const canTop = app.leadsAbove();
  // the people in charge of the zones and countries under this person (whoever leads the place above names them)
  const above = app.orgs.filter((o) => ["national", "zone"].includes(o.kind) && o.managed && !app.noOfficers(o.id) && (app.isMaster() || !app.admin().has(o.id)))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "national" ? -1 : 1));
  const officers = above.length ? await api.directory(null, null).catch(() => []) : [];
  const off = (org, title) => officers.find((h) => h.organization_id === org && h.title === title);
  const slot = (o, title) => { const h = off(o.id, title); return html`<li><span class="who grow"><strong>${t("pos_" + title)} · ${o.name}</strong><small>${h ? h.person_name : t("vacant")}</small></span>
    <span class="row"><button type="button" class="soft" data-off="${o.id}|${title}">${h ? t("change") : t("assign")}</button>${h ? html`<button type="button" class="ghost" data-end="${h.position_id}">${t("endPosition")}</button>` : ""}</span></li>`; };
  setHTML(view, html`${above.length ? html`<section class="card glass stack"><h2>${t("offTitle")}</h2><p class="muted small">${t("offHelp")}</p>
    <ul class="list">${above.map((o) => html`${slot(o, "encargado")}${slot(o, "secretario")}`)}</ul></section>` : ""}<section class="card glass">
    <p class="muted" style="margin-top:0">${canTop ? t("encargadosHelpZone") : t("encargadosHelp")}</p>
    <div class="table-wrap"><table><thead><tr><th>${t("churchWord")}</th><th>${t("zoneWord")}</th><th>${t("pos_encargado")}</th><th>${t("pos_suplente")}</th><th><span class="visually-hidden">${t("actions")}</span></th></tr></thead>
    <tbody>${churches.map((c) => { const e = who(c.id, "encargado"), s = who(c.id, "suplente"); return html`<tr>
      <td><strong>${c.name}</strong></td><td>${(app.ancestor(c.id, "zone") || {}).name || ""}</td>
      <td>${e ? e.person_name : html`<span class="badge warn">${t("vacant")}</span>`}</td>
      <td>${s ? s.person_name : html`<span class="badge warn">${t("vacant")}</span>`}</td>
      <td>${canTop ? html`<button type="button" class="soft" data-church="${c.id}">${t("manage")}</button>` : ""}</td></tr>`; })}</tbody></table></div></section>`);
  $$("[data-off]", view).forEach((b) => b.addEventListener("click", () => { const [org, title] = b.dataset.off.split("|"); nameOfficer(app, org, title, () => render(view, app)); }));
  $$("[data-end]", view).forEach((b) => b.addEventListener("click", () => endPos(app, b.dataset.end)));
  $$("[data-church]", view).forEach((b) => b.addEventListener("click", () => { app.churchId = b.dataset.church; app.setChurch(b.dataset.church); location.hash = "#/personas/directiva"; }));
}

// Names the Encargado or Secretario of a zone or a country: choose his church, then the person.
async function nameOfficer(app, org, title, done) {
  const churches = app.churches(), first = churches.some((c) => c.id === app.churchId) ? app.churchId : churches[0].id;
  const m = modal(t("assignTitle", { pos: t("pos_" + title), org: app.orgName(org) }), html`<form id="of-f" class="stack" novalidate>
    ${field(t("offChurch"), html`<select name="church">${options(churches.map((c) => [c.id, c.name]), first)}</select>`)}
    ${field(t("person"), html`<select name="person" required></select>`, t("personHint"))}
    ${field(t("positionEmail"), html`<input type="email" name="email" autocomplete="off">`, t("positionEmailHint"))}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("assign")}</button></div></form>`);
  const f = $("#of-f", m.el), err = $("#err", m.el);
  const load = async () => { const list = (await api.people(f.church.value)).filter((p) => p.status === "active"); setHTML(f.person, options(list.map((p) => [p.id, app.fullName(p)]), "", t("choosePerson"))); };
  f.church.addEventListener("change", load); await load();
  f.addEventListener("submit", async (e) => { e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    try { await api.positionAssign({ person_id: f.person.value, organization_id: org, title, contact_email: f.email.value.trim(), is_public: false }); m.close(); toast(t("saved")); done(); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
}
