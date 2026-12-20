// Shared pieces for the Obreros screens: which part of the church to show (church, zone or country),
// labels for ranks and statuses, the signing step, and small layout helpers.
import { t } from "../i18n.js";
import { html, esc, fmtDate, $ } from "../util.js";
import { options } from "../ui.js";
import { askSignature } from "../sign.js";

export const RANKS = ["laico", "ayuda", "diacono", "ministro"];
export const rankLabel = (r) => (r ? t("rank_" + r) : "");
export const stLabel = (s) => t("st_" + s);
const TONE = { requested: "warn", review: "warn", visit: "info", proposed: "warn", pending: "warn", approved: "ok", active: "bad", ended: "", rejected: "bad", cancelled: "" };
export const badge = (s, label) => html`<span class="badge ${TONE[s] || ""}">${label || stLabel(s)}</span>`;

/** The places this person can look at: their zone / country (when they lead one) and the chosen church. */
export function scopes(app) {
  const higher = app.orgs.filter((o) => ["international", "national", "zone"].includes(o.kind) && (o.managed || o.readable));
  // keep only the top of each branch the person leads, plus the zones under it, so the list stays short
  const out = higher.map((o) => [o.id, o.name]);
  const ch = app.church();
  if (ch && !out.some(([id]) => id === ch.id)) out.push([ch.id, ch.name]);
  return out;
}
export function scopeOf(app) {
  const list = scopes(app);
  if (!list.some(([id]) => id === app.obScope)) app.obScope = (list[0] || [])[0] || app.churchId;
  return app.obScope;
}
/** A small "Mostrar: Zona Suroeste ▾" picker; calls back with the new place. */
export function scopePicker(app, onChange) {
  const list = scopes(app);
  if (list.length < 2) return html``;
  queueMicrotask(() => { const s = $("#ob-scope"); if (s) s.addEventListener("change", () => { app.obScope = s.value; onChange(); }); });
  return html`<label class="inline-field"><span>${t("obScope")}</span><select id="ob-scope">${options(list, scopeOf(app))}</select></label>`;
}

/** Ask for this person's signature for one document; null when they cancel. */
export function sign(app, doc) {
  const p = app.ctx.person;
  return askSignature({ name: p ? app.fullName(p) : (app.ctx.email || ""), doc });
}
/** The signer's name for a certificate line. */
export const myName = (app) => (app.ctx.person ? app.fullName(app.ctx.person) : app.ctx.email || "");

export const dateLine = (d) => (d ? fmtDate(String(d).slice(0, 10)) : "");
export const kv = (k, v) => html`<div class="kv"><dt>${k}</dt><dd>${v}</dd></div>`;
export const plain = (s) => esc(s);
