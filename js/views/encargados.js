// Obreros › Encargados y suplentes: one view of every church the person oversees.
import { t } from "../i18n.js";
import { html, setHTML, $$ } from "../util.js";
import { empty } from "../ui.js";
import * as api from "../api.js";

export async function render(view, app) {
  const churches = app.churches();
  if (!churches.length) return setHTML(view, empty(t("noChurches")));
  const scopes = [...new Set(churches.map((c) => c.parent_id))];
  const held = (await Promise.all(scopes.map((z) => api.directory(null, z)))).flat();
  const who = (c, title) => held.find((h) => h.organization_id === c && h.title === title);
  const canTop = app.leadsAbove();
  setHTML(view, html`<section class="card glass">
    <p class="muted" style="margin-top:0">${canTop ? t("encargadosHelpZone") : t("encargadosHelp")}</p>
    <div class="table-wrap"><table><thead><tr><th>${t("churchWord")}</th><th>${t("zoneWord")}</th><th>${t("pos_encargado")}</th><th>${t("pos_suplente")}</th><th><span class="visually-hidden">${t("actions")}</span></th></tr></thead>
    <tbody>${churches.map((c) => { const e = who(c.id, "encargado"), s = who(c.id, "suplente"); return html`<tr>
      <td><strong>${c.name}</strong></td><td>${(app.ancestor(c.id, "zone") || {}).name || ""}</td>
      <td>${e ? e.person_name : html`<span class="badge warn">${t("vacant")}</span>`}</td>
      <td>${s ? s.person_name : html`<span class="badge warn">${t("vacant")}</span>`}</td>
      <td>${canTop ? html`<button type="button" class="soft" data-church="${c.id}">${t("manage")}</button>` : ""}</td></tr>`; })}</tbody></table></div></section>`);
  $$("[data-church]", view).forEach((b) => b.addEventListener("click", () => { app.churchId = b.dataset.church; app.setChurch(b.dataset.church); location.hash = "#/personas/directiva"; }));
}
