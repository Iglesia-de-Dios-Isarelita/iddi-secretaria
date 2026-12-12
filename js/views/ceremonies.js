// Cultos y actividades › Bautismos y presentaciones: a record for each; the member's file shows the date too.
// The signed certificate with its QR code is added when signatures arrive (with the Obreros database).
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { age } from "./person-form.js";

let year = new Date().getFullYear();
export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const canEdit = app.canEdit(churchId);
  const rows = await api.ceremoniesList(churchId, year);
  if (location.hash !== at) return;
  const b = rows.filter((r) => r.kind === "bautismo").length, p = rows.length - b;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between"><div class="month-nav"><button type="button" class="icon-round" id="prev" aria-label="${t("prevYear")}">‹</button><strong>${year}</strong><button type="button" class="icon-round" id="next" aria-label="${t("nextYear")}">›</button></div>
      <span class="row">${exportButtons()}${canEdit ? html`<button type="button" class="soft" id="new-p">+ ${t("newPresentation")}</button><button type="button" class="primary" id="new-b">+ ${t("newBaptism")}</button>` : ""}</span></div>
    <div class="grid kpis"><div class="kpi glass"><span>${t("baptisms")}</span><strong>${b}</strong><small>${year}</small></div><div class="kpi glass"><span>${t("presentations")}</span><strong>${p}</strong><small>${year}</small></div></div>
    <p class="note small">${t("certComing")}</p>
    ${rows.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("date")}</th><th>${t("ceremony")}</th><th>${t("person")}</th><th>${t("officiant")}</th><th>${t("place")}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr class="${canEdit ? "click" : ""}" data-id="${r.id}" ${canEdit ? html`tabindex="0"` : ""}><td>${fmtDay(r.ceremony_date, { day: "numeric", month: "short", year: "numeric" })}</td><td><span class="chip">${t("cer_" + r.kind)}</span></td>
        <td><a href="#/personas/miembros/${r.person_id}">${r.person}</a></td><td>${r.officiant || "—"}</td><td>${r.place || "—"}</td></tr>`)}</tbody></table></div>` : empty(t("noCeremonies"))}</section>`);
  $("#prev", view).addEventListener("click", () => { year--; render(view, app); });
  $("#next", view).addEventListener("click", () => { year++; render(view, app); });
  const done = () => render(view, app);
  if (canEdit) {
    $("#new-b", view).addEventListener("click", () => form(app, churchId, { kind: "bautismo" }, done));
    $("#new-p", view).addEventListener("click", () => form(app, churchId, { kind: "presentacion" }, done));
    $$("tr[data-id]", view).forEach((tr) => tr.addEventListener("click", (e) => { if (!e.target.closest("a")) form(app, churchId, rows.find((r) => r.id === tr.dataset.id), done); }));
  }
  wireExport(view, () => ({ title: t("sCeremonies") + " · " + year, subtitle: app.churchLabel(churchId), columns: [t("date"), t("ceremony"), t("person"), t("officiant"), t("place"), t("parents")],
    rows: rows.map((r) => [r.ceremony_date, t("cer_" + r.kind), r.person, r.officiant || "", r.place || "", r.parents || ""]) }));
}

async function form(app, churchId, r, onDone) {
  const people = (await api.people(churchId)).filter((p) => p.status === "active" && (r.kind !== "presentacion" || r.id || (age(p.birth_date) ?? 0) < 13));
  const m = modal(r.id ? t("cer_" + r.kind) : r.kind === "bautismo" ? t("newBaptism") : t("newPresentation"), html`<form id="cf" class="stack" novalidate>
    ${field(t("person") + " *", html`<select name="person_id" required ${r.id ? "disabled" : ""}>${options(people.map((p) => [p.id, app.fullName(p)]), r.person_id, t("choose"))}</select>`, r.id ? "" : t("cerPersonHint"))}
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="ceremony_date" required max="${today()}" value="${r.ceremony_date || today()}">`)}
      ${field(t("officiant"), html`<input name="officiant" maxlength="120" value="${r.officiant || ""}">`)}</div>
    ${field(t("place"), html`<input name="place" maxlength="160" value="${r.place || ""}" placeholder="${t("placePh")}">`)}
    ${r.kind === "presentacion" ? field(t("parents"), html`<input name="parents" maxlength="200" value="${r.parents || ""}">`) : ""}
    ${field(t("notes"), html`<textarea name="notes" rows="2">${r.notes || ""}</textarea>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  const f = $("#cf", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.ceremonySave({ id: r.id || null, kind: r.kind, person_id: r.id ? r.person_id : f.person_id.value, ceremony_date: f.ceremony_date.value, officiant: f.officiant.value.trim(),
      place: f.place.value.trim(), parents: f.parents ? f.parents.value.trim() : "", notes: f.notes.value.trim() }); m.close(); toast(t("saved")); onDone(); }
    catch (x) { btn.disabled = false; $("#err", m.el).textContent = friendlyError(x, t); $("#err", m.el).hidden = false; }
  });
}
