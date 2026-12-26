// Obreros › Salidas y traslados: the local Secretaría approves an obrero's trip ("Notificar salida") with its signature;
// a move goes step by step (local, zone, national…, new church), each step signed by whoever leads that level.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { badge, scopeOf, scopePicker, dateLine, sign } from "./ob-common.js";

export async function render(view, app) {
  const scope = scopeOf(app);
  const [sal, mov] = await Promise.all([api.salidasList(scope), api.movesList(scope)]);
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}</div>
    <h2 class="sub-h">${t("slSalidas")}</h2>
    ${sal.length ? html`<ul class="list">${sal.map((s) => html`<li class="stack">
      <div class="row between wrap"><span><strong>${s.person}</strong> · ${t("kind_" + s.kind)}<br><small class="muted">${s.church} · ${dateLine(s.from_date)} → ${dateLine(s.to_date)}${s.destination ? " · " + s.destination : ""}${s.visiting ? ` · ${t("slVisiting")}: ${s.visiting}` : ""}</small></span>${badge(s.status)}</div>
      ${s.note ? html`<p class="small">${s.note}</p>` : ""}
      ${s.can_decide ? html`<div class="row end"><button type="button" class="ghost danger-text" data-sno="${s.id}">${t("slReject")}</button><button type="button" class="primary" data-syes="${s.id}">${t("slApprove")}</button></div>` : ""}</li>`)}</ul>` : empty(t("slNone"))}
    <h2 class="sub-h">${t("slMoves")}</h2>
    ${mov.length ? html`<ul class="list">${mov.map((m) => html`<li class="stack">
      <div class="row between wrap"><span><strong>${m.person}</strong><br><small class="muted">${m.from_church} → ${m.to_church} · ${dateLine(m.requested_at)}</small></span>${badge(m.status)}</div>
      ${m.reason ? html`<p class="small">${m.reason}</p>` : ""}
      <div class="steps-line">${(m.steps || []).map((s) => html`<span class="badge ${s.status === "approved" ? "ok" : s.status === "rejected" ? "bad" : ""}" title="${s.by_name || ""}">${t("lvl_" + s.level)} · ${s.org_name || ""}</span>`)}</div>
      ${m.can_decide ? html`<div class="row end"><button type="button" class="ghost danger-text" data-mno="${m.id}">${t("slReject")}</button><button type="button" class="primary" data-myes="${m.id}">${t("slApprove")}</button></div>` : ""}</li>`)}</ul>` : empty(t("mvNone"))}
  </section>`);
  const again = () => render(view, app);
  const yes = (attr, list, doc, call) => $$(`[data-${attr}]`, view).forEach((b) => b.addEventListener("click", async () => {
    const r = list.find((x) => x.id === b.dataset[attr]); const sig = await sign(app, t(doc, { name: r.person })); if (!sig) return;
    try { await call(r.id, true, null, sig); toast(t("spDone")); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } }));
  const no = (attr, call) => $$(`[data-${attr}]`, view).forEach((b) => b.addEventListener("click", () => {
    const m = modal(t("slReject"), html`<form class="stack" id="sn">${field(t("exRejectWhy").split(" (")[0], html`<textarea name="n" rows="3" required maxlength="1000"></textarea>`)}
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("slReject")}</button></div></form>`);
    $("#sn", m.el).addEventListener("submit", async (e) => { e.preventDefault(); try { await call(b.dataset[attr], false, e.target.n.value, null); m.close(); toast(t("spDone")); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } });
  }));
  yes("syes", sal, "slDoc", api.salidaDecide); no("sno", api.salidaDecide);
  yes("myes", mov, "mvDoc", api.moveDecide); no("mno", api.moveDecide);
}
