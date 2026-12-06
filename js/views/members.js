// Personas › Miembros y familias
import { t } from "../i18n.js";
import { html, setHTML, $ } from "../util.js";
import { field, options, empty } from "../ui.js";
import * as api from "../api.js";
import { personForm, age, initials } from "./person-form.js";

let filters = { q: "", soc: "", status: "active" };

export async function render(view, app) {
  const churchId = app.churchId;
  const societyOnly = !churchId;
  const societyId = societyOnly ? app.societyOrgs()[0] : null;
  const rows = societyOnly ? (societyId ? await api.peopleIn(societyId) : []) : await api.people(churchId);
  const mem = await api.memberships(rows.map((r) => r.id));
  const socOf = new Map(); mem.forEach((m) => { if (!socOf.has(m.person_id)) socOf.set(m.person_id, []); socOf.get(m.person_id).push(m.organization_id); });
  const societies = churchId ? app.societiesOf(churchId) : [];
  const suggestions = churchId ? (await api.suggestions()).filter((s) => s.church_id === churchId) : [];
  const canEdit = !societyOnly && (app.churches().some((c) => c.id === churchId));

  setHTML(view, html`
    <section class="card glass">
      <div class="row between">
        <p class="muted" style="margin:0">${societyOnly ? t("societyOnlyNote", { name: app.orgName(societyId) }) : t("membersCount", { n: rows.length, church: app.churchLabel(churchId) })}</p>
        ${canEdit ? html`<button type="button" class="primary" id="new">+ ${t("newMember")}</button>` : ""}
      </div>
      <form class="filters" id="flt" role="search" style="margin-top:14px">
        ${field(t("search"), html`<input type="search" name="q" value="${filters.q}" placeholder="${t("searchPh")}" autocomplete="off">`)}
        ${societies.length ? field(t("society"), html`<select name="soc">${options(societies.map((s) => [s.id, s.name]), filters.soc, t("all"))}</select>`) : ""}
        ${field(t("status"), html`<select name="status">${options(["active", "inactive", "moved", "deceased"].map((k) => [k, t("st_" + k)]), filters.status, t("all"))}</select>`)}
      </form>
      ${suggestions.length ? html`<p class="note" style="margin-top:14px">${t("suggestionNote", { n: suggestions.length })}</p>` : ""}
      <div class="table-wrap" id="tbl" style="margin-top:10px"></div>
    </section>`);

  const draw = () => {
    const q = filters.q.toLowerCase();
    const list = rows.filter((r) => (!q || app.fullName(r).toLowerCase().includes(q)) && (!filters.status || r.status === filters.status)
      && (!filters.soc || (socOf.get(r.id) || []).includes(filters.soc)));
    const sugg = new Set(suggestions.map((s) => s.person_id));
    setHTML($("#tbl", view), list.length ? html`<table>
      <thead><tr><th>${t("name")}</th><th>${t("society")}</th><th>${t("age")}</th><th>${t("phone")}</th><th>${t("status")}</th></tr></thead>
      <tbody>${list.map((r) => html`<tr class="${canEdit ? "click" : ""}" data-id="${r.id}"${canEdit ? html` tabindex="0"` : ""}>
        <td><span class="person"><span class="av" aria-hidden="true">${initials(r)}</span><span>${canEdit ? html`<button type="button" class="link-btn" data-open="${r.id}">${app.fullName(r)}</button>` : app.fullName(r)}${sugg.has(r.id) ? html` <span class="badge warn">${t("mayMove")}</span>` : ""}</span></span></td>
        <td>${(socOf.get(r.id) || []).map((id) => app.orgName(id)).join(", ") || "—"}</td>
        <td>${age(r.birth_date) || "—"}</td><td>${r.phone || "—"}</td>
        <td><span class="badge ${r.status === "active" ? "ok" : "muted"}">${t("st_" + r.status)}</span></td></tr>`)}</tbody></table>`
      : empty(rows.length ? t("noMatches") : t("noMembers")));
  };
  draw();
  const fm = $("#flt", view);
  fm.addEventListener("input", () => { filters = { q: fm.q.value.trim(), soc: fm.soc ? fm.soc.value : "", status: fm.status.value }; draw(); });
  fm.addEventListener("submit", (e) => e.preventDefault());
  if (canEdit) {
    $("#new", view).addEventListener("click", () => personForm(app, churchId, null, () => app.rerender()));
    $("#tbl", view).addEventListener("click", (e) => {
      const b = e.target.closest("[data-open]"), tr = e.target.closest("tr[data-id]");
      const id = b ? b.dataset.open : tr && tr.dataset.id;
      if (id) personForm(app, churchId, rows.find((r) => r.id === id), () => app.rerender());
    });
    $("#tbl", view).addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr && e.key === "Enter" && e.target === tr) personForm(app, churchId, rows.find((r) => r.id === tr.dataset.id), () => app.rerender()); });
  }
}
