// Cultos y actividades › Bautismos, presentaciones y matrimonios: a record for each; the member's file shows the date too.
// The signed certificate with its QR code is added when signatures arrive (with the Obreros database).
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { age } from "./person-form.js";
import { askReason } from "./corr-common.js";

let year = new Date().getFullYear();
export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const canEdit = app.canEdit(churchId);
  const [cer, mar] = await Promise.all([api.ceremoniesList(churchId, year), api.marriagesList(churchId, year).catch(() => [])]);
  if (location.hash !== at) return;
  // one list, newest first: marriages carry both spouses
  const rows = [...cer, ...mar.map((m) => ({ ...m, kind: "matrimonio", ceremony_date: m.marriage_date }))].sort((x, y) => y.ceremony_date.localeCompare(x.ceremony_date));
  const b = cer.filter((r) => r.kind === "bautismo").length, p = cer.length - b;
  const who = (r) => r.kind === "matrimonio"
    ? html`${r.spouse1_id ? html`<a href="#/personas/miembros/${r.spouse1_id}">${r.spouse1}</a>` : r.spouse1} ${t("and")} ${r.spouse2_id ? html`<a href="#/personas/miembros/${r.spouse2_id}">${r.spouse2}</a>` : r.spouse2}`
    : html`<a href="#/personas/miembros/${r.person_id}">${r.person}</a>`;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap"><div class="month-nav"><button type="button" class="icon-round" id="prev" aria-label="${t("prevYear")}">‹</button><strong>${year}</strong><button type="button" class="icon-round" id="next" aria-label="${t("nextYear")}">›</button></div>
      ${exportButtons()}</div>
    ${canEdit ? html`<div class="row wrap"><button type="button" class="primary" id="new-b">+ ${t("newBaptism")}</button><button type="button" class="soft" id="new-p">+ ${t("newPresentation")}</button><button type="button" class="soft" id="new-m">+ ${t("newMarriage")}</button></div>` : ""}
    <div class="grid kpis"><div class="kpi glass"><span>${t("baptisms")}</span><strong>${b}</strong><small>${year}</small></div><div class="kpi glass"><span>${t("presentations")}</span><strong>${p}</strong><small>${year}</small></div><div class="kpi glass"><span>${t("marriages")}</span><strong>${mar.length}</strong><small>${year}</small></div></div>
    <p class="note small">${t("certComing")}</p>
    ${rows.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("date")}</th><th>${t("ceremony")}</th><th>${t("person")}</th><th>${t("officiant")}</th><th>${t("place")}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr class="${canEdit ? "click" : ""}" data-id="${r.id}" ${canEdit ? html`tabindex="0"` : ""}><td>${fmtDay(r.ceremony_date, { day: "numeric", month: "short", year: "numeric" })}</td><td><span class="chip">${t("cer_" + r.kind)}</span></td>
        <td>${who(r)}</td><td>${r.officiant || "—"}</td><td>${r.place || "—"}</td></tr>`)}</tbody></table></div>` : empty(t("noCeremonies"))}</section>`);
  $("#prev", view).addEventListener("click", () => { year--; render(view, app); });
  $("#next", view).addEventListener("click", () => { year++; render(view, app); });
  const done = () => render(view, app);
  if (canEdit) {
    $("#new-b", view).addEventListener("click", () => form(app, churchId, { kind: "bautismo" }, done));
    $("#new-p", view).addEventListener("click", () => form(app, churchId, { kind: "presentacion" }, done));
    $("#new-m", view).addEventListener("click", () => marriageForm(app, churchId, {}, done));
    const open = (tr) => { const r = rows.find((x) => x.id === tr.dataset.id); r.kind === "matrimonio" ? marriageForm(app, churchId, r, done) : form(app, churchId, r, done); };
    $$("tr[data-id]", view).forEach((tr) => { tr.addEventListener("click", (e) => { if (!e.target.closest("a")) open(tr); });
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.target.closest("a")) open(tr); }); });
  }
  wireExport(view, () => ({ title: t("sCeremonies") + " · " + year, subtitle: app.churchLabel(churchId), columns: [t("date"), t("ceremony"), t("person"), t("officiant"), t("place"), t("parents")],
    rows: rows.map((r) => [r.ceremony_date, t("cer_" + r.kind), r.kind === "matrimonio" ? `${r.spouse1} ${t("and")} ${r.spouse2}` : r.person, r.officiant || "", r.place || "", r.parents || ""]) }));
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

// A marriage: each spouse is a member of this church (from the list) or a name typed in.
async function marriageForm(app, churchId, r, onDone) {
  const people = (await api.people(churchId)).filter((p) => p.status === "active" || p.id === r.spouse1_id || p.id === r.spouse2_id)
    .sort((a, b) => app.fullName(a).localeCompare(app.fullName(b)));
  const OTHER = "__other";
  const spouse = (n) => { const id = r["spouse" + n + "_id"], typed = !id && r["spouse" + n];
    return html`<fieldset class="spouse-box"><legend>${t("spouse" + n)} *</legend>
      <select name="s${n}" aria-label="${t("spouse" + n)}">${options([...people.map((p) => [p.id, app.fullName(p)]), [OTHER, t("notAMember")]], id || (typed ? OTHER : ""), t("choose"))}</select>
      <input name="n${n}" maxlength="120" placeholder="${t("spouseName")}" aria-label="${t("spouse" + n)} · ${t("spouseName")}" value="${typed || ""}" ${typed ? "" : "hidden"}></fieldset>`; };
  const m = modal(r.id ? t("cer_matrimonio") : t("newMarriage"), html`<form id="mf" class="stack" novalidate>
    <div class="grid2">${spouse(1)}${spouse(2)}</div>
    <p class="muted small">${t("spouseOtherChurch")} ${t("cerPersonHint")}</p>
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="marriage_date" required max="${today()}" value="${r.marriage_date || today()}">`)}
      ${field(t("officiant"), html`<input name="officiant" maxlength="120" value="${r.officiant || ""}">`)}</div>
    <div class="grid2">${field(t("witness1"), html`<input name="witness1" maxlength="120" value="${r.witness1 || ""}">`)}
      ${field(t("witness2"), html`<input name="witness2" maxlength="120" value="${r.witness2 || ""}">`)}</div>
    <div class="grid2">${field(t("place"), html`<input name="place" maxlength="160" value="${r.place || ""}" placeholder="${t("placePh")}">`)}
      ${field(t("licenseNo"), html`<input name="license_no" maxlength="60" value="${r.license_no || ""}">`, t("licenseHint"))}</div>
    ${field(t("notes"), html`<textarea name="notes" rows="2">${r.notes || ""}</textarea>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row between">${r.id ? html`<button type="button" class="ghost danger-text" id="rm">${t("removeRecord")}</button>` : html`<span></span>`}
      <span class="row"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></span></div></form>`, { wide: true });
  const f = $("#mf", m.el);
  [1, 2].forEach((n) => f["s" + n].addEventListener("change", () => { const other = f["s" + n].value === OTHER; f["n" + n].hidden = !other; if (other) f["n" + n].focus(); }));
  const showErr = (text) => { $("#err", m.el).textContent = text; $("#err", m.el).hidden = false; };
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pick = (n) => { const v = f["s" + n].value; return v === OTHER ? { id: null, name: f["n" + n].value.trim() } : { id: v || null, name: "" }; };
    const a = pick(1), b = pick(2);
    if ((!a.id && !a.name) || (!b.id && !b.name)) return showErr(t("errSpouses"));
    if (a.id && a.id === b.id) return showErr(t("errTwoPeople"));
    if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.marriageSave({ id: r.id || null, church_id: churchId, marriage_date: f.marriage_date.value, spouse1_id: a.id, spouse1_name: a.name, spouse2_id: b.id, spouse2_name: b.name,
      officiant: f.officiant.value.trim(), witness1: f.witness1.value.trim(), witness2: f.witness2.value.trim(), place: f.place.value.trim(), license_no: f.license_no.value.trim(), notes: f.notes.value.trim() });
      m.close(); toast(t("saved")); onDone(); }
    catch (x) { btn.disabled = false; showErr(friendlyError(x, t)); }
  });
  const rm = $("#rm", m.el);
  if (rm) rm.addEventListener("click", () => { m.close(); askReason(t("removeRecord"), t("removeRecord"), (reason) => api.marriageRemove(r.id, reason), onDone); });
}
