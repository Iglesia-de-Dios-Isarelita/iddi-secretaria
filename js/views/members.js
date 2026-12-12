// Personas › Miembros y familias
import { t } from "../i18n.js";
import { html, setHTML, $ } from "../util.js";
import { field, options, empty } from "../ui.js";
import * as api from "../api.js";
import { personForm, age, initials } from "./person-form.js";
import { exportButtons, wireExport } from "../lists.js";

let filters = { q: "", soc: "", status: "active" };

export async function render(view, app, rest = []) {
  if (rest[0]) return (await import("./member-page.js")).renderPerson(view, app, rest[0]);
  const churchId = app.churchId;
  const falta = app.query().get("falta");
  const societyOnly = !churchId;
  const societyId = societyOnly ? app.societyOrgs()[0] : null;
  const rows = societyOnly ? (societyId ? await api.peopleIn(societyId) : []) : await api.people(churchId);
  const mem = await api.memberships(rows.map((r) => r.id));
  const socOf = new Map(); mem.forEach((m) => { if (!socOf.has(m.person_id)) socOf.set(m.person_id, []); socOf.get(m.person_id).push(m.organization_id); });
  const societies = churchId ? app.societiesOf(churchId) : [];
  const suggestions = churchId ? (await api.suggestions()).filter((s) => s.church_id === churchId) : [];
  const canEdit = !societyOnly && app.canEdit(churchId);

  setHTML(view, html`
    <section class="card glass">
      <div class="row between">
        <p class="muted" style="margin:0">${societyOnly ? t("societyOnlyNote", { name: app.orgName(societyId) }) : t("membersCount", { n: rows.length, church: app.churchLabel(churchId) })}</p>
        <span class="row">${exportButtons()}${canEdit ? html`<button type="button" class="soft" id="imp">${t("importBtn")}</button><button type="button" class="primary" id="new">+ ${t("newMember")}</button>` : ""}</span>
      </div>
      ${falta ? html`<p class="note" style="margin-top:12px">${t("missFilter_" + falta)} <a href="#/personas/miembros">${t("showAll")}</a></p>` : ""}
      <form class="filters" id="flt" role="search" style="margin-top:14px">
        ${field(t("search"), html`<input type="search" name="q" value="${filters.q}" placeholder="${t("searchPh")}" autocomplete="off">`)}
        ${societies.length ? field(t("society"), html`<select name="soc">${options(societies.map((s) => [s.id, s.name]), filters.soc, t("all"))}</select>`) : ""}
        ${field(t("status"), html`<select name="status">${options(["active", "inactive", "moved", "deceased"].map((k) => [k, t("st_" + k)]), filters.status, t("all"))}</select>`)}
      </form>
      ${suggestions.length ? html`<p class="note" style="margin-top:14px">${t("suggestionNote", { n: suggestions.length })}</p>` : ""}
      <div class="table-wrap" id="tbl" style="margin-top:10px"></div>
    </section>`);

  let shown = [];
  const draw = () => {
    const q = filters.q.toLowerCase();
    const adult = (r) => !r.birth_date || age(r.birth_date) >= 18;
    const list = rows.filter((r) => (!q || app.fullName(r).toLowerCase().includes(q)) && (!filters.status || r.status === filters.status)
      && (!filters.soc || (socOf.get(r.id) || []).includes(filters.soc))
      && (!falta || (falta === "birth" ? !r.birth_date : falta === "phone" ? !r.phone && adult(r) : falta === "society" ? !(socOf.get(r.id) || []).some((id) => (app.byId.get(id) || {}).kind === "society") : true)));
    shown = list;
    const sugg = new Set(suggestions.map((s) => s.person_id));
    setHTML($("#tbl", view), list.length ? html`<table>
      <thead><tr><th>${t("name")}</th><th>${t("society")}</th><th>${t("age")}</th><th>${t("phone")}</th><th>${t("status")}</th></tr></thead>
      <tbody>${list.map((r) => html`<tr class="click" data-id="${r.id}" tabindex="0">
        <td><span class="person"><span class="av" aria-hidden="true">${initials(r)}</span><span><a class="link-btn" href="#/personas/miembros/${r.id}" data-open="${r.id}">${app.fullName(r)}</a>${sugg.has(r.id) ? html` <span class="badge warn">${t("mayMove")}</span>` : ""}</span></span></td>
        <td>${(socOf.get(r.id) || []).map((id) => app.orgName(id)).join(", ") || "—"}</td>
        <td>${age(r.birth_date) || "—"}</td><td>${r.phone || "—"}</td>
        <td><span class="badge ${r.status === "active" ? "ok" : "muted"}">${t("st_" + r.status)}</span></td></tr>`)}</tbody></table>`
      : empty(rows.length ? t("noMatches") : t("noMembers")));
  };
  draw();
  const fm = $("#flt", view);
  fm.addEventListener("input", () => { filters = { q: fm.q.value.trim(), soc: fm.soc ? fm.soc.value : "", status: fm.status.value }; draw(); });
  fm.addEventListener("submit", (e) => e.preventDefault());
  const go = (id) => { location.hash = "#/personas/miembros/" + id; };
  $("#tbl", view).addEventListener("click", (e) => { if (e.target.closest("a")) return; const tr = e.target.closest("tr[data-id]"); if (tr) go(tr.dataset.id); });
  $("#tbl", view).addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr && e.key === "Enter" && e.target === tr) go(tr.dataset.id); });
  wireExport(view, () => ({ title: t("sMembers") + " · " + (churchId ? app.orgName(churchId) : app.orgName(societyId)), subtitle: app.churchLabel(churchId || app.churchId) || app.orgName(societyId),
    columns: [t("name"), t("society"), t("age"), t("birthDate"), t("phone"), t("email"), t("status")],
    rows: shown.map((r) => [app.fullName(r), (socOf.get(r.id) || []).map((id) => app.orgName(id)).join(", "), age(r.birth_date) || "", r.birth_date || "", r.phone || "", r.email || "", t("st_" + r.status)]) }));
  if (canEdit) {
    $("#new", view).addEventListener("click", () => personForm(app, churchId, null, () => app.rerender()));
    $("#imp", view).addEventListener("click", async () => (await import("../import.js")).openImport(app, churchId, () => app.rerender()));
  }
}
