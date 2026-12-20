// Cultos y actividades › Reuniones: one-time or repeating meetings of a church, a society, a zone or a country,
// and who came to each one.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, addDays, fmtDay, fmtTime } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { addToCalendar } from "../calendar.js";

const KINDS = ["reunion", "directiva", "sociedad", "zona", "nacional", "otra"];
const REPEATS = ["none", "weekly", "biweekly", "monthly"];

// the places this person can hold meetings for (their church and its societies, plus zone/country they lead)
function places(app) {
  const out = []; const c = app.church();
  if (c) { out.push(c); app.societiesOf(c.id).forEach((s) => out.push(s)); }
  for (const id of app.societyOrgs()) { const s = app.byId.get(id); if (s && !out.includes(s)) out.push(s); }
  for (const kind of ["zone", "national", "international"]) { const o = c ? app.ancestor(c.id, kind) : null; if (o && o.managed) out.push(o); }
  return out;
}
const canHold = (app, org) => !!(org && (org.managed || app.societyOrgs().includes(org.id)));

export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  const list = places(app);
  const base = app.churchId || app.societyOrgs()[0];
  if (!base) return setHTML(view, empty(t("chooseChurchFirst")));
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const showAll = view.__showAll || (view.__showAll = {});
  const from = addDays(today(), -45), to = addDays(today(), 60);
  const rows = await api.meetingsList(base, from, to);
  if (location.hash !== at) return;
  const upcoming = rows.filter((r) => r.occurrence >= today()), past = rows.filter((r) => r.occurrence < today()).reverse();
  const canNew = list.some((o) => canHold(app, o));
  const item = (r) => html`<li class="mt-row" data-m="${r.meeting_id}" data-d="${r.occurrence}">
    <span class="mt-date"><strong>${fmtDay(r.occurrence, { day: "numeric" })}</strong><small>${fmtDay(r.occurrence, { month: "short" })}</small></span>
    <span class="who grow"><strong>${r.title}</strong><small>${[fmtDay(r.occurrence, { weekday: "long" }), fmtTime(r.start_time), r.place, r.org_name, r.repeat !== "none" ? t("rep_" + r.repeat) : ""].filter(Boolean).join(" · ")}</small></span>
    ${r.occurrence <= today() ? html`<span class="row">${r.present || r.visitors ? html`<span class="badge ok">${t("presentN", { n: r.present + r.visitors })}</span>` : ""}${r.can_edit ? html`<button type="button" class="soft" data-att>${r.present ? t("editAttendance") : t("takeAttendance")}</button>` : ""}</span>`
      : html`<span class="row"><button type="button" class="ghost" data-cal aria-label="${t("addCalendar")} · ${r.title}">📅 <span class="hide-sm">${t("addCalendar")}</span></button>${r.can_edit ? html`<button type="button" class="ghost" data-edit>${t("edit")}</button>` : ""}</span>`}</li>`;
  setHTML(view, html`
    <section class="card glass stack">
      <div class="row between"><p class="muted" style="margin:0">${t("meetingsHelp")}</p><span class="row">${exportButtons()}${canNew ? html`<button type="button" class="primary" id="new">+ ${t("newMeeting")}</button>` : ""}</span></div>
      <h2>${t("upcoming")}</h2>${upcoming.length ? html`<ul class="list">${(showAll.up ? upcoming : upcoming.slice(0, 6)).map(item)}</ul>${upcoming.length > 6 && !showAll.up ? html`<button type="button" class="ghost" data-more="up">${t("seeAllN", { n: upcoming.length })}</button>` : ""}` : empty(t("noUpcoming"))}
      <h2>${t("recentPast")}</h2>${past.length ? html`<ul class="list">${(showAll.past ? past : past.slice(0, 6)).map(item)}</ul>${past.length > 6 && !showAll.past ? html`<button type="button" class="ghost" data-more="past">${t("seeAllN", { n: past.length })}</button>` : ""}` : empty(t("noPast"))}
    </section>`);
  const nb = $("#new", view); if (nb) nb.addEventListener("click", () => meetingForm(app, list.filter((o) => canHold(app, o)), null, () => render(view, app)));
  $$("[data-att]", view).forEach((b) => b.addEventListener("click", () => { const li = b.closest("li"); attendance(app, rows.find((r) => r.meeting_id === li.dataset.m && r.occurrence === li.dataset.d), () => render(view, app)); }));
  $$("[data-cal]", view).forEach((b) => b.addEventListener("click", async () => { const li = b.closest("li"), r = rows.find((x) => x.meeting_id === li.dataset.m && x.occurrence === li.dataset.d);
    b.disabled = true; await addToCalendar("meeting", r.meeting_id, { title: `${r.title} · ${r.org_name}`, date: r.occurrence, time: r.start_time, place: r.place, notes: r.notes || "", repeat: r.repeat, until: r.until || null }); b.disabled = false; }));
  $$("[data-more]", view).forEach((b) => b.addEventListener("click", () => { showAll[b.dataset.more] = true; render(view, app); }));
  $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => { const li = b.closest("li"); meetingForm(app, list.filter((o) => canHold(app, o)), rows.find((r) => r.meeting_id === li.dataset.m), () => render(view, app)); }));
  wireExport(view, () => ({ title: t("sMeetings"), subtitle: app.orgName(base), columns: [t("date"), t("time"), t("meetingName"), t("hWhere"), t("place"), t("present")],
    rows: rows.map((r) => [r.occurrence, r.start_time ? r.start_time.slice(0, 5) : "", r.title, r.org_name, r.place || "", r.occurrence <= today() ? r.present + r.visitors : ""]) }));
}

function meetingForm(app, list, row, onDone) {
  const r = row || { first_date: today(), repeat: "none", kind: "reunion", organization_id: (list[0] || {}).id };
  const m = modal(row ? t("editMeeting") : t("newMeeting"), html`<form id="mf" class="stack" novalidate>
    ${field(t("meetingName") + " *", html`<input name="title" required minlength="2" maxlength="140" value="${r.title || ""}" placeholder="${t("meetingNamePh")}">`)}
    <div class="grid2">
      ${field(t("hWhere") + " *", html`<select name="organization_id" ${row ? "disabled" : ""}>${options(list.map((o) => [o.id, (o.kind === "church" ? t("churchOf", { name: o.name }) : o.name)]), r.organization_id)}</select>`)}
      ${field(t("meetingKind"), html`<select name="kind">${options(KINDS.map((k) => [k, t("mk_" + k)]), r.kind)}</select>`)}
      ${field(t("firstDate") + " *", html`<input type="date" name="first_date" required value="${r.first_date || r.occurrence}">`)}
      ${field(t("time"), html`<input type="time" name="start_time" value="${r.start_time ? r.start_time.slice(0, 5) : ""}">`)}
      ${field(t("repeats"), html`<select name="repeat">${options(REPEATS.map((k) => [k, t("rep_" + k)]), r.repeat)}</select>`)}
      ${field(t("until"), html`<input type="date" name="until" value="${r.until || ""}">`, t("untilHint"))}
    </div>
    ${field(t("place"), html`<input name="place" maxlength="200" value="${r.place || ""}">`)}
    ${field(t("notes"), html`<textarea name="notes" rows="2">${r.notes || ""}</textarea>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row between">${row ? html`<button type="button" class="danger" id="cancel-m">${t("cancelMeeting")}</button>` : html`<span></span>`}
      <span class="row"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></span></div></form>`);
  const f = $("#mf", m.el), err = $("#err", m.el);
  const sync = () => { f.until.closest(".field").hidden = f.repeat.value === "none"; }; f.repeat.addEventListener("change", sync); sync();
  const cm = $("#cancel-m", m.el);
  if (cm) cm.addEventListener("click", async () => { try { await api.meetingCancel(row.meeting_id); m.close(); toast(t("saved")); onDone(); } catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    try {
      await api.meetingSave({ id: row ? row.meeting_id : null, organization_id: row ? row.organization_id : f.organization_id.value, title: f.title.value.trim(), kind: f.kind.value,
        first_date: f.first_date.value, start_time: f.start_time.value, repeat: f.repeat.value, until: f.until.value, place: f.place.value.trim(), notes: f.notes.value.trim() });
      m.close(); toast(t("saved")); onDone();
    } catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

async function attendance(app, r, onDone) {
  const [people, notes] = await Promise.all([api.meetingPeople(r.meeting_id, r.occurrence), api.meetingNotesGet(r.meeting_id, r.occurrence).catch(() => null)]);
  const m = modal(`${r.title} · ${fmtDay(r.occurrence, { weekday: "long", day: "numeric", month: "long" })}`, html`<form id="af" class="stack" novalidate>
    <div class="row between"><input type="search" id="aq" placeholder="${t("searchPh")}" aria-label="${t("search")}" style="flex:1;min-width:160px"><span class="row"><button type="button" class="ghost" id="all">${t("markAll")}</button><button type="button" class="ghost" id="none">${t("markNone")}</button></span></div>
    <p class="muted small" id="count"></p>
    <div class="check-list" id="pl">${people.length ? people.map((p) => html`<label class="check-row" data-name="${p.name.toLowerCase()}"><input type="checkbox" name="p" value="${p.person_id}" ${p.present ? "checked" : ""}><span>${p.name}</span><small class="muted">${p.church}</small></label>`) : empty(t("noPeopleFor"))}</div>
    <div class="grid2">${field(t("visitorsWord"), html`<input type="number" name="visitors" min="0" max="5000" value="${(notes && notes.visitors) || 0}">`)}</div>
    ${field(t("notes"), html`<textarea name="notes" rows="2">${(notes && notes.notes) || ""}</textarea>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`, { wide: true });
  const f = $("#af", m.el);
  const count = () => { $("#count", m.el).textContent = t("presentOf", { n: $$("[name=p]:checked", f).length, of: people.length }); };
  f.addEventListener("change", count); count();
  $("#aq", m.el).addEventListener("input", (e) => { const q = e.target.value.toLowerCase(); $$(".check-row", f).forEach((l) => { l.hidden = q && !l.dataset.name.includes(q); }); });
  $("#all", m.el).addEventListener("click", () => { $$("[name=p]", f).forEach((c) => { if (!c.closest("label").hidden) c.checked = true; }); count(); });
  $("#none", m.el).addEventListener("click", () => { $$("[name=p]", f).forEach((c) => { c.checked = false; }); count(); });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.meetingAttendanceSet(r.meeting_id, r.occurrence, $$("[name=p]:checked", f).map((c) => c.value), parseInt(f.visitors.value, 10) || 0, f.notes.value.trim()); m.close(); toast(t("saved")); onDone(); }
    catch (x) { btn.disabled = false; $("#err", m.el).textContent = friendlyError(x, t); $("#err", m.el).hidden = false; }
  });
}
