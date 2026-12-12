// Anuncios: everything published for this member's church, zone, country and societies.
import { t } from "../i18n.js";
import { html, setHTML } from "../../../js/util.js";
import { empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { annCard } from "./common.js";

export async function render(view) {
  const news = await api.announcements();
  setHTML(view, html`<p class="note">${t("newsHelp")}</p>
    ${news.length ? html`<div class="ann-list">${news.map(annCard)}</div>` : html`<section class="card glass">${empty(t("noNews"))}</section>`}`);
}
