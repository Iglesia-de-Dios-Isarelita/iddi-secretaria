// Personas › Directorio de responsables: who is in charge of the same department elsewhere.
import { t } from "../i18n.js";
import { html, setHTML, $ } from "../util.js";
import { field, options, empty } from "../ui.js";
import * as api from "../api.js";
import { exportButtons, wireExport } from "../lists.js";

let state = { subtype: "", scope: "zone" };

export async function render(view, app) {
  const base = app.churchId || (app.societyOrgs()[0] && app.byId.get(app.societyOrgs()[0]) && app.byId.get(app.societyOrgs()[0]).parent_id);
  const zone = base ? app.ancestor(base, "zone") : null, nation = base ? app.ancestor(base, "national") : null;
  const own = app.roles().societyOnly ? app.societyOrgs().map((id) => app.orgName(id)).join(", ") : null;   // the database sends a sociedad only its own kind
  if (own) { state.subtype = ""; if (state.scope === "all") state.scope = "zone"; }
  const scopes = [["zone", zone ? zone.name : t("myZone")], ["national", nation ? nation.name : t("myCountry")], ...(own ? [] : [["all", t("allCountries")]])];
  setHTML(view, html`<section class="card glass">
    <div class="row between"><p class="muted" style="margin:0">${own ? t("dirOnly", { org: own }) : t("directoryHelp")}</p>${exportButtons()}</div>
    <form class="filters" id="f">
      ${own ? html`<input type="hidden" name="subtype" value="">` : field(t("department"), html`<select name="subtype">${options([["femenil", "Femenil"], ["varonil", "Varonil"], ["juvenil", "Juvenil"], ["infantil", "Infantil"]], state.subtype, t("allPositions"))}</select>`)}
      ${field(t("where"), html`<select name="scope">${options(scopes, state.scope)}</select>`)}
    </form>
    <div class="table-wrap" id="res" style="margin-top:12px"></div></section>`);
  const fm = $("#f", view);
  let rows = [];
  const label = (r) => [r.org_kind === "church" ? "" : r.org_name, r.church_name ? t("churchOf", { name: r.church_name }) : "", r.zone_name, r.country_name].filter(Boolean).join(" · ");
  const load = async () => {
    const scopeId = state.scope === "zone" ? zone && zone.id : state.scope === "national" ? nation && nation.id : null;
    rows = await api.directory(state.subtype, scopeId);
    setHTML($("#res", view), rows.length ? html`<table><thead><tr><th>${t("name")}</th><th>${t("position")}</th><th>${t("where")}</th><th>${t("email")}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td><strong>${r.person_name}</strong></td><td>${r.title === "otro" ? r.custom_title : t("pos_" + r.title)}</td>
        <td>${[r.org_kind === "church" ? "" : r.org_name, r.church_name ? t("churchOf", { name: r.church_name }) : "", r.zone_name, r.country_name].filter(Boolean).join(" · ")}</td>
        <td>${r.contact_email ? html`<a href="mailto:${r.contact_email}">${r.contact_email}</a>` : "—"}</td></tr>`)}</tbody></table>` : empty(t("noMatches")));
  };
  wireExport(view, () => ({ title: t("sDirectory"), subtitle: [own || fm.subtype.selectedOptions[0].text, fm.scope.selectedOptions[0].text].join(" · "),
    columns: [t("name"), t("position"), t("where"), t("email")], rows: rows.map((r) => [r.person_name, r.title === "otro" ? r.custom_title : t("pos_" + r.title), label(r), r.contact_email || ""]) }));
  fm.addEventListener("change", () => { state = { subtype: fm.subtype.value, scope: fm.scope.value }; load(); });
  await load();
}
