// Mis predicaciones: requests to preach (accept or decline), what is confirmed, days away, and my notices.
// Anyone marked "Predica" or asked to preach sees it, even without a position in Secretaría.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay, fmtTime } from "../dates.js";
import { addToCalendar } from "../calendar.js";
import { partName } from "./schedule.js";

// what goes on the calendar for one preaching (the .ics file uses it when Google Calendar is not linked yet)
const calEvent = (r) => ({ title: `${(r.role || "predicador") === "predicador" ? t("preachAt") : partName(r)} · ${[r.society, r.church].filter(Boolean).join(" · ")}`, date: r.service_date, time: r.service_time, minutes: 90, place: r.church_address || "", notes: r.note || "" });

export async function render(view) {
  const at = location.hash;
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const [rows, away, notes] = await Promise.all([api.myPreaching(), api.myUnavailable(), api.myNotices().catch(() => [])]);
  if (location.hash !== at) return;
  const td = today(), open = rows.filter((r) => r.status === "pendiente" && r.service_date >= td), next = rows.filter((r) => r.status === "confirmado" && r.service_date >= td);
  const item = (r, actions) => html`<li data-id="${r.id}"><span class="mt-date" aria-hidden="true"><strong>${Number(r.service_date.slice(8, 10))}</strong><small>${fmtDay(r.service_date, { month: "short" })}</small></span>
    <span class="who grow"><strong>${partName(r)} · ${[r.society, r.church].filter(Boolean).join(" · ")}</strong><small>${fmtDay(r.service_date, { weekday: "long", day: "numeric", month: "long" })}${r.service_time ? " · " + fmtTime(r.service_time) : ""} · ${t("st2_" + r.service_type)}</small>
      ${r.note ? html`<small class="muted">${r.note}</small>` : ""}${r.requested_name ? html`<small class="muted">${t("askedBy", { name: r.requested_name })}</small>` : ""}</span>
    ${actions ? html`<span class="row"><button type="button" class="ghost danger-text" data-no>${t("decline")}</button><button type="button" class="primary" data-yes>${t("accept")}</button></span>`
      : html`<span class="row"><button type="button" class="soft" data-cal>📅 ${t("addCalendar")}</button><button type="button" class="ghost" data-no>${t("cannotGo")}</button></span>`}</li>`;
  setHTML(view, html`
    <section class="card glass stack"><h2>${t("requestsToAnswer")}</h2>${open.length ? html`<ul class="list">${open.map((r) => item(r, true))}</ul>` : empty(t("noRequests"))}</section>
    <section class="card glass stack"><h2>${t("confirmedPreaching")}</h2>${next.length ? html`<ul class="list">${next.map((r) => item(r, false))}</ul>` : empty(t("noConfirmed"))}</section>
    <section class="card glass stack"><div class="row between"><h2>${t("daysAway")}</h2><button type="button" class="soft" id="away">+ ${t("addAway")}</button></div>
      <p class="muted small">${t("daysAwayHelp")}</p>
      ${away.length ? html`<ul class="list">${away.map((a) => html`<li data-aw="${a.id}"><span class="who"><strong>${fmtDay(a.from_date)}${a.to_date !== a.from_date ? " – " + fmtDay(a.to_date) : ""}</strong>${a.note ? html`<small>${a.note}</small>` : ""}</span><button type="button" class="ghost" data-rm>${t("remove")}</button></li>`)}</ul>` : ""}</section>
    ${notes.length ? html`<section class="card glass stack"><h2>${t("noticesWord")}</h2><ul class="list">${notes.slice(0, 10).map((n) => html`<li><span class="who"><strong>${n.title}</strong><small>${n.body || ""}</small></span>${n.read_at ? "" : html`<span class="badge warn">${t("newWord")}</span>`}</li>`)}</ul></section>` : ""}`);
  if (notes.some((n) => !n.read_at)) api.myNoticesRead().catch(() => {});
  const again = () => render(view);
  $$("[data-yes]", view).forEach((b) => b.addEventListener("click", async () => { b.disabled = true; const id = b.closest("li").dataset.id;
    try { await api.preachingAnswer(id, true, null); toast(t("thanksConfirmed")); addToCalendar("preaching", id, calEvent(rows.find((r) => r.id === id)), { auto: true }); again(); } catch (x) { b.disabled = false; toast(friendlyError(x, t), "error"); } }));
  $$("[data-cal]", view).forEach((b) => b.addEventListener("click", async () => { b.disabled = true; const id = b.closest("li").dataset.id; await addToCalendar("preaching", id, calEvent(rows.find((r) => r.id === id))); b.disabled = false; }));
  $$("[data-no]", view).forEach((b) => b.addEventListener("click", () => {
    const d = modal(t("decline"), html`<form id="nf" class="stack" novalidate>${field(t("declineWhy") + " *", html`<input name="why" required minlength="3" maxlength="300">`)}
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="danger">${t("decline")}</button></div></form>`);
    $("#nf", d.el).addEventListener("submit", async (e) => { e.preventDefault(); if (!e.target.reportValidity()) return;
      try { await api.preachingAnswer(b.closest("li").dataset.id, false, e.target.why.value.trim()); d.close(); toast(t("saved")); again(); } catch (x) { toast(friendlyError(x, t), "error"); } });
  }));
  $("#away", view).addEventListener("click", () => {
    const d = modal(t("addAway"), html`<form id="wf" class="stack" novalidate><div class="grid2">${field(t("fromDate") + " *", html`<input type="date" name="from" required min="${td}">`)}${field(t("toDate") + " *", html`<input type="date" name="to" required min="${td}">`)}</div>
      ${field(t("notes"), html`<input name="note" maxlength="300" placeholder="${t("awayPh")}">`)}<div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
    const wf = $("#wf", d.el); wf.from.addEventListener("change", () => { if (!wf.to.value) wf.to.value = wf.from.value; });
    wf.addEventListener("submit", async (e) => { e.preventDefault(); if (!wf.reportValidity()) return;
      try { await api.unavailableAdd(wf.from.value, wf.to.value, wf.note.value.trim()); d.close(); toast(t("saved")); again(); } catch (x) { toast(friendlyError(x, t), "error"); } });
  });
  $$("[data-rm]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.unavailableRemove(b.closest("li").dataset.aw); again(); } catch (x) { toast(friendlyError(x, t), "error"); } }));
}
