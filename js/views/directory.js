// Personas › Directorio de responsables: who is in charge of the same department elsewhere.
import { t } from "../i18n.js";
import { html, setHTML, $ } from "../util.js";
import { field, options, empty } from "../ui.js";
import * as api from "../api.js";

let state = { subtype: "", scope: "zone" };

export async function render(view, app) {
  const base = app.churchId || (app.societyOrgs()[0] && app.byId.get(app.societyOrgs()[0]) && app.byId.get(app.societyOrgs()[0]).parent_id);
  const zone = base ? app.ancestor(base, "zone") : null, nation = base ? app.ancestor(base, "national") : null;
  const scopes = [["zone", zone ? zone.name : t("myZone")], ["national", nation ? nation.name : t("myCountry")], ["all", t("allCountries")]];
  setHTML(view, html`<section class="card glass">
    <p class="muted" style="margin-top:0">${t("directoryHelp")}</p>
    <form class="filters" id="f">
      ${field(t("department"), html`<select name="subtype">${options([["femenil", "Femenil"], ["varonil", "Varonil"], ["juvenil", "Juvenil"], ["infantil", "Infantil"]], state.subtype, t("allPositions"))}</select>`)}
      ${field(t("where"), html`<select name="scope">${options(scopes, state.scope)}</select>`)}
    </form>
    <div class="table-wrap" id="res" style="margin-top:12px"></div></section>`);
  const fm = $("#f", view);
  const load = async () => {
    const scopeId = state.scope === "zone" ? zone && zone.id : state.scope === "national" ? nation && nation.id : null;
    const rows = await api.directory(state.subtype, scopeId);
    setHTML($("#res", view), rows.length ? html`<table><thead><tr><th>${t("name")}</th><th>${t("position")}</th><th>${t("where")}</th><th>${t("email")}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td><strong>${r.person_name}</strong></td><td>${r.title === "otro" ? r.custom_title : t("pos_" + r.title)}</td>
        <td>${[r.org_kind === "church" ? "" : r.org_name, r.church_name ? t("churchOf", { name: r.church_name }) : "", r.zone_name, r.country_name].filter(Boolean).join(" · ")}</td>
        <td>${r.contact_email ? html`<a href="mailto:${r.contact_email}">${r.contact_email}</a>` : "—"}</td></tr>`)}</tbody></table>` : empty(t("noMatches")));
  };
  fm.addEventListener("change", () => { state = { subtype: fm.subtype.value, scope: fm.scope.value }; load(); });
  await load();
}
