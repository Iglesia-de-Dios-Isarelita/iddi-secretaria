// Cultos y actividades › Calendario de predicadores: ask a preacher for a date. He gets a notice, accepts or declines;
// nobody can be booked twice the same day or on a day he marked as away. Preachers are the people marked "Predica"
// in this zone until the Obreros list replaces them.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, monthStart, monthEnd, addMonths, fmtDay, fmtMonth, fmtTime } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { TYPES } from "./services.js";
import { askReason } from "./corr-common.js";

let month = monthStart(today());

export async function render(view, app) {
  const at = location.hash;
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const canEdit = app.canEdit(churchId);
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const rows = await api.preachingList(churchId, month, monthEnd(month));
  if (location.hash !== at) return;
  const n = (s) => rows.filter((r) => r.status === s).length;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap"><div class="month-nav"><button type="button" class="icon-round" id="prev" aria-label="${t("prevMonth")}">‹</button><strong>${fmtMonth(month)}</strong><button type="button" class="icon-round" id="next" aria-label="${t("nextMonth")}">›</button></div>
      <span class="row">${exportButtons()}${canEdit ? html`<button type="button" class="primary" id="new">+ ${t("askPreacher")}</button>` : ""}</span></div>
    <div class="grid kpis"><div class="kpi glass"><span>${t("pr_confirmado")}</span><strong>${n("confirmado")}</strong></div><div class="kpi glass"><span>${t("pr_pendiente")}</span><strong>${n("pendiente")}</strong></div><div class="kpi glass"><span>${t("pr_rechazado")}</span><strong>${n("rechazado")}</strong></div></div>
    <p class="muted small">${t("preachingHelp")}</p>
    ${rows.length ? html`<ul class="list">${rows.map((r) => html`<li data-id="${r.id}"><span class="mt-date" aria-hidden="true"><strong>${Number(r.service_date.slice(8, 10))}</strong><small>${fmtDay(r.service_date, { weekday: "short" })}</small></span>
      <span class="who grow"><strong>${r.preacher}</strong><small>${t("st2_" + r.service_type)}${r.service_time ? " · " + fmtTime(r.service_time) : ""} · ${r.preacher_church}${r.church_id !== churchId ? " · " + r.church : ""}</small>
        ${r.answer_note ? html`<small class="muted">${r.answer_note}</small>` : ""}${r.note ? html`<small class="muted">${t("notes")}: ${r.note}</small>` : ""}</span>
      <span class="row"><span class="badge ${r.status === "confirmado" ? "ok" : r.status === "pendiente" ? "warn" : ""}">${t("pr_" + r.status)}</span>
        ${r.can_edit && ["pendiente", "confirmado"].includes(r.status) ? html`<button type="button" class="ghost danger-text" data-cancel>${t("cancelWord")}</button>` : ""}</span></li>`)}</ul>` : empty(t("noPreaching"))}</section>`);
  const again = () => render(view, app);
  $("#prev", view).addEventListener("click", () => { month = addMonths(month, -1); again(); });
  $("#next", view).addEventListener("click", () => { month = addMonths(month, 1); again(); });
  const nb = $("#new", view); if (nb) nb.addEventListener("click", () => assignForm(app, churchId, again));
  $$("[data-cancel]", view).forEach((b) => b.addEventListener("click", () => askReason(t("cancelPreaching"), t("cancelPreaching"), (why) => api.preachingCancel(b.closest("li").dataset.id, why), again)));
  wireExport(view, () => ({ title: t("sCalendar") + " · " + fmtMonth(month), subtitle: app.churchLabel(churchId), columns: [t("date"), t("time"), t("serviceType"), t("preacher"), t("churchWord"), t("statusWord")],
    rows: rows.map((r) => [r.service_date, r.service_time ? r.service_time.slice(0, 5) : "", t("st2_" + r.service_type), r.preacher, r.preacher_church, t("pr_" + r.status)]) }));
}

async function assignForm(app, churchId, onDone) {
  const m = modal(t("askPreacher"), html`<form id="af" class="stack" novalidate>
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="date" required min="${today()}">`)}${field(t("time"), html`<input type="time" name="time">`)}</div>
    ${field(t("serviceType"), html`<select name="type">${options(TYPES.map((k) => [k, t("st2_" + k)]), "sabado")}</select>`)}
    ${field(t("preacher") + " *", html`<select name="preacher" required disabled><option value="">${t("chooseDateFirst")}</option></select>`, t("preacherListHint"))}
    ${field(t("notes"), html`<input name="note" maxlength="300" placeholder="${t("preachNotePh")}">`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("sendRequest")}</button></div></form>`);
  const f = $("#af", m.el), err = $("#err", m.el);
  f.date.addEventListener("change", async () => {
    if (!f.date.value) return;
    const list = await api.preachersList(churchId, f.date.value).catch(() => []);
    f.preacher.disabled = false;
    f.preacher.innerHTML = html`<option value="">${list.length ? t("choose") : t("noPreachersYet")}</option>${list.map((p) => html`<option value="${p.id}" ${p.busy || p.unavailable ? "disabled" : ""}>${p.name} · ${p.church}${p.busy ? " — " + t("busyAt", { c: p.busy }) : p.unavailable ? " — " + t("awayThatDay") : ""}</option>`)}`.s;
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.preachingAssign({ church_id: churchId, service_date: f.date.value, service_time: f.time.value, service_type: f.type.value, preacher_person: f.preacher.value, note: f.note.value.trim() });
      m.close(); toast(t("requestSent")); onDone(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
