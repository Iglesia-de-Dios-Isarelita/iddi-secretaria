// Cultos y actividades › Calendario de predicadores: ask a preacher for a date. He gets a notice, accepts or declines;
// he may have two parts the same day at this church, but never two churches at once or a day he marked as away.
// The sociedades' schedules (Programa) show here too.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, monthStart, monthEnd, addMonths, fmtDay, fmtMonth, fmtTime } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { TYPES } from "./services.js";
import { partName, dayState } from "./schedule.js";
import { askReason } from "./corr-common.js";

let month = monthStart(today());

export async function render(view, app) {
  const at = location.hash;
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const canEdit = app.canEdit(churchId);
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const rows = await api.dutiesList(churchId, month, monthEnd(month));
  if (location.hash !== at) return;
  const n = (s) => rows.filter((r) => r.status === s).length;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap"><div class="month-nav"><button type="button" class="icon-round" id="prev" aria-label="${t("prevMonth")}">‹</button><strong>${fmtMonth(month)}</strong><button type="button" class="icon-round" id="next" aria-label="${t("nextMonth")}">›</button></div>
      <span class="row">${exportButtons()}${canEdit ? html`<button type="button" class="primary" id="new">+ ${t("askPreacher")}</button>` : ""}</span></div>
    <div class="grid kpis"><div class="kpi glass"><span>${t("pr_confirmado")}</span><strong>${n("confirmado")}</strong></div><div class="kpi glass"><span>${t("pr_pendiente")}</span><strong>${n("pendiente")}</strong></div><div class="kpi glass"><span>${t("pr_rechazado")}</span><strong>${n("rechazado")}</strong></div></div>
    <p class="muted small">${t("preachingHelp")}</p>
    ${rows.length ? html`<ul class="list">${rows.map((r) => html`<li data-id="${r.id}"><span class="mt-date" aria-hidden="true"><strong>${Number(r.service_date.slice(8, 10))}</strong><small>${fmtDay(r.service_date, { weekday: "short" })}</small></span>
      <span class="who grow"><strong>${r.person}</strong><small>${partName(r)} · ${r.society || t("st2_" + r.service_type)}${r.service_time ? " · " + fmtTime(r.service_time) : ""}${r.person_church && r.person_church !== r.church ? " · " + r.person_church : ""}${r.church_id !== churchId ? " · " + r.church : ""}</small>
        ${r.answer_note ? html`<small class="muted">${r.answer_note}</small>` : ""}${r.note ? html`<small class="muted">${t("notes")}: ${r.note}</small>` : ""}</span>
      <span class="row"><span class="badge ${r.status === "confirmado" ? "ok" : r.status === "pendiente" ? "warn" : ""}">${r.no_app ? t("pgNoted") : t("pr_" + r.status)}</span>
        ${r.can_edit && ["pendiente", "confirmado"].includes(r.status) ? html`<button type="button" class="ghost danger-text" data-cancel>${t("cancelWord")}</button>` : ""}</span></li>`)}</ul>` : empty(t("noPreaching"))}</section>`);
  const again = () => render(view, app);
  $("#prev", view).addEventListener("click", () => { month = addMonths(month, -1); again(); });
  $("#next", view).addEventListener("click", () => { month = addMonths(month, 1); again(); });
  const nb = $("#new", view); if (nb) nb.addEventListener("click", () => assignForm(app, churchId, again));
  $$("[data-cancel]", view).forEach((b) => b.addEventListener("click", () => askReason(t("cancelPreaching"), t("cancelPreaching"), (why) => api.preachingCancel(b.closest("li").dataset.id, why), again)));
  wireExport(view, () => ({ title: t("sCalendar") + " · " + fmtMonth(month), subtitle: app.churchLabel(churchId), columns: [t("date"), t("time"), t("serviceType"), t("roleWord"), t("name"), t("churchWord"), t("statusWord")],
    rows: rows.map((r) => [r.service_date, r.service_time ? r.service_time.slice(0, 5) : "", r.society || t("st2_" + r.service_type), partName(r), r.person, r.person_church || "", t("pr_" + r.status)]) }));
}

async function assignForm(app, churchId, onDone) {
  const m = modal(t("askPreacher"), html`<form id="af" class="stack" novalidate>
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="date" required min="${today()}">`)}${field(t("time"), html`<input type="time" name="time">`)}</div>
    <div class="grid2">${field(t("serviceType"), html`<select name="type">${options(TYPES.map((k) => [k, t("st2_" + k)]), "sabado")}</select>`)}
      ${field(t("roleWord"), html`<select name="role">${options(["predicador", "superintendente"].map((k) => [k, t("role_" + k)]), "predicador")}</select>`)}</div>
    ${field(t("pgObrero") + " *", html`<select name="preacher" required disabled><option value="">${t("chooseDateFirst")}</option></select>`, t("preacherListHint"))}
    ${field(t("notes"), html`<input name="note" maxlength="300" placeholder="${t("preachNotePh")}">`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("sendRequest")}</button></div></form>`);
  const f = $("#af", m.el), err = $("#err", m.el);
  let list = null, days = [], day = null;
  const fill = async () => {
    if (!f.date.value) return;
    if (!list) list = await api.dutyPeople(churchId, null).catch(() => []);
    if (day !== f.date.value) { day = f.date.value; days = await api.dutyDays(churchId, null, day, day).catch(() => []); }
    const was = f.preacher.value; f.preacher.disabled = false;
    f.preacher.innerHTML = html`<option value="">${list.length ? t("choose") : t("noPreachersYet")}</option>${list.map((p) => { const s = dayState(days, p.id, day, f.time.value); return html`<option value="${p.id}" ${s.stop ? "disabled" : ""} ${p.id === was && !s.stop ? "selected" : ""}>${p.name} · ${p.church}${s.stop ? " — " + s.stop : s.also ? ` (${t("pgAlso", { x: s.also })})` : ""}</option>`; })}`.s;
  };
  f.date.addEventListener("change", fill); f.time.addEventListener("change", fill);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { const r = await api.dutiesSave({ church_id: churchId, society_id: null, cancel: [], add: [{ service_date: f.date.value, service_time: f.time.value, service_type: f.type.value, role: f.role.value, person: f.preacher.value, name: "", note: f.note.value.trim() }] });
      if (r.skipped.length) throw new Error(`${r.skipped[0].name || ""}: ${t("pgw_" + r.skipped[0].why)}`);
      m.close(); toast(t("requestSent")); onDone(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
