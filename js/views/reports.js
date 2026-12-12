// Informes › Tendencias and Estadísticas: read-only figures for the place chosen (a church, a zone, a country).
// Charts are single-series (one axis each) with a table beside them; topics are shown as a table, so no colour
// carries meaning on its own.
import { t } from "../i18n.js";
import { html, raw, setHTML, $, $$ } from "../util.js";
import { options, empty } from "../ui.js";
import * as api from "../api.js";
import { today, addDays, monthStart, addMonths, fmtDay, fmtMonth } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { TOPICS } from "./services.js";

const KINDS = { international: 0, national: 1, zone: 2, church: 3 };
/** Places this person may report on, highest first. */
export const reportPlaces = (app) => app.orgs.filter((o) => (o.managed || o.readable) && o.kind in KINDS).sort((a, b) => KINDS[a.kind] - KINDS[b.kind] || a.name.localeCompare(b.name));
let place = null, months = 12, period = "year", custom = { from: "", to: "" };

function pickPlace(app) {
  const list = reportPlaces(app);
  if (!place || !list.some((o) => o.id === place)) place = (list[0] || {}).id || null;
  return list;
}
const placeSel = (list) => list.length > 1 ? html`<label class="inline-field"><span>${t("placeWord")}</span><select id="place">${options(list.map((o) => [o.id, (o.kind === "church" ? "" : "▸ ") + o.name]), place)}</select></label>` : "";

// ---------- small SVG charts ----------
const W = 520, H = 220, PAD = { l: 40, r: 12, t: 16, b: 30 };
function niceMax(v) { if (v <= 5) return 5; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
function axes(max, labels, x) {
  const ys = [0, max / 2, max];
  return ys.map((v) => { const y = PAD.t + (H - PAD.t - PAD.b) * (1 - v / max); return `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y}" y2="${y}"/><text class="tick" x="${PAD.l - 6}" y="${y + 4}" text-anchor="end">${Math.round(v)}</text>`; }).join("")
    + labels.map((l, i) => (labels.length <= 12 || i % 2 === 0) ? `<text class="tick" x="${x(i)}" y="${H - 8}" text-anchor="middle">${l}</text>` : "").join("");
}
function lineChart(values, labels, label, fmt = (v) => v) {
  const max = niceMax(Math.max(1, ...values)), n = values.length, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const x = (i) => PAD.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1)), y = (v) => PAD.t + ih * (1 - v / max);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${axes(max, labels, x)}
    <polyline class="ln" points="${pts}"/>${values.map((v, i) => `<g class="pt" tabindex="0"><circle class="hit" cx="${x(i)}" cy="${y(v)}" r="14"/><circle class="dot" cx="${x(i)}" cy="${y(v)}" r="4.5"/><title>${labels[i]}: ${fmt(v)}</title></g>`).join("")}</svg>`);
}
function barChart(values, labels, label) {
  const max = niceMax(Math.max(1, ...values)), n = values.length, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b, slot = iw / n, bw = Math.min(28, slot - 2);
  const x = (i) => PAD.l + slot * i + slot / 2, base = PAD.t + ih;
  return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${axes(max, labels, x)}${values.map((v, i) => {
    const h = ih * (v / max), x0 = x(i) - bw / 2, r = Math.min(4, h, bw / 2);
    const d = h > 0 ? `M${x0},${base} V${base - h + r} Q${x0},${base - h} ${x0 + r},${base - h} H${x0 + bw - r} Q${x0 + bw},${base - h} ${x0 + bw},${base - h + r} V${base} Z` : "";
    return `<g class="bar" tabindex="0"><rect class="hit" x="${x(i) - slot / 2}" y="${PAD.t}" width="${slot}" height="${ih}"/>${d ? `<path class="bf" d="${d}"/>` : ""}<title>${labels[i]}: ${v}</title></g>`; }).join("")}</svg>`);
}

// ---------- Tendencias ----------
export async function renderTrends(view, app) {
  const at = location.hash;
  const list = pickPlace(app);
  if (!place) return setHTML(view, empty(t("noReportPlace")));
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const [rows, topics] = await Promise.all([api.reportTrends(place, months), api.reportTopics(place, Math.min(months, 12))]);
  if (location.hash !== at) return;
  const labels = rows.map((r) => fmtDay(r.month, { month: "short" }) + (months > 12 ? " " + String(r.month).slice(2, 4) : ""));
  const tot = (k) => rows.reduce((s, r) => s + r[k], 0);
  const withServices = rows.filter((r) => r.services);
  const avg = withServices.length ? Math.round(withServices.reduce((s, r) => s + r.avg_attendance, 0) / withServices.length) : 0;
  const lastTwo = withServices.slice(-2);
  const change = lastTwo.length === 2 && lastTwo[0].avg_attendance ? Math.round(((lastTwo[1].avg_attendance - lastTwo[0].avg_attendance) / lastTwo[0].avg_attendance) * 100) : null;
  const topicTotals = TOPICS.map((k) => [k, tot(k)]);
  const isChurch = (app.byId.get(place) || {}).kind === "church";
  const gapMonths = Math.min(months, 12);
  setHTML(view, html`
    <section class="card glass stack">
      <div class="row between wrap">${placeSel(list)}<span class="row"><label class="inline-field"><span>${t("periodWord")}</span><select id="months">${options([[6, t("lastNMonths", { n: 6 })], [12, t("lastNMonths", { n: 12 })], [24, t("lastNMonths", { n: 24 })]], months)}</select></label>${exportButtons()}</span></div>
      <div class="grid kpis">
        <div class="kpi glass"><span>${t("servicesWord")}</span><strong>${tot("services")}</strong><small>${t("lastNMonths", { n: months })}</small></div>
        <div class="kpi glass"><span>${t("avgAttendance")}</span><strong>${avg}</strong><small>${change == null ? t("perService") : html`${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% ${t("vsPrevMonth")}`}</small></div>
        <div class="kpi glass"><span>${t("baptisms")}</span><strong>${tot("baptisms")}</strong><small>${t("newMembersN", { n: tot("new_members") })}</small></div>
        <div class="kpi glass"><span>${t("visitorsWord")}</span><strong>${tot("visitors")}</strong><small>${t("inServices")}</small></div>
      </div>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("avgAttendanceByMonth")}</h2>${withServices.length ? lineChart(rows.map((r) => r.avg_attendance), labels, t("avgAttendanceByMonth")) : empty(t("noServicesYet"))}</div>
      <div class="card glass"><h2>${t("servicesByMonth")}</h2>${barChart(rows.map((r) => r.services), labels, t("servicesByMonth"))}</div>
    </section>
    <section class="card glass stack"><h2>${t("topicsTitle")}</h2>
      <p class="muted small">${t("topicsHelp")}</p>
      <div class="topic-totals">${topicTotals.map(([k, n]) => html`<div class="tt"><span>${t("topic_" + k)}</span><strong>${n}</strong><meter min="0" max="${Math.max(1, tot("services"))}" value="${n}" aria-label="${t("topic_" + k)}"></meter></div>`)}
        <div class="tt"><span>${t("noTopic")}</span><strong>${tot("sin_tema")}</strong></div></div>
      <h3 class="sub-h">${isChurch ? t("gapsChurch", { n: gapMonths }) : t("gapsByChurch", { n: gapMonths })}</h3>
      ${topics.length ? html`<div class="table-wrap"><table class="gap-table"><thead><tr><th>${t("churchWord")}</th>${isChurch ? "" : html`<th>${t("zoneWord")}</th>`}<th class="num">${t("servicesWord")}</th>${TOPICS.map((k) => html`<th class="num">${t("topic_" + k)}</th>`)}</tr></thead>
        <tbody>${topics.map((r) => html`<tr><td>${r.church}</td>${isChurch ? "" : html`<td>${r.zone || ""}</td>`}<td class="num">${r.services}</td>${TOPICS.map((k) => html`<td class="num">${r[k] ? r[k]
          : r.services ? html`<span class="badge warn" title="${r["last_" + k] ? t("lastPreached", { d: fmtDay(r["last_" + k], { day: "numeric", month: "short", year: "numeric" }) }) : t("neverPreached")}">⚠ 0</span>` : "—"}</td>`)}</tr>`)}</tbody></table></div>
        <p class="muted small">${t("gapLegend")}</p>` : empty(t("noChurches"))}
    </section>`);
  $("#months", view).addEventListener("change", (e) => { months = +e.target.value; renderTrends(view, app); });
  const ps = $("#place", view); if (ps) ps.addEventListener("change", () => { place = ps.value; renderTrends(view, app); });
  wireExport(view, () => ({ title: t("sTrends"), subtitle: app.orgName(place) + " · " + t("lastNMonths", { n: months }),
    columns: [t("monthWord"), t("servicesWord"), t("avgAttendance"), t("visitorsWord"), t("baptisms"), t("newMembersCol"), ...TOPICS.map((k) => t("topic_" + k)), t("noTopic")],
    rows: rows.map((r) => [String(r.month).slice(0, 7), r.services, r.avg_attendance, r.visitors, r.baptisms, r.new_members, ...TOPICS.map((k) => r[k]), r.sin_tema]) }));
}

// ---------- Estadísticas ----------
function range() {
  const td = today(), m0 = monthStart(td);
  switch (period) {
    case "month": return [m0, td];
    case "lastMonth": return [addMonths(m0, -1), addDays(m0, -1)];
    case "quarter": { const d = new Date(td + "T12:00:00"); const q = Math.floor(d.getMonth() / 3) * 3; return [`${d.getFullYear()}-${String(q + 1).padStart(2, "0")}-01`, td]; }
    case "lastYear": { const y = +td.slice(0, 4) - 1; return [`${y}-01-01`, `${y}-12-31`]; }
    case "custom": return [custom.from || td.slice(0, 4) + "-01-01", custom.to || td];
    default: return [td.slice(0, 4) + "-01-01", td];
  }
}
export async function renderStats(view, app) {
  const at = location.hash;
  const list = pickPlace(app);
  if (!place) return setHTML(view, empty(t("noReportPlace")));
  const [from, to] = range();
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const rows = await api.reportStats(place, from, to);
  if (location.hash !== at) return;
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const services = sum("services"), avg = services ? Math.round(sum("attendance") / services) : 0;
  const missing = rows.filter((r) => r.months_missing > 0);
  const many = rows.length > 1;
  setHTML(view, html`
    <section class="card glass stack">
      <div class="row between wrap">${placeSel(list)}
        <span class="row wrap"><label class="inline-field"><span>${t("periodWord")}</span><select id="period">${options([["month", t("pMonth")], ["lastMonth", t("pLastMonth")], ["quarter", t("pQuarter")], ["year", t("pYear")], ["lastYear", t("pLastYear")], ["custom", t("pCustom")]], period)}</select></label>
        ${period === "custom" ? html`<input type="date" id="from" value="${from}" aria-label="${t("fromDate")}"><input type="date" id="to" value="${to}" max="${today()}" aria-label="${t("toDate")}">` : ""}${exportButtons()}</span></div>
      <p class="muted small">${fmtDay(from, { day: "numeric", month: "long", year: "numeric" })} – ${fmtDay(to, { day: "numeric", month: "long", year: "numeric" })} · ${app.orgName(place)}</p>
      <div class="grid kpis">
        <div class="kpi glass"><span>${t("membersWord")}</span><strong>${sum("members")}</strong><small>${t("newMembersN", { n: sum("new_members") })}</small></div>
        <div class="kpi glass"><span>${t("servicesWord")}</span><strong>${services}</strong><small>${t("avgN", { n: avg })}</small></div>
        <div class="kpi glass"><span>${t("baptisms")}</span><strong>${sum("baptisms")}</strong><small>${t("presentationsN", { n: sum("presentations") })}</small></div>
        <div class="kpi glass"><span>${t("sMeetings")}</span><strong>${sum("meetings")}</strong><small>${t("withAttendance")}</small></div>
      </div>
      ${missing.length ? html`<div class="note warn-note"><strong>⚠ ${t("missingReportsTitle", { n: missing.length })}</strong><br><small>${missing.map((r) => `${r.church} (${t("monthsMissing", { n: r.months_missing, of: r.months })})`).join(" · ")}</small></div>` : rows.length ? html`<p class="note">✓ ${t("allReported")}</p>` : ""}
    </section>
    <section class="card glass">${rows.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("churchWord")}</th>${many ? html`<th>${t("zoneWord")}</th>` : ""}<th class="num">${t("membersWord")}</th><th class="num">${t("newMembersCol")}</th><th class="num">${t("baptisms")}</th><th class="num">${t("presentations")}</th>
        <th class="num">${t("servicesWord")}</th><th class="num">${t("avgAttendance")}</th><th class="num">${t("visitorsWord")}</th><th class="num">${t("sMeetings")}</th><th class="num">${t("circularsPendingCol")}</th><th>${t("lastServiceCol")}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td>${r.church}</td>${many ? html`<td>${r.zone || ""}</td>` : ""}<td class="num">${r.members}</td><td class="num">${r.new_members}</td><td class="num">${r.baptisms}</td><td class="num">${r.presentations}</td>
        <td class="num">${r.services}${r.months_missing ? html` <span class="badge warn" title="${t("monthsMissing", { n: r.months_missing, of: r.months })}">⚠ ${r.months_missing}</span>` : ""}</td><td class="num">${r.avg_attendance}</td><td class="num">${r.visitors}</td><td class="num">${r.meetings}</td>
        <td class="num">${r.circulars_pending ? html`<span class="badge warn">${r.circulars_pending}</span>` : "0"}</td><td>${r.last_service ? fmtDay(r.last_service, { day: "numeric", month: "short", year: "numeric" }) : html`<span class="muted">${t("never")}</span>`}</td></tr>`)}</tbody>
      ${many ? html`<tfoot><tr><th>${t("total")}</th><th></th><th class="num">${sum("members")}</th><th class="num">${sum("new_members")}</th><th class="num">${sum("baptisms")}</th><th class="num">${sum("presentations")}</th><th class="num">${services}</th><th class="num">${avg}</th><th class="num">${sum("visitors")}</th><th class="num">${sum("meetings")}</th><th class="num">${sum("circulars_pending")}</th><th></th></tr></tfoot>` : ""}</table></div>` : empty(t("noChurches"))}</section>`);
  $("#period", view).addEventListener("change", (e) => { period = e.target.value; renderStats(view, app); });
  ["from", "to"].forEach((k) => { const el = $("#" + k, view); if (el) el.addEventListener("change", () => { custom[k] = el.value; renderStats(view, app); }); });
  const ps = $("#place", view); if (ps) ps.addEventListener("change", () => { place = ps.value; renderStats(view, app); });
  wireExport(view, () => ({ title: t("sStats"), subtitle: `${app.orgName(place)} · ${from} – ${to}`,
    columns: [t("churchWord"), t("zoneWord"), t("membersWord"), t("newMembersCol"), t("baptisms"), t("presentations"), t("servicesWord"), t("avgAttendance"), t("visitorsWord"), t("sMeetings"), t("circularsPendingCol"), t("monthsMissingCol"), t("lastServiceCol")],
    rows: rows.map((r) => [r.church, r.zone || "", r.members, r.new_members, r.baptisms, r.presentations, r.services, r.avg_attendance, r.visitors, r.meetings, r.circulars_pending, r.months_missing, r.last_service || ""]) }));
}
