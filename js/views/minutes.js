// Cultos y actividades › Actas y acuerdos: minutes of the church board (private to the church's officers and the levels
// above) and of each society, with numbered agreements (AL-2026-001, AS-2026-001) that stay "vigente" until fulfilled
// or repealed with the reason.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { options, empty, toast, pills } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";
import { askReason } from "./corr-common.js";
import { minuteForm, openActa } from "./acta.js";

let year = new Date().getFullYear(), tab = "actas", place = null, statusFilter = "vigente";
const chip = (s) => html`<span class="badge ${s === "vigente" ? "info" : s === "cumplido" ? "ok" : "muted"}">${t("ag_" + s)}</span>`;

function places(app) {
  const r = app.roles(), out = [];
  if (app.churchId && (r.churchAdmin || r.above || r.master) && app.canEdit(app.churchId)) out.push(app.byId.get(app.churchId), ...app.societiesOf(app.churchId));
  else out.push(...app.societyOrgs().map((id) => app.byId.get(id)));
  return out.filter(Boolean);
}

export async function render(view, app, openId = null) {
  const at = location.hash;
  const list = places(app);
  if (!list.length) return setHTML(view, empty(t("chooseChurchFirst")));
  if (!list.some((o) => o.id === place)) place = list[0].id;
  const [mins, docs, ags] = await Promise.all([tab === "actas" ? api.minutesList(place, year) : [], tab === "actas" ? api.minuteDocs(place, year).catch(() => []) : [], tab === "acuerdos" ? api.agreementsList(place, statusFilter || null) : []]);
  if (location.hash !== at) return;
  mins.forEach((m) => { const x = docs.find((y) => y.id === m.id) || {}; m.present = x.present || []; m.details = x.details || {}; });
  const isChurch = (app.byId.get(place) || {}).kind === "church";
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">
      ${list.length > 1 ? html`<label class="inline-field"><span>${t("placeWord")}</span><select id="place">${options(list.map((o) => [o.id, o.kind === "church" ? t("boardOf", { name: o.name }) : o.name]), place)}</select></label>` : html`<strong>${app.orgName(place)}</strong>`}
      ${pills([["actas", t("minutesWord")], ["acuerdos", t("agreementsWord")]], tab, "tab")}</div>
    ${isChurch ? html`<p class="note small">🔒 ${t("minutesPrivate")}</p>` : ""}
    ${tab === "actas" ? html`
      <div class="row between"><div class="month-nav"><button type="button" class="icon-round" id="prev" aria-label="${t("prevYear")}">‹</button><strong>${year}</strong><button type="button" class="icon-round" id="next" aria-label="${t("nextYear")}">›</button></div>
        <button type="button" class="primary" id="new">+ ${t("newMinute")}</button></div>
      ${mins.length ? html`<ul class="list minutes">${mins.map((m) => html`<li class="minute" data-id="${m.id}"><details>
        <summary><span class="who"><strong>${m.title}</strong><small>${fmtDay(m.meeting_date, { day: "numeric", month: "long", year: "numeric" })}${m.agreements.length ? " · " + t("agreementsN", { n: m.agreements.length }) : ""}${m.created_name ? " · " + m.created_name : ""}</small></span></summary>
        <div class="stack minute-body">
          ${m.attendees ? html`<p><strong>${t("attendeesWord")}:</strong> ${m.attendees}</p>` : ""}
          ${m.body ? html`<p class="pre">${m.body}</p>` : ""}
          ${m.agreements.length ? html`<h3 class="sub-h">${t("agreementsWord")}</h3><ul class="list">${m.agreements.map((a) => html`<li><span class="who"><strong>${a.number}</strong><small>${a.body}${a.status_note ? " · " + a.status_note : ""}</small></span>${chip(a.status)}</li>`)}</ul>` : ""}
          <div class="row end"><button type="button" class="ghost danger-text" data-rm>${t("removeRecord")}</button><button type="button" class="ghost" data-view>${t("acView")}</button><button type="button" class="soft" data-edit>${t("edit")}</button></div>
        </div></details></li>`)}</ul>` : empty(t("noMinutes"))}`
    : html`
      <div class="row"><label class="inline-field"><span>${t("status")}</span><select id="st">${options([["vigente", t("ag_vigente")], ["cumplido", t("ag_cumplido")], ["derogado", t("ag_derogado")]], statusFilter, t("allWord"))}</select></label></div>
      ${ags.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("numberWord")}</th><th>${t("agreementWord")}</th><th>${t("minuteWord")}</th><th>${t("status")}</th><th></th></tr></thead>
        <tbody>${ags.map((a) => html`<tr data-ag="${a.id}"><td><span class="num-tag">${a.number}</span></td><td>${a.body}${a.status_note ? html`<br><small class="muted">${a.status_note}</small>` : ""}</td>
          <td><small>${fmtDay(a.meeting_date, { day: "numeric", month: "short", year: "numeric" })} · ${a.minute_title}</small></td><td>${chip(a.status)}</td>
          <td>${a.status === "vigente" ? html`<span class="row"><button type="button" class="ghost" data-done>${t("markDone")}</button><button type="button" class="ghost danger-text" data-repeal>${t("repeal")}</button></span>` : html`<button type="button" class="ghost" data-reopen>${t("reopen")}</button>`}</td></tr>`)}</tbody></table></div>`
        : empty(t("noAgreements"))}`}
  </section>`);
  const again = (id) => render(view, app, typeof id === "string" ? id : null);
  const ps = $("#place", view); if (ps) ps.addEventListener("change", () => { place = ps.value; again(); });
  $$("[data-tab]", view).forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); tab = a.dataset.tab; again(); }));
  if (tab === "actas") {
    $("#prev", view).addEventListener("click", () => { year--; again(); });
    $("#next", view).addEventListener("click", () => { year++; again(); });
    $("#new", view).addEventListener("click", () => minuteForm(app, place, null, saved));
    const saved = async (id, y) => { if (y) year = y; await again(id); };
    const row = (b) => mins.find((m) => m.id === b.closest("[data-id]").dataset.id);
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => minuteForm(app, place, row(b), saved)));
    const show = (m) => openActa(app, m, () => minuteForm(app, place, m, saved));
    $$("[data-view]", view).forEach((b) => b.addEventListener("click", () => show(row(b))));
    if (openId) { const m = mins.find((x) => x.id === openId); if (m) show(m); }
    $$("[data-rm]", view).forEach((b) => b.addEventListener("click", () => askReason(t("removeRecord"), t("removeRecord"), (r) => api.minuteRemove(row(b).id, r), again)));
  } else {
    $("#st", view).addEventListener("change", (e) => { statusFilter = e.target.value; again(); });
    const id = (b) => b.closest("[data-ag]").dataset.ag;
    $$("[data-done]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.agreementStatus(id(b), "cumplido", null); toast(t("saved")); again(); } catch (x) { toast(friendlyError(x, t), "error"); } }));
    $$("[data-reopen]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.agreementStatus(id(b), "vigente", null); toast(t("saved")); again(); } catch (x) { toast(friendlyError(x, t), "error"); } }));
    $$("[data-repeal]", view).forEach((b) => b.addEventListener("click", () => askReason(t("repeal"), t("repeal"), (r) => api.agreementStatus(id(b), "derogado", r), again)));
  }
}
