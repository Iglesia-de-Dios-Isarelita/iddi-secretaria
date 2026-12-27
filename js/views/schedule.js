// Cultos › Programa: who takes part in the coming one to three months. A sociedad (or the church) chooses the period and
// fills one card per date: superintendente, predicador and, when needed, dinámica, refrigerio or another part.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError, addDays } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay, fmtTime } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { TYPES } from "./services.js";

const BIG = [["viernes", 5, "19:00"], ["sabado", 6, "10:00"], ["sabado_tarde", 6, ""]], EXTRA = ["dinamica", "refrigerio", "otro"], WRITE = "__write";
const live = (s) => s === "pendiente" || s === "confirmado";
let st = null;   // the schedule on screen, kept while the person looks at other screens
const memo = { get: (k) => { try { return JSON.parse(localStorage.getItem("iddi.sec.pg." + k)) || {}; } catch (e) { return {}; } }, set: (k, v) => { try { localStorage.setItem("iddi.sec.pg." + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
const nextDay = (wd) => { let d = today(); while (new Date(d + "T12:00:00").getDay() !== wd) d = addDays(d, 1); return d; };
const plusMonths = (iso, n) => { const [y, m, d] = iso.split("-").map(Number), last = new Date(y, m - 1 + n + 1, 0).getDate(), x = new Date(y, m - 1 + n, Math.min(d, last)); return addDays(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`, -1); };
const newPart = (role) => ({ role, label: "", grp: role === "predicador" || role === "superintendente" ? "obrero" : "grey", person: "", name: "" });
const filled = (d) => d.person || d.name;
export const partName = (r) => (r.role === "otro" ? r.role_label || r.label || t("role_otro") : t("role_" + (r.role || "predicador")));

export async function render(view, app) {
  const at = location.hash, mine = app.roles().societyOnly ? app.societyOrgs() : null;
  const churchId = mine ? (app.byId.get(mine[0]) || {}).parent_id : app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const groups = app.societiesOf(churchId).filter((o) => !mine || mine.includes(o.id));
  const owners = [...(mine ? [] : [["", t("pgChurch")]]), ...groups.map((o) => [o.id, o.name])];
  const edit = !!mine || app.canEdit(churchId);
  if (!st || st.church !== churchId || !owners.some(([id]) => id === st.soc)) st = start(app, churchId, owners[0][0]);
  if (!st.rows) { setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`); await load(); if (location.hash !== at) return; }
  draw(view, app, owners, edit);
}

function start(app, church, soc) {
  const o = app.byId.get(soc) || {}, m = memo.get(church + soc), wd = soc ? m.wd ?? 6 : 6;
  return { church, soc, type: soc ? (TYPES.includes(o.subtype) ? o.subtype : "especial") : null, from: soc ? nextDay(wd) : today(), months: m.months || 1, until: "", wd, time: m.time || "",
    big: Object.fromEntries(BIG.map(([k, , h]) => [k, { on: (m.big || {})[k] ? m.big[k].on : true, time: (m.big || {})[k] ? m.big[k].time : h }])), rows: null, cancel: [], dirty: false };
}
const lastDay = () => (st.months === "x" ? st.until || st.from : plusMonths(st.from, Number(st.months)));

async function load() {
  const to = lastDay(), [list, people, days] = await Promise.all([api.dutiesList(st.soc || st.church, st.from, to), st.people || api.dutyPeople(st.church, st.soc).catch(() => []), api.dutyDays(st.church, st.soc, st.from, to).catch(() => [])]);
  st.people = people; st.days = days; st.shown = [st.from, to];
  const kept = st.dirty && st.rows ? st.rows.filter((r) => r.parts.some((d) => d.touched)) : [];   // what was typed and not saved stays
  st.rows = [...kept];
  for (const x of list.filter((d) => (d.society_id || "") === st.soc && d.status !== "cancelado" && d.service_date >= today() && !st.cancel.includes(d.id))) {
    if (st.rows.some((r) => r.parts.some((d) => d.orig && d.orig.id === x.id))) continue;
    const time = (x.service_time || "").slice(0, 5); let r = st.rows.find((y) => y.date === x.service_date && y.type === x.service_type && y.time === time);
    if (!r) st.rows.push(r = { date: x.service_date, time, type: x.service_type, parts: [] });
    r.parts.push({ role: x.role, label: x.role_label || "", grp: x.is_obrero || !st.soc ? "obrero" : "grey", person: x.person_id || "", name: x.person_id ? "" : x.person || "", shown: x.person, orig: { ...x, service_time: time } });
  }
  fillDates();
}
// one card for each service in the period
function fillDates() {
  const [from, to] = st.shown, want = [];
  for (let d = from; d <= to; d = addDays(d, 1)) { const wd = new Date(d + "T12:00:00").getDay();
    if (st.soc) { if (wd === Number(st.wd)) want.push([d, st.time, st.type]); } else BIG.forEach(([k, day]) => { if (day === wd && st.big[k].on) want.push([d, st.big[k].time, k]); }); }
  st.rows = st.rows.filter((r) => r.added || r.parts.some((x) => filled(x) || x.orig));
  want.forEach(([date, time, type]) => { if (!st.rows.some((r) => r.date === date && r.type === type)) st.rows.push({ date, time, type, parts: [] }); });
  st.rows.forEach((r) => { ["predicador", "superintendente"].forEach((k) => { if (!r.parts.some((d) => d.role === k)) r.parts.unshift(newPart(k)); });
    r.parts.sort((a, b) => ["superintendente", "predicador", ...EXTRA].indexOf(a.role) - ["superintendente", "predicador", ...EXTRA].indexOf(b.role)); });
  const ord = (r) => r.date + (r.time || "99") + BIG.findIndex(([k]) => k === r.type); st.rows.sort((a, b) => ord(a).localeCompare(ord(b)));
}
const mins = (h) => (h ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) : null);
/** What stops a person that day at that time, and what else he has at this church. */
export function dayState(days, person, date, time) {
  const mineDay = days.filter((d) => d.person_id === person && d.service_date === date), m = mins(time);
  const far = (d) => { const n = mins(d.service_time); return n !== null && m !== null && Math.abs(n - m) >= 180; };
  const at = mineDay.find((d) => !d.away && !d.same_church && !far(d));
  return { stop: mineDay.some((d) => d.away) ? t("pgAway") : at ? t("pgBusy", { c: at.church }) : "", also: mineDay.filter((d) => d.same_church).map((d) => d.part + (d.service_time ? " " + fmtTime(d.service_time) : "")).join(", ") };
}

function draw(view, app, owners, edit) {
  const [from, to] = st.shown, soc = app.byId.get(st.soc), rows = edit ? st.rows : st.rows.filter((r) => r.parts.some(filled));
  const status = (d) => { const o = d.orig; if (!o || d.touched) return ""; return html`<span class="badge ${o.no_app ? "" : { confirmado: "ok", pendiente: "warn", rechazado: "bad" }[o.status]}">${o.no_app ? t("pgNoted") : t("pr_" + o.status)}</span>${o.status === "rechazado" ? html`<small>${t("pgDeclined", { why: o.answer_note || "—" })}</small>` : ""}`; };
  const select = (r, d, label) => { const list = st.people.filter((p) => p.grp === d.grp), known = !d.person || list.some((p) => p.id === d.person);
    const opt = (p) => { const s = dayState(st.days.filter((x) => !(d.orig && d.person === p.id && x.same_church)), p.id, r.date, r.time); return html`<option value="${p.id}" ${p.id === d.person ? "selected" : ""} ${s.stop && p.id !== d.person ? "disabled" : ""}>${p.name}${p.own ? "" : " · " + p.church}${s.stop ? " — " + s.stop : s.also ? ` (${t("pgAlso", { x: s.also })})` : p.has_app ? "" : ` (${t("pgNoApp")})`}</option>`; };
    return html`<select data-person aria-label="${label}"><option value="">${t("choose")}</option>${known ? "" : html`<option value="${d.person}" selected>${d.shown}</option>`}${list.map(opt)}<option value="${WRITE}" ${d.write || (d.name && !d.person) ? "selected" : ""}>${t("pgWrite")}</option></select>
      ${d.write || (d.name && !d.person) ? html`<input data-name maxlength="120" value="${d.name}" placeholder="${t("pgName")}" aria-label="${t("pgName")}">` : ""}`; };
  const part = (r, d, j) => { const label = partName(d);
    if (!edit) return filled(d) ? html`<li class="pg-part"><span class="pg-role">${label}</span><span class="grow">${d.shown || d.name}</span>${status(d)}</li>` : "";
    return html`<li class="pg-part" data-j="${j}"><span class="pg-role">${d.role === "otro" ? html`<input data-label maxlength="80" value="${d.label}" placeholder="${t("pgFill")}" aria-label="${t("pgWhatPart")}">` : label}</span>
      ${st.soc ? html`<span class="seg pg-seg" role="group" aria-label="${label}"><button type="button" data-grp="obrero" aria-pressed="${d.grp === "obrero"}">${t("pgObrero")}</button><button type="button" data-grp="grey" aria-pressed="${d.grp === "grey"}">${t("pgGrey")}</button></span>` : ""}
      <span class="pg-pick">${select(r, d, label)}${status(d)}</span>${EXTRA.includes(d.role) ? html`<button type="button" class="ghost" data-rmpart aria-label="${t("svRemove", { s: label })}">×</button>` : ""}</li>`; };
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${owners.length > 1 ? html`<label class="inline-field"><span>${t("pgWho")}</span><select id="pg-owner">${options(owners, st.soc)}</select></label>` : html`<h2>${owners[0][1]}</h2>`}<span class="row">${exportButtons()}</span></div>
    <p class="muted small">${t(st.soc ? "pgHelpSoc" : "pgHelpChurch")}</p>
    <div class="pg-ctl">${field(t("pgFrom"), html`<input type="date" id="pg-from" min="${today()}" value="${st.from}">`)}
      ${field(t("pgRange"), html`<select id="pg-months">${options([[1, t("pgM1")], [2, t("pgM2")], [3, t("pgM3")], ["x", t("pgCustom")]], st.months)}</select>`)}
      ${st.months === "x" ? field(t("pgUntil"), html`<input type="date" id="pg-until" min="${st.from}" max="${addDays(st.from, 190)}" value="${st.until}">`) : ""}
      ${st.soc && edit ? html`${field(t("pgDay"), html`<select id="pg-wd">${options([0, 1, 2, 3, 4, 5, 6].map((d) => [d, fmtDay(addDays("2026-11-29", d), { weekday: "long" })]), st.wd)}</select>`)}${field(t("pgHour"), html`<input type="time" id="pg-time" value="${st.time}">`)}` : ""}</div>
    ${!st.soc && edit ? html`<fieldset class="plain"><legend>${t("pgWhich")}</legend><div class="pg-big">${BIG.map(([k]) => html`<span class="pg-svc"><label class="check-inline"><input type="checkbox" data-big="${k}" ${st.big[k].on ? "checked" : ""}> ${t("st2_" + k)}</label><input type="time" data-bigtime="${k}" value="${st.big[k].time}" aria-label="${t("pgHour")} · ${t("st2_" + k)}"></span>`)}</div></fieldset>` : ""}
  </section>
  ${rows.length ? html`<div class="pg-list">${rows.map((r) => { const i = st.rows.indexOf(r); return html`<section class="card glass pg-card" data-i="${i}">
      <div class="row between"><h2>${fmtDay(r.date, { weekday: "long", day: "numeric", month: "long" })}</h2>${edit && !r.parts.some((d) => d.orig) ? html`<button type="button" class="ghost" data-rmrow aria-label="${t("pgRmDate")}">×</button>` : ""}</div>
      <div class="row pg-sub"><small>${st.soc ? soc.name : t("st2_" + r.type)}</small>${edit ? html`<input type="time" data-time value="${r.time}" aria-label="${t("pgHour")}">` : r.time ? html`<small>${fmtTime(r.time)}</small>` : ""}</div>
      <ul class="pg-parts">${r.parts.map((d, j) => part(r, d, j))}</ul>
      ${edit && st.soc ? html`<div class="row wrap" role="group" aria-label="${t("pgAdd")}">${EXTRA.filter((k) => k === "otro" || !r.parts.some((d) => d.role === k)).map((k) => html`<button type="button" class="soft small-btn" data-add="${k}">+ ${t("role_" + k)}</button>`)}</div>` : ""}</section>`; })}</div>` : html`<section class="card glass">${empty(t(edit ? "pgEmpty" : "pgNone"))}</section>`}
  ${edit ? html`<div class="pg-bar glass"><span class="row"><button type="button" class="soft" id="pg-date">+ ${t("pgAddDate")}</button>${st.dirty ? html`<button type="button" class="ghost" id="pg-undo">${t("pgDiscard")}</button>` : ""}</span><span class="row">${st.dirty ? html`<small>${t("pgUnsaved")}</small>` : ""}<button type="button" class="primary" id="pg-save">${t("pgSave")}</button></span></div>` : ""}`);

  const redraw = () => { const y = scrollY; draw(view, app, owners, edit); scrollTo(0, y); };
  const reload = async () => { try { await load(); redraw(); } catch (x) { toast(friendlyError(x, t), "error"); } };
  const touch = (d) => { d.touched = true; if (!st.dirty) { st.dirty = true; } };
  const keep = () => memo.set(st.church + st.soc, { months: st.months === "x" ? 1 : st.months, wd: Number(st.wd), time: st.time, big: st.big });
  const on = (s, ev, fn) => { const e = $(s, view); if (e) e.addEventListener(ev, () => fn(e)); };
  on("#pg-owner", "change", (e) => { const go = () => { st = start(app, st.church, e.value); render(view, app); }; if (!st.dirty || confirmLeave(go, () => { e.value = st.soc; })) go(); });
  on("#pg-from", "change", (e) => { if (!e.value || e.value < today()) return; st.from = e.value; reload(); });
  on("#pg-months", "change", (e) => { st.months = e.value === "x" ? "x" : Number(e.value); if (st.months === "x" && !st.until) st.until = to; keep(); reload(); });
  on("#pg-until", "change", (e) => { if (e.value && e.value >= st.from && e.value <= addDays(st.from, 190)) { st.until = e.value; reload(); } });
  on("#pg-wd", "change", (e) => { st.wd = Number(e.value); keep(); fillDates(); redraw(); });
  on("#pg-time", "change", (e) => { st.time = e.value; keep(); st.rows.forEach((r) => { if (!r.parts.some((d) => d.orig)) r.time = e.value; }); redraw(); });
  $$("[data-big]", view).forEach((e) => e.addEventListener("change", () => { st.big[e.dataset.big].on = e.checked; keep(); fillDates(); redraw(); }));
  $$("[data-bigtime]", view).forEach((e) => e.addEventListener("change", () => { const k = e.dataset.bigtime; st.big[k].time = e.value; keep(); st.rows.forEach((r) => { if (r.type === k && !r.parts.some((d) => d.orig)) r.time = e.value; }); redraw(); }));
  $$(".pg-card", view).forEach((card) => { const r = st.rows[Number(card.dataset.i)], get = (e) => r.parts[Number(e.closest("[data-j]").dataset.j)];
    $$("[data-time]", card).forEach((e) => e.addEventListener("change", () => { r.time = e.value; r.parts.filter(filled).forEach(touch); redraw(); }));
    $$("[data-grp]", card).forEach((b) => b.addEventListener("click", () => { const d = get(b); if (d.grp === b.dataset.grp) return; Object.assign(d, { grp: b.dataset.grp, person: "", name: "", write: false }); if (d.orig) touch(d); redraw(); }));
    $$("[data-person]", card).forEach((e) => e.addEventListener("change", () => { const d = get(e), w = e.value === WRITE, j = e.closest("[data-j]").dataset.j; Object.assign(d, { person: w ? "" : e.value, name: "", write: w }); touch(d); redraw();
      const row = $(`.pg-card[data-i="${card.dataset.i}"] [data-j="${j}"]`, view), f = row && $(w ? "[data-name]" : "[data-person]", row); if (f) f.focus(); }));
    $$("[data-name]", card).forEach((e) => e.addEventListener("input", () => { const d = get(e); d.name = e.value.trim(); touch(d); }));
    $$("[data-label]", card).forEach((e) => e.addEventListener("input", () => { const d = get(e); d.label = e.value.trim(); touch(d); }));
    $$("[data-rmpart]", card).forEach((b) => b.addEventListener("click", () => { const d = get(b); if (d.orig) { st.cancel.push(d.orig.id); st.dirty = true; } r.parts.splice(r.parts.indexOf(d), 1); redraw(); }));
    $$("[data-add]", card).forEach((b) => b.addEventListener("click", () => { r.parts.push(newPart(b.dataset.add)); redraw(); }));
    $$("[data-rmrow]", card).forEach((b) => b.addEventListener("click", () => { st.rows.splice(st.rows.indexOf(r), 1); redraw(); })); });
  on("#pg-date", "click", () => { const m = modal(t("pgAddDate"), html`<form id="pd" class="stack" novalidate><div class="grid2">${field(t("date") + " *", html`<input type="date" name="d" required min="${today()}">`)}${field(t("time"), html`<input type="time" name="h" value="${st.time}">`)}</div>
      ${st.soc ? "" : field(t("serviceType"), html`<select name="k">${options(TYPES.map((k) => [k, t("st2_" + k)]), "especial")}</select>`)}<div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("add")}</button></div></form>`);
    $("#pd", m.el).addEventListener("submit", (e) => { e.preventDefault(); const f = e.target; if (!f.reportValidity()) return; st.rows.push({ date: f.d.value, time: f.h.value, type: st.soc ? st.type : f.k.value, parts: [], added: true }); fillDates(); m.close(); redraw(); }); });
  on("#pg-undo", "click", () => { st = { ...st, rows: null, cancel: [], dirty: false }; render(view, app); });
  on("#pg-save", "click", async (b) => {
    const add = [], cancel = [...st.cancel];
    st.rows.forEach((r) => r.parts.forEach((d) => { const o = d.orig, label = d.role === "otro" ? d.label : "";
      const same = o && (o.person_id || "") === d.person && (d.person || o.person === d.name) && o.service_time === (r.time || "") && (o.role_label || "") === label;
      if (same) return; if (o) cancel.push(o.id); if (filled(d)) add.push({ service_date: r.date, service_time: r.time, service_type: r.type, role: d.role, label, person: d.person, name: d.name }); }));
    if (!add.length && !cancel.length) return toast(t("pgNothing"));
    b.disabled = true;
    try { const res = await api.dutiesSave({ church_id: st.church, society_id: st.soc || null, add, cancel });
      st = { ...st, rows: null, cancel: [], dirty: false }; toast(t("pgSaved")); await render(view, app);
      if (res.skipped.length) modal(t("pgSkipT"), html`<ul class="list">${res.skipped.map((s) => html`<li><span class="who"><strong>${s.name || "—"}</strong><small>${s.date ? fmtDay(s.date) + " · " : ""}${s.role ? t("role_" + s.role) + " · " : ""}${t("pgw_" + s.why)}</small></span></li>`)}</ul>`); }
    catch (x) { b.disabled = false; toast(friendlyError(x, t), "error"); }
  });
  wireExport(view, () => ({ title: t("sProgram") + " · " + (owners.find(([id]) => id === st.soc) || [])[1], subtitle: `${app.churchLabel(st.church)} · ${fmtDay(from)} – ${fmtDay(to)}`, columns: [t("date"), t("time"), t("roleWord"), t("name"), t("statusWord")],
    rows: st.rows.flatMap((r) => r.parts.filter((d) => filled(d) && (!d.orig || live(d.orig.status))).map((d) => [fmtDay(r.date), r.time, partName(d), d.name || (st.people.find((p) => p.id === d.person) || {}).name || d.shown || "", d.orig && !d.touched ? (d.orig.no_app ? t("pgNoted") : t("pr_" + d.orig.status)) : ""])) }));
}
function confirmLeave(go, back) {
  let ok = false; const m = modal(t("pgUnsaved"), html`<div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="button" class="danger" id="pg-leave">${t("pgDiscard")}</button></div>`);
  $("#pg-leave", m.el).addEventListener("click", () => { ok = true; m.close(); go(); }); m.el.addEventListener("close", () => { if (!ok) back(); }); return false;
}
