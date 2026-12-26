// Obreros › Documentos por aprobar: files an obrero uploaded from the Obreros app wait here for the local Secretaría.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { scopeOf, scopePicker, dateLine } from "./ob-common.js";

export async function render(view, app) {
  const rows = await api.documentsPending(scopeOf(app));
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}</div>
    ${rows.length ? html`<ul class="list">${rows.map((d) => html`<li class="row between wrap">
      <span><strong>${d.name}</strong><br><small class="muted">${d.person} · ${d.church} · ${d.doc_type || ""} · ${dateLine(d.created_at)}</small></span>
      <span class="row wrap"><button type="button" class="ghost" data-open="${d.id}">${t("obOpen")}</button>
        <button type="button" class="ghost danger-text" data-no="${d.id}">${t("dcReject")}</button><button type="button" class="primary" data-yes="${d.id}">${t("dcApprove")}</button></span></li>`)}</ul>` : empty(t("dcNone"))}
  </section>`);
  const again = () => render(view, app);
  $$("[data-open]", view).forEach((b) => b.addEventListener("click", async () => { try { window.open(await api.fileUrl(b.dataset.open), "_blank", "noopener"); } catch (x) { toast(friendlyError(x, t), "bad"); } }));
  $$("[data-yes]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.documentReview(b.dataset.yes, true, null); toast(t("dcApproved")); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } }));
  $$("[data-no]", view).forEach((b) => b.addEventListener("click", () => {
    const m = modal(t("dcReject"), html`<form class="stack" id="dn">${field(t("exRejectWhy").split(" (")[0], html`<textarea name="n" rows="3" required maxlength="1000"></textarea>`)}
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("dcReject")}</button></div></form>`);
    $("#dn", m.el).addEventListener("submit", async (e) => { e.preventDefault(); try { await api.documentReview(b.dataset.no, false, e.target.n.value); m.close(); toast(t("dcRejected")); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } });
  }));
}
