// Directorio: who is in charge of each church, and their counterparts by society in the zone, the country or everywhere.
import { t } from "../i18n.js";
import { html, raw, setHTML, $, esc } from "../../../js/util.js";
import { field, options, empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { posLabel, socLabel } from "./common.js";

let state = { church: "", subtype: "", where: "zone" };

export async function render(view, app) {
  const churches = await api.churches();
  const p = app.ctx.person || {};
  if (!state._init) { state.church = p.church_id || ""; state._init = true; }
  setHTML(view, html`<section class="card glass">
    <p class="muted" style="margin-top:0">${t("dirHelp")}</p>
    <form class="filters" id="f">
      ${field(t("church"), html`<select name="church">${raw(`<option value="">${esc(t("allChurches"))}</option>` + churches.map((c) =>
        `<option value="${c.id}"${c.id === state.church ? " selected" : ""}>${esc(c.name)} · ${esc(c.zone_name || "")}</option>`).join(""))}</select>`)}
      ${field(t("society"), html`<select name="subtype">${options(["femenil", "varonil", "juvenil", "infantil"].map((s) => [s, socLabel(s)]), state.subtype, t("allSocieties"))}</select>`)}
      ${field(t("where"), html`<select name="where"${state.church ? " disabled" : ""}>${options([["zone", p.zone || t("myZone")], ["national", p.country || t("myCountry")], ["all", t("allCountries")]], state.where)}</select>`)}
    </form>
    <div class="table-wrap" id="res" style="margin-top:12px"></div></section>`);
  const fm = $("#f", view);
  const load = async () => {
    const scope = state.church || (state.where === "zone" ? p.zone_id : state.where === "national" ? p.country_id : null) || null;
    paint(await api.directory(scope, state.subtype));
  };
  const paint = (rows) => setHTML($("#res", view), rows.length ? html`<table><thead><tr><th>${t("name")}</th><th>${t("position")}</th><th>${t("where")}</th><th>${t("email")}</th></tr></thead>
    <tbody>${rows.map((r) => html`<tr><td><strong>${r.person_name}</strong></td><td>${posLabel(r)}</td>
      <td>${[r.org_kind === "church" ? "" : r.org_name, r.church_name ? t("churchOf", { name: r.church_name }) : "", r.zone_name, r.church_name ? "" : r.country_name].filter(Boolean).join(" · ")}</td>
      <td>${r.contact_email ? html`<a href="mailto:${r.contact_email}">${r.contact_email}</a>` : "—"}</td></tr>`)}</tbody></table>` : empty(t("noMatches")));
  fm.addEventListener("change", () => { state = { ...state, church: fm.church.value, subtype: fm.subtype.value, where: fm.where.value }; fm.where.disabled = !!state.church; load(); });
  await load();
}
