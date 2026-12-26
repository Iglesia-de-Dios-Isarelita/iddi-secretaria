// Cultos › Fiestas: the national (or international) administration names its main holidays and their dates.
// 90 days before each one the board opens: every obrero who preaches, with each day of the holiday free, taken or away,
// so churches can see who is still available and ask early. A request goes to the zone (or, where a country has no
// zone officers, to the national level) through Pedir a Obrero; the obrero accepts in his Agenda. Nobody is booked twice.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { RANKS, rankLabel, scopeOf, scopePicker } from "./ob-common.js";

const plain = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// the church's three fiestas; the database accepts no others
export const FEASTS = ["Pascua", "Pentecostés", "Cabañas"];
const feast = (n) => t({ Pascua: "feastPascua", "Pentecostés": "feastPentecostes", "Cabañas": "feastCabanas" }[n]);
const range = (h) => `${fmtDay(h.start_date, { day: "numeric", month: "long" })} – ${fmtDay(h.end_date, { day: "numeric", month: "long", year: "numeric" })}`;

export async function render(view, app) {
  pickFromBanner(app);
  const at = location.hash, org = scopeOf(app);
  const list = await api.holidays(org);
  if (location.hash !== at) return;
  const countries = app.orgs.filter((o) => ["national", "international"].includes(o.kind) && o.managed);
  if (!app.holidayId || !list.some((h) => h.id === app.holidayId)) app.holidayId = (list.find((h) => h.is_open && h.end_date >= today()) || list.find((h) => h.end_date >= today()) || {}).id;
  const cur = list.find((h) => h.id === app.holidayId);
  const tab = (h) => html`<button type="button" class="chip ${h.id === app.holidayId ? "on" : ""}" data-h="${h.id}" aria-pressed="${h.id === app.holidayId}">
    <strong>${feast(h.name)}</strong> <small>${fmtDay(h.start_date, { day: "numeric", month: "short" })}${h.active ? "" : " · " + t("hoHiddenWord")}</small></button>`;
  const picker = scopePicker(app, () => render(view, app));
  setHTML(view, html`<section class="card glass stack">
    ${picker.s || countries.length ? html`<div class="row between wrap">${picker}
      ${countries.length ? html`<button type="button" class="primary" id="h-new">+ ${t("hoAdd")}</button>` : ""}</div>` : ""}
    <p class="muted small">${t("hoHelp")}</p>
    ${list.length ? html`<div class="row wrap" role="group" aria-label="${t("sHolidays")}">${list.map(tab)}</div>` : empty(countries.length ? t("hoNoneNat") : t("hoNone"))}
  </section><div id="h-body"></div>`);
  const again = () => render(view, app);
  const nb = $("#h-new", view); if (nb) nb.addEventListener("click", () => editForm(null, countries, again));
  $$("[data-h]", view).forEach((b) => b.addEventListener("click", () => { app.holidayId = b.dataset.h; again(); }));
  if (cur) await board($("#h-body", view), app, cur, org, countries, again);
}

async function board(box, app, h, org, countries, again) {
  const head = html`<div class="row between wrap"><div><h2>${feast(h.name)}</h2><p class="muted small">${range(h)}${h.country ? " · " + h.country : ""}</p>
      ${h.note ? html`<p class="small">${h.note}</p>` : ""}</div>
    <div class="row wrap">${h.asked ? html`<span class="badge info">${t("hoAsked", { n: h.asked, b: h.booked })}</span>` : ""}
      ${h.can_edit ? html`<button type="button" class="ghost" id="h-edit">${t("edit")}</button>` : ""}</div></div>`;
  const wire = () => { const e = $("#h-edit", box); if (e) e.addEventListener("click", () => editForm(h, countries, again)); };
  if (!h.is_open && !h.can_edit) {
    setHTML(box, html`<section class="card glass stack">${head}<p class="note">${t("hoOpensOn", { d: fmtDay(h.opens_on, { day: "numeric", month: "long", year: "numeric" }), n: h.opens_days })}</p></section>`);
    return wire();
  }
  let rows; try { rows = await api.holidayBoard(h.id, org); } catch (x) { setHTML(box, html`<section class="card glass stack">${head}<p class="error-box">${friendlyError(x, t)}</p></section>`); return wire(); }
  const days = rows.length ? rows[0].days.map((d) => d.day) : [];
  const churches = app.churches().filter((c) => app.canEdit(c.id));
  const canAsk = h.is_open && h.end_date >= today() && churches.length > 0;
  setHTML(box, html`<section class="card glass stack">${head}
    ${!h.is_open ? html`<p class="note">${t("hoNotOpenYet", { d: fmtDay(h.opens_on, { day: "numeric", month: "long" }) })}</p>` : ""}
    <div class="filters">${field(t("search"), html`<input type="search" id="hb-q" placeholder="${t("name")}">`)}
      ${field(t("obScope"), html`<select id="hb-near">${options([[0, t("aoZone")], [1, t("aoCountry")]], rows.some((r) => r.near === 0) ? 0 : 1)}</select>`)}
      ${field(t("aoMin"), html`<select id="hb-rank">${options(RANKS.map((r) => [r, rankLabel(r)]), "", t("aoAny"))}</select>`)}
      <label class="check"><input type="checkbox" id="hb-free"> ${t("hoOnlyFree")}</label></div>
    <p class="small row wrap" aria-hidden="true"><span class="hb-key free"></span>${t("hoFree")} <span class="hb-key taken"></span>${t("hoTaken")} <span class="hb-key away"></span>${t("hoAway")}</p>
    <div class="table-wrap"><table class="hb"><caption class="sr-only">${t("hoBoardCaption", { name: feast(h.name) })}</caption>
      <thead><tr><th scope="col">${t("obreroWord")}</th>${days.map((d) => html`<th scope="col" class="hb-day">${fmtDay(d, { weekday: "short" })}<br>${fmtDay(d, { day: "numeric", month: "short" })}</th>`)}<th scope="col">${t("hoFreeDays")}</th></tr></thead>
      <tbody id="hb-rows"></tbody></table></div>
    ${canAsk ? html`<p class="muted small">${t("hoClickHelp")}</p>` : ""}</section>`);
  wire();
  const body = $("#hb-rows", box);
  const draw = () => {
    const q = plain($("#hb-q", box).value), near = Number($("#hb-near", box).value), rank = $("#hb-rank", box).value, free = $("#hb-free", box).checked;
    const show = rows.filter((r) => r.near <= near && plain(`${r.name} ${r.church}`).includes(q) && (!rank || RANKS.indexOf(r.rank) >= RANKS.indexOf(rank)) && (!free || r.free_days > 0));
    setHTML(body, show.length ? html`${show.map((r) => html`<tr><th scope="row"><span class="who"><strong>${r.name}</strong><small>${rankLabel(r.rank)} · ${r.church}${r.near ? " · " + (r.zone || "") : ""}</small></span></th>
      ${r.days.map((d) => {
        const label = `${r.name} · ${fmtDay(d.day, { weekday: "long", day: "numeric", month: "long" })} · ${t("ho_" + d.state)}${d.at ? " (" + d.at + ")" : ""}`;
        return d.state === "free" && canAsk && d.day >= today()
          ? html`<td class="hb-cell free"><button type="button" data-p="${r.person_id}" data-d="${d.day}" aria-label="${t("hoAskFor", { who: label })}" title="${label}">${t("hoFreeShort")}</button></td>`
          : html`<td class="hb-cell ${d.state}" title="${label}"><span class="sr-only">${label}</span><span aria-hidden="true">${d.state === "free" ? t("hoFreeShort") : d.state === "away" ? "—" : d.at || "●"}</span></td>`; })}
      <td><strong>${r.free_days}</strong>/${r.days.length}</td></tr>`)}` : html`<tr><td colspan="${days.length + 2}">${t("aoNobody")}</td></tr>`);
    $$("[data-p]", body).forEach((b) => b.addEventListener("click", () => askForm(h, rows.find((r) => r.person_id === b.dataset.p), b.dataset.d, churches, app, again)));
  };
  ["#hb-q", "#hb-near", "#hb-rank", "#hb-free"].forEach((s) => $(s, box).addEventListener(s === "#hb-q" ? "input" : "change", draw));
  draw();
}

function askForm(h, who, day, churches, app, done) {
  const church = churches.some((c) => c.id === app.churchId) ? app.churchId : churches[0].id;
  const m = modal(t("hoAskTitle"), html`<form id="ha-f" class="stack" novalidate>
    <p><strong>${who.name}</strong> · ${rankLabel(who.rank)} · ${who.church}</p>
    <p class="note">${t("hoAskNote")}</p>
    ${churches.length > 1 ? field(t("churchWord"), html`<select name="church">${options(churches.map((c) => [c.id, c.name]), church)}</select>`) : ""}
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="date" required min="${h.start_date > today() ? h.start_date : today()}" max="${h.end_date}" value="${day}">`)}${field(t("time"), html`<input type="time" name="time">`)}</div>
    ${field(t("notes"), html`<textarea name="note" rows="2" maxlength="400" placeholder="${t("preachNotePh")}"></textarea>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("sendRequest")}</button></div></form>`);
  const f = $("#ha-f", m.el), err = $("#err", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.holidayRequest({ holiday_id: h.id, church_id: f.church ? f.church.value : church, service_date: f.date.value, service_time: f.time.value, preferred_person: who.person_id, note: f.note.value.trim() });
      m.close(); toast(t("aoAsked")); done(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

function editForm(h, countries, done) {
  const m = modal(h ? t("hoEdit") : t("hoAdd"), html`<form id="he-f" class="stack" novalidate>
    ${!h && countries.length > 1 ? field(t("countryWord"), html`<select name="org">${options(countries.map((c) => [c.id, c.name]), countries[0].id)}</select>`) : ""}
    ${field(t("hoName") + " *", html`<select name="name" required>${options(FEASTS.map((x) => [x, feast(x)]), h ? h.name : "", h ? undefined : t("hoChoose"))}</select>`)}
    <div class="grid2">${field(t("hoFrom") + " *", html`<input type="date" name="from" required value="${h ? h.start_date : ""}">`)}${field(t("hoTo") + " *", html`<input type="date" name="to" required value="${h ? h.end_date : ""}">`)}</div>
    ${field(t("hoOpens"), html`<input type="number" name="opens" min="14" max="180" value="${h ? h.opens_days : 90}">`, t("hoOpensHint"))}
    ${field(t("notes"), html`<textarea name="note" rows="2" maxlength="500">${h && h.note ? h.note : ""}</textarea>`)}
    ${h ? html`<label class="check"><input type="checkbox" name="active" ${h.active ? "checked" : ""}> ${t("hoShown")}</label>` : ""}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  const f = $("#he-f", m.el), err = $("#err", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.holidaySave({ id: h ? h.id : null, organization_id: h ? h.organization_id : f.org ? f.org.value : countries[0].id, name: f.elements.name.value,
        start_date: f.from.value, end_date: f.to.value, opens_days: f.opens.value, note: f.note.value.trim(), active: h ? f.active.checked : true });
      m.close(); toast(t("saved")); done(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

/** Inicio: a line for each holiday whose board is open, so churches see it early. */
export async function banner(view, org) {
  if (!org) return;
  let list; try { list = await api.holidays(org); } catch (e) { return; }
  const open = list.filter((h) => h.active && h.is_open && h.end_date >= today());
  if (!open.length || !view.isConnected) return;
  const node = document.createElement("section");
  node.className = "card glass hb-banner";
  setHTML(node, html`${open.map((h) => html`<a class="row between wrap" href="#/cultos/fiestas" data-holiday="${h.id}">
    <span><strong>${feast(h.name)}</strong> · ${h.days_left > 0 ? t("hoInDays", { n: h.days_left }) : t("hoNow")}<br><small class="muted">${range(h)} · ${t("hoBannerHelp")}</small></span>
    <span class="badge info">${t("hoSeeBoard")}</span></a>`)}`);
  $$("[data-holiday]", node).forEach((a) => a.addEventListener("click", () => { window.__holidayPick = a.dataset.holiday; }));
  const kpis = $(".grid.kpis", view);
  if (kpis) kpis.before(node); else view.prepend(node);
}

// keep the "Ver tablero" choice from Inicio
export const pickFromBanner = (app) => { if (window.__holidayPick) { app.holidayId = window.__holidayPick; window.__holidayPick = null; } };
