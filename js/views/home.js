// Inicio: what needs attention for the chosen church — pending positions and alerts, this week, notices and
// the latest changes. A society secretary sees her society instead.
import { t, getLang } from "../i18n.js";
const locale = () => (getLang() === "es" ? "es-US" : "en-US");
import { html, raw, setHTML, fmtDateTime } from "../util.js";
import { empty } from "../ui.js";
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

export async function render(view, app) {
  const churchId = app.churchId;
  if (!churchId || app.roles().societyOnly) return societyHome(view, app);
  const canEdit = app.canEdit(churchId);
  const [people, held, sugg, notes, sum, week, days, fsum, recent] = await Promise.all([api.people(churchId), api.directory(null, churchId), api.suggestions(), api.notifications(), api.homeSummary(churchId), api.weekActivity(churchId).catch(() => null),
    api.attendanceDays(churchId, 8).catch(() => []), api.followupSummary(churchId).catch(() => []), api.servicesList(churchId, addDays(today(), -14), today()).catch(() => [])]);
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
  const todo = vacant.length + mySugg.length + missing.length + circ.length + noRoll.length + (fOverdue && app.leadsChurch(churchId) ? 1 : 0);
  const dot = document.getElementById("bell-dot"); if (dot) dot.hidden = !notes.length;
  setHTML(view, html`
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
}
