// Inicio: what needs attention for the chosen church — pending positions and alerts, this week, notices and
// the latest changes. A society secretary sees her society instead; a zone, country or international officer
// first sees every church under them at a glance, and can switch to the chosen church's Inicio.
import { t, getLang } from "../i18n.js";
const locale = () => (getLang() === "es" ? "es-US" : "en-US");
import { html, raw, setHTML, fmtDateTime, $, $$ } from "../util.js";
import { empty, options } from "../ui.js";
import { reportPlaces } from "./reports.js";
import { exportButtons, wireExport } from "../lists.js";
import * as api from "../api.js";
import { historyList } from "./history.js";
import { fmtDay, fmtTime, today, addDays } from "../dates.js";

const dayFmt = () => new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" });
// a tiny one-series trend line for a KPI card (no axis; the number above it is the reading)
const spark = (vals) => { const w = 120, h = 28, max = Math.max(...vals, 1), min = Math.min(...vals, 0), x = (i) => (i / (vals.length - 1)) * w, y = (v) => h - 2 - ((v - min) / (max - min || 1)) * (h - 4);
  return raw(`<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/></svg>`); };

// A society officer's Inicio: his group's last service, roll call, follow-up and members.
async function societyHome(view, app) {
  const soc = app.societyOrgs()[0];
  if (!soc) return setHTML(view, empty(t("chooseChurchFirst")));
  const [members, svc, fus] = await Promise.all([api.peopleIn(soc).catch(() => []), api.servicesList(soc, addDays(today(), -60), today()).catch(() => []), api.followupsList(soc, true).catch(() => [])]);
  const lastS = svc[0], pend = fus.filter((f) => f.status === "pendiente");
  setHTML(view, html`
    <section class="grid kpis">
      <a class="kpi glass" href="#/personas/sociedades"><span>${app.orgName(soc)}</span><strong>${members.length}</strong><small>${t("membersWord")}</small></a>
      <a class="kpi glass" href="#/cultos/cultos"><span>${t("lastService")}</span><strong>${lastS ? (lastS.roll_taken ? lastS.roll_present + lastS.roll_visitors : lastS.total) : "—"}</strong><small>${lastS ? fmtDay(lastS.service_date, { day: "numeric", month: "short" }) : t("noServicesYet")}</small></a>
      <a class="kpi glass" href="#/cultos/seguimiento"><span>${t("sFollowup")}</span><strong>${pend.length}</strong><small>${t("pendingWord")}</small></a>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("needsAttention")}</h2>
        ${lastS && !lastS.roll_taken ? html`<p class="note">${t("rollPendingFor", { d: fmtDay(lastS.service_date, { weekday: "long", day: "numeric", month: "long" }) })} <a href="#/cultos/cultos">${t("takeRoll")}</a></p>` : ""}
        ${pend.length ? html`<ul class="list">${pend.slice(0, 5).map((f) => html`<li><span class="who"><strong>${f.name}</strong><small>${f.kind === "visita" ? t("firstVisit") : t("absentLast3")}${f.phone ? " · " + f.phone : ""}</small></span><a class="btn soft" href="#/cultos/seguimiento">${t("openWord")}</a></li>`)}</ul>`
          : html`<p class="muted">${t("allCaughtUp")}</p>`}
        <p><a class="btn primary" href="#/cultos/cultos">+ ${t("newService")}</a></p></div>
      <div class="card glass"><h2>${t("membersWord")}</h2>${members.length ? html`<ul class="list">${members.slice(0, 8).map((p) => html`<li><span class="who"><strong>${app.fullName(p)}</strong></span></li>`)}</ul>` : empty(t("noMembers"))}</div>
    </section>`);
}

// ---------- zone, country and international ----------
const MODE_KEY = "iddi.sec.homeMode", REGION_KEY = "iddi.sec.homeRegion";
const store = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } return v; };
const regionsOf = (app) => reportPlaces(app).filter((o) => o.kind !== "church");
const modeBar = (app, mode, regionName) => html`<nav class="pills home-mode" aria-label="${t("homeViews")}">
  <a class="pill" href="#/inicio" data-mode="region" aria-current="${mode === "region" ? "page" : "false"}">${t("homeRegion", { name: regionName })}</a>
  <a class="pill" href="#/inicio" data-mode="church" aria-current="${mode === "church" ? "page" : "false"}">${app.churchId ? app.churchLabel(app.churchId) : t("homeChurch")}</a></nav>`;
const wireMode = (view, app) => $$("[data-mode]", view).forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); store(MODE_KEY, a.dataset.mode); render(view, app); }));
const daysSince = (d) => (d ? Math.floor((Date.parse(today() + "T12:00:00") - Date.parse(d + "T12:00:00")) / 864e5) : null);

async function regionHome(view, app, regions) {
  const at = location.hash;
  let region = store(REGION_KEY); if (!regions.some((o) => o.id === region)) region = regions[0].id;
  const sum = await api.regionSummary(region);
  if (location.hash !== at) return;
  const ch = sum.churches || [], regionName = app.orgName(region);
  const lateChurches = ch.filter((c) => c.last_service == null || daysSince(c.last_service) > 14);
  const circ = ch.filter((c) => c.circ_pending > 0), vac = ch.filter((c) => c.vacant.some((v) => v === "encargado" || v === "secretario"));
  const fu = ch.filter((c) => c.fu_overdue > 0), tr = ch.filter((c) => c.transfers_in > 0);
  const needs = new Set([...lateChurches, ...circ, ...vac, ...fu, ...tr].map((c) => c.id)).size;
  const title = document.getElementById("page-title"); if (title) title.textContent = t("gHome") + " · " + app.orgName(region);
  const members = ch.reduce((a, c) => a + c.members, 0);
  const withAtt = ch.filter((c) => c.avg_att != null), att = withAtt.reduce((a, c) => a + Number(c.avg_att), 0);
  const prevAtt = withAtt.filter((c) => c.avg_prev != null), attPrev = prevAtt.reduce((a, c) => a + Number(c.avg_prev), 0);
  const attDiff = prevAtt.length === withAtt.length && attPrev ? Math.round(((att - attPrev) / attPrev) * 100) : null;
  const vacName = (c) => c.vacant.map((v) => t("pos_" + v)).join(", ");
  const trend = (c) => c.avg_att == null || c.avg_prev == null || Number(c.avg_prev) === 0 ? "" : Number(c.avg_att) > Number(c.avg_prev) ? " ▲" : Number(c.avg_att) < Number(c.avg_prev) ? " ▼" : "";
  // one line per church that needs something, naming everything it needs
  const issues = (c) => [lateChurches.includes(c) ? (c.last_service ? t("noServiceSince", { d: fmtDay(c.last_service, { day: "numeric", month: "long" }) }) : t("noServiceEver")) : "",
    vac.includes(c) ? t("vacantList", { list: vacName(c) }) : "", c.circ_pending ? t("circPendingN", { n: c.circ_pending }) : "",
    c.fu_overdue ? t("fuOverdueN", { n: c.fu_overdue }) : "", c.transfers_in ? t("transfersInN", { n: c.transfers_in }) : ""].filter(Boolean);
  const needList = ch.filter((c) => issues(c).length);
  setHTML(view, html`
    ${modeBar(app, "region", regionName)}
    ${regions.length > 1 ? html`<label class="inline-field"><span>${t("placeWord")}</span><select id="region">${options(regions.map((o) => [o.id, o.name]), region)}</select></label>` : ""}
    <section class="grid kpis">
      <div class="kpi glass"><span>${t("churchesWord")}</span><strong>${ch.length}</strong><small>${regionName}</small></div>
      <div class="kpi glass"><span>${t("membersWord")}</span><strong>${members}</strong><small>${t("activeWord")}</small></div>
      <a class="kpi glass" href="#/informes/tendencias"><span>${t("attendanceKpi")}</span><strong>${withAtt.length ? att : "—"}</strong><small>${t("avgLast60")}${attDiff != null ? ` · ${attDiff >= 0 ? "▲" : "▼"} ${Math.abs(attDiff)}%` : ""}</small></a>
      <div class="kpi glass"><span>${t("needsAttention")}</span><strong>${needs}</strong><small>${t("churchesWordLower")}</small></div>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("needsAttention")}${needs ? html` <span class="badge">${needs}</span>` : ""}</h2>
        ${needList.length ? html`<ul class="list">${needList.map((c) => html`<li><span class="who"><strong>${c.name}</strong><small>${issues(c).join(" · ")}</small></span>
          <button type="button" class="btn soft" data-go="${c.id}" aria-label="${t("openWord")} · ${c.name}">${t("openWord")}</button></li>`)}</ul>` : empty(t("allGood"))}</div>
      <div class="card glass"><h2>${t("circularsSent")}</h2>
        ${sum.circulars.length ? html`<ul class="list">${sum.circulars.map((c) => html`<li><span class="who"><strong>${c.number} · ${c.title}</strong><small>${t("ackedOf", { a: c.acked, t: c.total })}</small>
          <span class="meter" aria-hidden="true"><span style="width:${c.total ? Math.round((c.acked / c.total) * 100) : 0}%"></span></span></span><a class="btn ghost" href="#/correspondencia/circulares">${t("see")}</a></li>`)}</ul>` : empty(t("noCircularsSent"))}
        ${sum.orders.length ? html`<h3 class="sub-h">${t("ordersToShip")} <span class="badge">${sum.orders.length}</span></h3><ul class="list">${sum.orders.slice(0, 5).map((o) => html`<li><span class="who"><strong>${o.number} · ${o.church}</strong><small>${t("ost_" + o.status)} · ${fmtDay(o.created_at.slice(0, 10), { day: "numeric", month: "short" })}</small></span><a class="btn ghost" href="#/correspondencia/literatura">${t("see")}</a></li>`)}</ul>` : ""}</div>
    </section>
    <section class="card glass stack"><div class="row between"><h2>${t("churchesWord")}</h2>${exportButtons()}</div>
      ${ch.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("church")}</th><th class="num">${t("membersWord")}</th><th>${t("lastService")}</th><th class="num">${t("services30")}</th><th class="num">${t("avgAttShort")}</th><th class="num">${t("circNoAck")}</th><th>${t("vacantWord")}</th></tr></thead>
        <tbody>${ch.map((c) => html`<tr class="click" tabindex="0" data-go="${c.id}"><td><strong>${c.name}</strong>${c.parent ? html`<br><small class="muted">${c.parent}</small>` : ""}</td><td class="num">${c.members}</td>
          <td>${c.last_service ? fmtDay(c.last_service, { day: "numeric", month: "short" }) : "—"}${lateChurches.includes(c) ? html` <span class="badge warn">${t("lateWord")}</span>` : ""}</td><td class="num">${c.services_30}</td>
          <td class="num">${c.avg_att ?? "—"}${trend(c)}</td><td class="num">${c.circ_pending || "—"}</td><td>${c.vacant.length ? vacName(c) : "—"}</td></tr>`)}</tbody></table></div>` : empty(t("noChurchesHere"))}
    </section>`);
  wireMode(view, app);
  holidayLine(view, region); obreroLine(view, app, region);
  const sel = $("#region", view); if (sel) sel.addEventListener("change", () => { store(REGION_KEY, sel.value); render(view, app); });
  const go = (id) => { store(MODE_KEY, "church"); app.setChurch(id); };
  $$("[data-go]", view).forEach((el) => { el.addEventListener("click", () => go(el.dataset.go)); if (el.tagName === "TR") el.addEventListener("keydown", (e) => { if (e.key === "Enter") go(el.dataset.go); }); });
  wireExport(view, () => ({ title: t("churchesWord") + " · " + regionName, subtitle: fmtDay(today(), { day: "numeric", month: "long", year: "numeric" }),
    columns: [t("church"), t("membersWord"), t("lastService"), t("services30"), t("avgAttShort"), t("circNoAck"), t("vacantWord")],
    rows: ch.map((c) => [c.name, c.members, c.last_service || "", c.services_30, c.avg_att ?? "", c.circ_pending, vacName(c)]) }));
}

export async function render(view, app) {
  if (app.roles().itOnly) { location.replace("#/ajustes/accesos"); return; } // Soporte IT works only in Accesos and Estructura
  const churchId = app.churchId;
  const regions = app.roles().societyOnly ? [] : regionsOf(app);
  if (regions.length && (store(MODE_KEY) !== "church" || !churchId)) {
    try { return await regionHome(view, app, regions); } catch (e) { if (!churchId) throw e; } // summary not available: show the church's Inicio
  }
  if (!churchId || app.roles().societyOnly) return societyHome(view, app);
  const canEdit = app.canEdit(churchId);
  const [people, held, sugg, notes, sum, week, days, fsum, recent, obPend] = await Promise.all([api.people(churchId), api.directory(null, churchId), api.suggestions(), api.notifications(), api.homeSummary(churchId), api.weekActivity(churchId).catch(() => null),
    api.attendanceDays(churchId, 8).catch(() => []), api.followupSummary(churchId).catch(() => []), api.servicesList(churchId, addDays(today(), -14), today()).catch(() => []), canEdit ? api.obreroPending(churchId).catch(() => []) : []]);
  const noRoll = recent.filter((s) => !s.roll_taken && s.can_edit).slice(0, 2);
  const fPending = fsum.reduce((a, x) => a + x.pending, 0), fOverdue = fsum.reduce((a, x) => a + x.overdue, 0);
  const last = days.at(-1), lastN = last ? (last.counted || last.in_rolls + last.visitors) : 0;
  const prev = days.slice(0, -1).map((d) => d.counted || d.in_rolls + d.visitors).filter(Boolean);
  const avg = prev.length ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : 0;
  const diff = avg && lastN ? Math.round(((lastN - avg) / avg) * 100) : null;
  const circ = (await api.circularsInbox(churchId).catch(() => [])).filter((c) => !c.ack_at && !c.withdrawn_at && c.can_ack);
  const active = people.filter((p) => p.status === "active");
  const youth = app.societiesOf(churchId).find((s) => s.subtype === "juvenil");
  const mem = youth ? await api.memberships(active.map((p) => p.id)) : [];
  const youthN = youth ? mem.filter((m) => m.organization_id === youth.id).length : 0;
  const needed = [["encargado", churchId], ["suplente", churchId], ["secretario", churchId], ["tesorero", churchId],
    ...app.societiesOf(churchId).filter((s) => s.kind === "society").flatMap((s) => [["encargado", s.id], ["secretario", s.id]])];
  const vacant = needed.filter(([title, org]) => !held.some((h) => h.organization_id === org && (h.title === title || (title === "encargado" && h.title === "lider" && org !== churchId))));
  const mySugg = sugg.filter((s) => s.church_id === churchId);
  const miss = sum.missing || {};
  const missing = [["birth", "missBirth"], ["phone", "missPhone"], ["society", "missSociety"]].filter(([k]) => miss[k] > 0);
  const todo = vacant.length + mySugg.length + missing.length + circ.length + noRoll.length + (fOverdue && app.leadsChurch(churchId) ? 1 : 0) + (obPend.length ? 1 : 0);
  const dot = document.getElementById("bell-dot"); if (dot) dot.hidden = !notes.length;
  setHTML(view, html`
    ${regions.length ? modeBar(app, "church", app.orgName(regions.find((o) => o.id === store(REGION_KEY)) ? store(REGION_KEY) : regions[0].id)) : ""}
    <section class="grid kpis">
      <a class="kpi glass" href="#/personas/miembros"><span>${t("membersWord")}</span><strong>${active.length}</strong><small>${sum.new_members ? t("newThisMonth", { n: sum.new_members }) : t("activeWord")}</small></a>
      <a class="kpi glass" href="#/informes/tendencias"><span>${t("attendanceKpi")}</span><strong>${lastN || "—"}</strong><small>${last ? fmtDay(last.day, { day: "numeric", month: "short" }) + (diff != null ? ` · ${diff >= 0 ? "▲" : "▼"} ${Math.abs(diff)}% ${t("vsAverage")}` : "") : t("noRollsYet")}</small>${days.length > 1 ? spark(days.map((d) => d.counted || d.in_rolls + d.visitors)) : ""}</a>
      <a class="kpi glass" href="#/personas/directiva"><span>${t("positionsFilled")}</span><strong>${needed.length - vacant.length}/${needed.length}</strong><small>${vacant.length ? t("vacantN", { n: vacant.length }) : t("allFilled")}</small></a>
      <a class="kpi glass" href="#/cultos/seguimiento"><span>${t("sFollowup")}</span><strong>${fPending}</strong><small>${fOverdue ? t("overdueN", { n: fOverdue }) : t("pendingWord")}</small></a>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("needsAttention")}${todo ? html` <span class="badge">${todo}</span>` : ""}</h2>
        ${todo ? html`<ul class="list">
          ${noRoll.map((x) => html`<li><span class="who"><strong>${t("rollPending")}</strong><small>${fmtDay(x.service_date, { weekday: "long", day: "numeric", month: "long" })} · ${x.society || t("st2_" + x.service_type)}</small></span><a class="btn soft" href="#/cultos/cultos">${t("takeRoll")}</a></li>`)}
          ${fOverdue && app.leadsChurch(churchId) ? html`<li><span class="who"><strong>${t("followupOverdueTitle", { n: fOverdue })}</strong><small>${t("followupOverdueSub")}</small></span><a class="btn soft" href="#/cultos/seguimiento">${t("openWord")}</a></li>` : ""}
          ${circ.slice(0, 3).map((c) => html`<li><span class="who"><strong>${t("circularToAck", { n: c.number })}</strong><small>${c.title} · ${c.org_name}</small></span><a class="btn soft" href="#/correspondencia/circulares">${t("openWord")}</a></li>`)}
          ${vacant.slice(0, 6).map(([title, org]) => html`<li><span class="who"><strong>${t("vacantPos", { pos: t("pos_" + title) })}</strong><small>${app.orgName(org)}</small></span>${app.canAppointBoard() ? html`<a class="btn soft" href="#/personas/directiva">${t("assign")}</a>` : ""}</li>`)}
          ${vacant.length > 6 ? html`<li><span class="muted small">${t("andMore", { n: vacant.length - 6 })}</span><a class="btn ghost" href="#/personas/directiva">${t("seeAll")}</a></li>` : ""}
          ${mySugg.map((s) => html`<li><span class="who"><strong>${s.person_name} · ${s.age}</strong><small>${s.reason}</small></span><a class="btn soft" href="#/personas/miembros/${s.person_id}">${t("review")}</a></li>`)}
          ${obPend.length ? html`<li id="ob-todo"><span class="who"><strong>${t("obPendLine", { n: obPend.length })}</strong><small>${t("missHelp")}</small></span><a class="btn soft" href="#/obreros/directorio-obreros">${t("complete")}</a></li>` : ""}
          ${missing.map(([k, key]) => html`<li><span class="who"><strong>${t(key, { n: miss[k] })}</strong><small>${t("missHelp")}</small></span>${canEdit ? html`<a class="btn soft" href="#/personas/miembros?falta=${k}">${t("complete")}</a>` : ""}</li>`)}
        </ul>` : empty(t("allGood"))}</div>
      <div class="card glass"><h2>${t("thisWeek")}</h2>
        ${sum.birthdays.length ? html`<ul class="list">${sum.birthdays.map((b) => html`<li><span class="who"><strong>🎂 ${b.name}</strong><small>${dayFmt().format(new Date(b.date + "T12:00:00"))} · ${t("turnsAge", { n: b.age })}</small></span><a class="btn ghost" href="#/personas/miembros/${b.id}">${t("see")}</a></li>`)}</ul>` : html`<p class="muted">${t("noBirthdays")}</p>`}
        ${week && week.meetings.length ? html`<h3 class="sub-h">${t("sMeetings")}</h3><ul class="list">${week.meetings.map((x) => html`<li><span class="who"><strong>${x.title}</strong><small>${fmtDay(x.date, { weekday: "long", day: "numeric", month: "long" })}${x.time ? " · " + fmtTime(x.time) : ""} · ${x.org}</small></span><a class="btn ghost" href="#/cultos/reuniones">${t("see")}</a></li>`)}</ul>` : ""}
        ${week && week.last_service ? html`<h3 class="sub-h">${t("lastService")}</h3><p><strong>${week.last_service.title || t("noTitle")}</strong> · ${week.last_service.preacher || ""}<br><small class="muted">${fmtDay(week.last_service.date, { weekday: "long", day: "numeric", month: "long" })} · ${t("presentN", { n: week.last_service.total })}</small></p>`
          : canEdit ? html`<a class="btn soft" href="#/cultos/cultos">+ ${t("newService")}</a>` : ""}</div>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("noticesWord")}</h2>
        ${notes.length ? html`<ul class="list">${notes.map((n) => html`<li><span class="who"><strong>${n.title}</strong><small>${n.body || ""}</small></span><span class="muted small">${fmtDateTime(n.created_at)}</span></li>`)}</ul>` : empty(t("noNotices"))}</div>
      <div class="card glass"><h2>${t("recentChanges")}</h2>
        ${historyList(sum.recent || [])}
        <a class="btn ghost" href="#/informes/historial">${t("seeHistory")}</a></div>
    </section>`);
  if (regions.length) wireMode(view, app);
  const ot = $("#ob-todo a", view); if (ot) ot.addEventListener("click", () => { app.obScope = churchId; });
  if (canEdit) holidayLine(view, churchId);
}

// a holiday board that is open shows a line on Inicio (Cultos › Fiestas)
const holidayLine = (view, org) => import("./holidays.js").then((m) => m.banner(view, org)).catch(() => {});

// obreros whose jerarquía or date still has to be confirmed (Obreros › Directorio)
async function obreroLine(view, app, org) {
  const at = location.hash, n = (await api.obreroPending(org).catch(() => [])).filter((p) => p.can_edit).length;
  if (!n || location.hash !== at || $("#ob-line", view)) return;
  const p = document.createElement("p"); p.className = "note"; p.id = "ob-line";
  setHTML(p, html`<strong>${t("obPendLine", { n })}</strong> <a href="#/obreros/directorio-obreros">${t("complete")}</a>`);
  p.querySelector("a").addEventListener("click", () => { app.obScope = org; });
  const kpis = $(".kpis", view); if (kpis) kpis.after(p);
}
