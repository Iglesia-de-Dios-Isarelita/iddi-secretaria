// Historial de cambios: who changed what, when and why, for the chosen church (or a whole zone or country).
import { t, getLang } from "../i18n.js";
const locale = () => (getLang() === "es" ? "es-US" : "en-US");
import { html, setHTML, $, friendlyError } from "../util.js";
import { empty, options } from "../ui.js";
import * as api from "../api.js";

const KINDS = [["", "hAll"], ["person", "hPeople"], ["position", "hPositions"], ["family", "hFamilies"], ["membership", "hSocieties"], ["access", "hAccess"], ["file", "hFiles"], ["organization", "hChurches"]];
export const actionText = (r) => {
  const k = `ha_${r.entity}_${r.action}`, g = `ha_${r.action}`;
  const tx = t(k); return tx !== k ? tx : (t(g) !== g ? t(g) : r.action);
};
const dayFmt = () => new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeFmt = () => new Intl.DateTimeFormat(locale(), { hour: "numeric", minute: "2-digit" });
export function historyList(rows) {
  if (!rows.length) return empty(t("hEmpty"));
  const days = new Map();
  for (const r of rows) { const d = dayFmt().format(new Date(r.at)); if (!days.has(d)) days.set(d, []); days.get(d).push(r); }
  return html`<div class="hist">${[...days].map(([day, list]) => html`<section class="hist-day"><h3>${day}</h3><ul class="list">${list.map((r) => html`<li class="hist-row">
    <span class="hist-time">${timeFmt().format(new Date(r.at))}</span>
    <span class="who grow"><strong>${actionText(r)}${r.what ? html` · ${r.what}` : ""}</strong><small>${r.who}${r.org_name ? " · " + r.org_name : ""}</small>${r.reason ? html`<small class="hist-reason">${t("hReason")}: ${r.reason}</small>` : ""}</span></li>`)}</ul></section>`)}</div>`;
}
export async function render(view, app) {
  const scopes = [];
  const church = app.church(); if (church) scopes.push([church.id, church.name]);
  for (const kind of ["zone", "national", "international"]) { const o = church ? app.ancestor(church.id, kind) : null; if (o && (o.managed || o.readable)) scopes.push([o.id, o.name]); }
  if (!scopes.length) return setHTML(view, empty(t("hEmpty")));
  let scope = scopes[0][0], kind = "", q = "";
  setHTML(view, html`<section class="card glass stack">
    <p class="muted">${t("hIntro")}</p>
    <div class="filters">
      ${scopes.length > 1 ? html`<label class="field"><span class="field-label">${t("hWhere")}</span><select id="h-scope">${options(scopes, scope)}</select></label>` : ""}
      <label class="field"><span class="field-label">${t("hKind")}</span><select id="h-kind">${options(KINDS.map(([v, k]) => [v, t(k)]), kind)}</select></label>
      <label class="field grow"><span class="field-label">${t("search")}</span><input id="h-q" type="search" placeholder="${t("hSearchPh")}"></label>
    </div>
    <div id="h-res"></div></section>`);
  let rows = [];
  const draw = () => { const qq = q.toLowerCase(); setHTML($("#h-res", view), historyList(rows.filter((r) => !qq || [r.what, r.who, r.reason, actionText(r)].join(" ").toLowerCase().includes(qq)))); };
  const load = async () => {
    setHTML($("#h-res", view), html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
    try { rows = await api.history(scope, null, kind || null, 300); draw(); } catch (e) { setHTML($("#h-res", view), html`<p class="error-box">${friendlyError(e, t)}</p>`); }
  };
  const sc = $("#h-scope", view); if (sc) sc.addEventListener("change", () => { scope = sc.value; load(); });
  $("#h-kind", view).addEventListener("change", (e) => { kind = e.target.value; load(); });
  $("#h-q", view).addEventListener("input", (e) => { q = e.target.value; draw(); });
  await load();
}
