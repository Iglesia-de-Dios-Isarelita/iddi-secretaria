// Inicio: what needs attention for the chosen church — pending positions and alerts, this week, notices and
// the latest changes. A society secretary sees her society instead.
import { t, getLang } from "../i18n.js";
const locale = () => (getLang() === "es" ? "es-US" : "en-US");
import { html, setHTML, fmtDateTime } from "../util.js";
import { empty } from "../ui.js";
import * as api from "../api.js";
import { historyList } from "./history.js";
import { fmtDay, fmtTime } from "../dates.js";

const dayFmt = () => new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" });
export async function render(view, app) {
  const churchId = app.churchId;
  if (!churchId) {
    const soc = app.societyOrgs()[0];
    const rows = soc ? await api.peopleIn(soc) : [];
    return setHTML(view, html`<section class="grid kpis"><div class="kpi glass"><span>${app.orgName(soc)}</span><strong>${rows.length}</strong><small>${t("membersWord")}</small></div></section>
      <p class="note">${t("societyHomeNote")}</p>`);
  }
  const canEdit = app.canEdit(churchId);
  const [people, held, sugg, notes, sum, week] = await Promise.all([api.people(churchId), api.directory(null, churchId), api.suggestions(), api.notifications(), api.homeSummary(churchId), api.weekActivity(churchId).catch(() => null)]);
  const circ = (await api.circularsInbox(churchId).catch(() => [])).filter((c) => !c.ack_at && !c.withdrawn_at && c.can_ack);
  const active = people.filter((p) => p.status === "active");
  const youth = app.societiesOf(churchId).find((s) => s.subtype === "juvenil");
  const mem = youth ? await api.memberships(active.map((p) => p.id)) : [];
  const youthN = youth ? mem.filter((m) => m.organization_id === youth.id).length : 0;
  const needed = [["encargado", churchId], ["suplente", churchId], ["secretario", churchId], ["tesorero", churchId],
    ...app.societiesOf(churchId).filter((s) => s.kind === "society").flatMap((s) => [["lider", s.id], ["secretario", s.id]])];
  const vacant = needed.filter(([title, org]) => !held.some((h) => h.organization_id === org && h.title === title));
  const mySugg = sugg.filter((s) => s.church_id === churchId);
  const miss = sum.missing || {};
  const missing = [["birth", "missBirth"], ["phone", "missPhone"], ["society", "missSociety"]].filter(([k]) => miss[k] > 0);
  const todo = vacant.length + mySugg.length + missing.length + circ.length;
  const dot = document.getElementById("bell-dot"); if (dot) dot.hidden = !notes.length;
  setHTML(view, html`
    <section class="grid kpis">
      <a class="kpi glass" href="#/personas/miembros"><span>${t("membersWord")}</span><strong>${active.length}</strong><small>${sum.new_members ? t("newThisMonth", { n: sum.new_members }) : t("activeWord")}</small></a>
      <a class="kpi glass" href="#/personas/sociedades"><span>${t("youthWord")}</span><strong>${youthN}</strong><small>Sociedad Juvenil</small></a>
      <a class="kpi glass" href="#/personas/directiva"><span>${t("positionsFilled")}</span><strong>${needed.length - vacant.length}/${needed.length}</strong><small>${vacant.length ? t("vacantN", { n: vacant.length }) : t("allFilled")}</small></a>
      <a class="kpi glass" href="#/inicio" aria-label="${t("noticesWord")}"><span>${t("noticesWord")}</span><strong>${notes.length}</strong><small>${t("recent")}</small></a>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("needsAttention")}${todo ? html` <span class="badge">${todo}</span>` : ""}</h2>
        ${todo ? html`<ul class="list">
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
