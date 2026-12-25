// Personas › Iglesias y estructura (zone level and above): add churches and keep each church's public details.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, toast, empty } from "../ui.js";
import * as api from "../api.js";

export async function render(view, app) {
  // zones this person manages, or that Soporte IT (nacional or de zona) sets up
  const zones = app.orgs.filter((o) => o.kind === "zone" && (o.managed || (app.itCovers(o.id) && ["national", "zone"].includes(app.ctx.it_kind))));
  if (!zones.length) return setHTML(view, empty(t("noZones")));
  setHTML(view, html`${zones.map((z) => html`<section class="card glass">
    <div class="row between"><h2>${z.name} <span class="muted small">· ${app.orgName(z.parent_id)}</span></h2><button type="button" class="soft" data-add="${z.id}">+ ${t("newChurch")}</button></div>
    <ul class="list">${app.childrenOf(z.id, ["church"]).map((c) => html`<li><span class="who"><strong>${t("churchOf", { name: c.name })}</strong>
      <small>${[c.address, c.city, c.state].filter(Boolean).join(", ") || t("noAddress")}${c.is_public ? " · " + t("onPortal") : ""}</small></span>
      ${c.managed || app.itMay(c.id) ? html`<button type="button" class="ghost" data-edit="${c.id}">${t("edit")}</button>` : ""}</li>`)}</ul></section>`)}`);
  $$("[data-add]", view).forEach((b) => b.addEventListener("click", () => churchForm(app, { parent_id: b.dataset.add })));
  $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => churchForm(app, app.byId.get(b.dataset.edit))));
}

function churchForm(app, c) {
  const isNew = !c.id;
  const m = modal(isNew ? t("newChurch") : t("churchOf", { name: c.name }), html`<form id="cf" novalidate>
    <div class="form-grid">
      ${field(t("locality"), html`<input name="name" required minlength="2" maxlength="120" value="${c.name || ""}" placeholder="Oakland">`)}
      ${field(t("city"), html`<input name="city" value="${c.city || ""}">`)}
      ${field(t("state"), html`<input name="state" value="${c.state || ""}">`)}
      ${field(t("address"), html`<input name="address" value="${c.address || ""}">`)}
      ${field(t("phone"), html`<input type="tel" name="phone" value="${c.phone || ""}">`)}
      ${field(t("churchEmail"), html`<input type="email" name="contact_email" value="${c.contact_email || ""}">`)}
    </div>
    ${field(t("serviceTimes"), html`<textarea name="service_times" rows="2" placeholder="${t("serviceTimesPh")}">${c.service_times || ""}</textarea>`)}
    <label class="check"><input type="checkbox" name="pub"${c.is_public ? " checked" : ""}> <span>${t("showChurchOnPortal")}</span></label>
    ${isNew ? html`<p class="note">${t("newChurchNote")}</p>` : ""}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  const fm = $("#cf", m.el);
  fm.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!fm.reportValidity()) return;
    const p = { id: c.id || null, parent_id: c.parent_id, kind: "church", is_public: fm.pub.checked,
      ...Object.fromEntries(["name", "city", "state", "address", "phone", "contact_email", "service_times"].map((k) => [k, fm[k].value.trim()])) };
    try { await api.orgSave(p); await app.reloadOrgs(); m.close(); toast(t("saved")); app.rerender(); }
    catch (x) { const err = $("#err", m.el); err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
