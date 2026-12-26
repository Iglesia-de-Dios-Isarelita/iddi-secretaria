// Obreros › Suspensiones. USA: the zone proposes and signs, then both the Secretario Nacional and the Encargado Nacional sign
// (or one turns it down). El Salvador: it starts with the signature of one of them;
// the zone ends it. The reason is only shown to the zone and the national administration.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { badge, scopeOf, scopePicker, dateLine, sign } from "./ob-common.js";
import { proposeSuspension } from "./ob-directory.js";

// national signatures still missing on a proposed suspension
const missing = (s) => (s.status !== "proposed" ? [] : [["national_secretario", "spSec"], ["national_encargado", "spEnc"]].filter(([k]) => !(s.signatures || []).some((g) => g.step === k)).map(([, w]) => t(w)));

export async function render(view, app) {
  const scope = scopeOf(app);
  const rows = await api.suspensionsList(scope);
  const zone = app.leadsAbove();
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}${zone ? html`<button type="button" class="primary" id="sp-new">${t("spNew")}</button>` : ""}</div>
    <p class="muted small">${t("spNewHelp")}</p>
    ${rows.length ? html`<ul class="list">${rows.map((s) => html`<li class="stack">
      <div class="row between wrap"><span><strong>${s.person}</strong><br><small class="muted">${s.church} · ${dateLine(s.start_date)}${s.planned_end ? " → " + dateLine(s.planned_end) : ""}</small></span>${badge(s.status)}</div>
      ${s.reason ? html`<p class="small"><strong>${t("spReason").split(" (")[0]}:</strong> ${s.reason}</p>` : ""}
      ${s.letter ? html`<details><summary>${t("spLetter").split(" (")[0]}</summary><p class="pre small">${s.letter}</p></details>` : ""}
      ${(s.signatures || []).length ? html`<p class="muted small">${t("spSigned")}: ${s.signatures.map((g) => `${g.name}${g.role ? ", " + g.role : ""} (${dateLine(g.at)})`).join(" · ")}</p>` : ""}
      ${missing(s).length ? html`<p class="small">${t("spMissing", { who: missing(s).join(" · ") })}</p>` : ""}
      ${s.can_co_approve || s.can_end ? html`<div class="row end wrap">
        ${s.can_co_approve ? html`<button type="button" class="ghost danger-text" data-no="${s.id}">${t("spReject")}</button><button type="button" class="primary" data-yes="${s.id}">${t("spApprove")}</button>` : ""}
        ${s.can_end ? html`<button type="button" class="soft" data-end="${s.id}">${t("spFinish")}</button>` : ""}</div>` : ""}</li>`)}</ul>` : empty(t("spNone"))}
  </section>`);
  const again = () => render(view, app);
  const find = (id) => rows.find((r) => r.id === id);
  const nb = $("#sp-new", view); if (nb) nb.addEventListener("click", async () => {
    const list = (await api.obrerosList(scope)).filter((o) => o.status === "active");
    const m = modal(t("spNew"), html`<form class="stack" id="sp-pick">${field(t("obChooseObrero"), html`<select name="p" required>${options(list.map((o) => [o.person_id, `${o.name} · ${o.church}`]), "", t("obChooseObrero"))}</select>`)}
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("next")}</button></div></form>`);
    $("#sp-pick", m.el).addEventListener("submit", (e) => { e.preventDefault(); const o = list.find((x) => x.person_id === e.target.p.value); if (!o) return; m.close(); proposeSuspension(app, o, again); });
  });
  $$("[data-yes]", view).forEach((b) => b.addEventListener("click", async () => { const s = find(b.dataset.yes);
    const sig = await sign(app, t("spDoc", { name: s.person })); if (!sig) return;
    try { await api.suspensionDecide(s.id, true, null, sig); toast(t("spDone")); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } }));
  const withNote = (id, title, required, go) => { const m = modal(title, html`<form class="stack" id="nt">${field(required ? t("exRejectWhy") : t("spFinishNote"), html`<textarea name="n" rows="3" maxlength="1000" ${required ? "required" : ""}></textarea>`)}
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${title}</button></div></form>`);
    $("#nt", m.el).addEventListener("submit", async (e) => { e.preventDefault(); try { await go(e.target.n.value); m.close(); toast(t("spDone")); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } }); };
  $$("[data-no]", view).forEach((b) => b.addEventListener("click", () => withNote(b.dataset.no, t("spReject"), true, (n) => api.suspensionDecide(b.dataset.no, false, n, null))));
  $$("[data-end]", view).forEach((b) => b.addEventListener("click", () => withNote(b.dataset.end, t("spFinish"), false, (n) => api.suspensionEnd(b.dataset.end, n))));
}
