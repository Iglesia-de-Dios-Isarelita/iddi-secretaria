// Cultos y actividades › Actas y acuerdos: minutes of the church board (private to the church's officers and the levels
// above) and of each society, with numbered agreements (AL-2026-001, AS-2026-001) that stay "vigente" until fulfilled
// or repealed with the reason.
import { t, getLang } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError, esc } from "../util.js";
import { field, options, empty, modal, toast, pills } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { askReason } from "./corr-common.js";

let year = new Date().getFullYear(), tab = "actas", place = null, statusFilter = "vigente";
const chip = (s) => html`<span class="badge ${s === "vigente" ? "info" : s === "cumplido" ? "ok" : "muted"}">${t("ag_" + s)}</span>`;

function places(app) {
  const r = app.roles(), out = [];
  if (app.churchId && (r.churchAdmin || r.above || r.master) && app.canEdit(app.churchId)) out.push(app.byId.get(app.churchId), ...app.societiesOf(app.churchId));
  else out.push(...app.societyOrgs().map((id) => app.byId.get(id)));
  return out.filter(Boolean);
}

export async function render(view, app) {
  const at = location.hash;
  const list = places(app);
  if (!list.length) return setHTML(view, empty(t("chooseChurchFirst")));
  if (!list.some((o) => o.id === place)) place = list[0].id;
  const [mins, ags] = await Promise.all([tab === "actas" ? api.minutesList(place, year) : [], tab === "acuerdos" ? api.agreementsList(place, statusFilter || null) : []]);
  if (location.hash !== at) return;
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
          <div class="row end"><button type="button" class="ghost danger-text" data-rm>${t("removeRecord")}</button><button type="button" class="ghost" data-print>${t("print")}</button><button type="button" class="soft" data-edit>${t("edit")}</button></div>
        </div></details></li>`)}</ul>` : empty(t("noMinutes"))}`
    : html`
      <div class="row"><label class="inline-field"><span>${t("status")}</span><select id="st">${options([["vigente", t("ag_vigente")], ["cumplido", t("ag_cumplido")], ["derogado", t("ag_derogado")]], statusFilter, t("allWord"))}</select></label></div>
      ${ags.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("numberWord")}</th><th>${t("agreementWord")}</th><th>${t("minuteWord")}</th><th>${t("status")}</th><th></th></tr></thead>
        <tbody>${ags.map((a) => html`<tr data-ag="${a.id}"><td><span class="num-tag">${a.number}</span></td><td>${a.body}${a.status_note ? html`<br><small class="muted">${a.status_note}</small>` : ""}</td>
          <td><small>${fmtDay(a.meeting_date, { day: "numeric", month: "short", year: "numeric" })} · ${a.minute_title}</small></td><td>${chip(a.status)}</td>
          <td>${a.status === "vigente" ? html`<span class="row"><button type="button" class="ghost" data-done>${t("markDone")}</button><button type="button" class="ghost danger-text" data-repeal>${t("repeal")}</button></span>` : html`<button type="button" class="ghost" data-reopen>${t("reopen")}</button>`}</td></tr>`)}</tbody></table></div>`
        : empty(t("noAgreements"))}`}
  </section>`);
  const again = () => render(view, app);
  const ps = $("#place", view); if (ps) ps.addEventListener("change", () => { place = ps.value; again(); });
  $$("[data-tab]", view).forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); tab = a.dataset.tab; again(); }));
  if (tab === "actas") {
    $("#prev", view).addEventListener("click", () => { year--; again(); });
    $("#next", view).addEventListener("click", () => { year++; again(); });
    $("#new", view).addEventListener("click", () => minuteForm(app, place, null, again));
    const row = (b) => mins.find((m) => m.id === b.closest("[data-id]").dataset.id);
    $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => minuteForm(app, place, row(b), again)));
    $$("[data-print]", view).forEach((b) => b.addEventListener("click", () => printMinute(app, row(b))));
    $$("[data-rm]", view).forEach((b) => b.addEventListener("click", () => askReason(t("removeRecord"), t("removeRecord"), (r) => api.minuteRemove(row(b).id, r), again)));
  } else {
    $("#st", view).addEventListener("change", (e) => { statusFilter = e.target.value; again(); });
    const id = (b) => b.closest("[data-ag]").dataset.ag;
    $$("[data-done]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.agreementStatus(id(b), "cumplido", null); toast(t("saved")); again(); } catch (x) { toast(friendlyError(x, t), "error"); } }));
    $$("[data-reopen]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.agreementStatus(id(b), "vigente", null); toast(t("saved")); again(); } catch (x) { toast(friendlyError(x, t), "error"); } }));
    $$("[data-repeal]", view).forEach((b) => b.addEventListener("click", () => askReason(t("repeal"), t("repeal"), (r) => api.agreementStatus(id(b), "derogado", r), again)));
  }
}

function minuteForm(app, org, m, onDone) {
  const r = m || { meeting_date: today(), title: (app.byId.get(org) || {}).kind === "church" ? t("boardMeeting") : "", agreements: [] };
  const agRow = (a = {}) => html`<li class="ag-row" data-agid="${a.id || ""}">${a.number ? html`<span class="num-tag">${a.number}</span>` : html`<span class="num-tag">${t("newWord")}</span>`}
    <textarea rows="2" maxlength="2000" aria-label="${t("agreementWord")}" ${a.status && a.status !== "vigente" ? "readonly" : ""}>${a.body || ""}</textarea>${a.status && a.status !== "vigente" ? chip(a.status) : ""}</li>`;
  const d = modal(m ? t("editMinute") : t("newMinute"), html`<form id="mnf" class="stack" novalidate>
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="meeting_date" required max="${today()}" value="${r.meeting_date}">`)}
      ${field(t("titleWord") + " *", html`<input name="title" required minlength="2" maxlength="160" value="${r.title}">`)}</div>
    ${field(t("attendeesWord"), html`<textarea name="attendees" rows="2" maxlength="2000" placeholder="${t("attendeesPh")}">${r.attendees || ""}</textarea>`)}
    ${field(t("minuteText"), html`<textarea name="body" rows="8" maxlength="30000" placeholder="${t("minuteTextPh")}">${r.body || ""}</textarea>`)}
    <fieldset class="stack"><legend>${t("agreementsWord")}</legend><p class="muted small">${t("agreementsHelp")}</p>
      <ul class="list ag-list">${r.agreements.map((a) => agRow(a))}</ul><button type="button" class="soft" id="add-ag">+ ${t("addAgreement")}</button></fieldset>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`, { wide: true });
  const f = $("#mnf", d.el), listEl = $(".ag-list", d.el);
  $("#add-ag", d.el).addEventListener("click", () => { listEl.insertAdjacentHTML("beforeend", String(agRow())); listEl.lastElementChild.querySelector("textarea").focus(); });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    const agreements = [...listEl.querySelectorAll(".ag-row")].map((li) => ({ id: li.dataset.agid || null, body: li.querySelector("textarea").value.trim() })).filter((a) => a.body);
    try { await api.minuteSave({ id: m ? m.id : null, organization_id: org, meeting_date: f.meeting_date.value, title: f.title.value.trim(), attendees: f.attendees.value.trim(), body: f.body.value.trim(), agreements });
      d.close(); toast(t("saved")); onDone(); }
    catch (x) { btn.disabled = false; $("#err", d.el).textContent = friendlyError(x, t); $("#err", d.el).hidden = false; }
  });
}

// The printed acta: the church's heading, the text, the agreements and space to sign.
function printMinute(app, m) {
  const area = document.createElement("section"); area.id = "print-area"; area.className = "print-minute";
  const day = new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { dateStyle: "long" }).format(new Date(m.meeting_date + "T12:00:00"));
  area.innerHTML = `<header><img src="assets/logo-navy.png" alt="" width="90"><div><h1>${esc(m.title)}</h1><p>${esc(m.org_name)} · ${esc(day)}</p></div></header>
    ${m.attendees ? `<p><strong>${esc(t("attendeesWord"))}:</strong> ${esc(m.attendees)}</p>` : ""}
    ${m.body ? `<div class="pre">${esc(m.body)}</div>` : ""}
    ${m.agreements.length ? `<h2>${esc(t("agreementsWord"))}</h2><ol class="plain-list">${m.agreements.map((a) => `<li><strong>${esc(a.number)}</strong> — ${esc(a.body)}${a.status !== "vigente" ? ` (${esc(t("ag_" + a.status))})` : ""}</li>`).join("")}</ol>` : ""}
    <div class="sign-lines"><span>${esc(t("pos_secretario"))}</span><span>${esc(t("pos_encargado"))}</span></div>`;
  document.body.append(area); document.body.classList.add("printing");
  const done = () => { area.remove(); document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}
