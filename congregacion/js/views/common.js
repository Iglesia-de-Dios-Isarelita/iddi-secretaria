// Small pieces shared by the Congregación screens.
import { t } from "../i18n.js";
import { html, fmtDate } from "../../../js/util.js";

export const kindLabel = (k) => t("kind_" + k);
export const socLabel = (s) => t("soc_" + s);
export const ageText = (d) => { if (!d) return ""; const n = Math.floor((Date.now() - new Date(d + "T00:00:00")) / 3.15576e10); return t("age", { n }); };
export const val = (v) => (v === null || v === undefined || v === "" ? t("none") : v);
export const dateVal = (d) => (d ? fmtDate(d) : t("none"));
export const posLabel = (p) => (p.title === "otro" ? p.custom_title || t("pos_otro") : t("pos_" + p.title));

/** One announcement as a card: title, text, who sent it and for whom. */
export function annCard(a) {
  return html`<article class="ann">
    <h3>${a.title}</h3>
    <p>${a.body}</p>
    <div class="meta"><span class="badge">${kindLabel(a.org_kind)} · ${a.org_name}</span>
      ${a.society_subtype ? html`<span class="badge ok">${t("forSociety", { s: socLabel(a.society_subtype) })}</span>` : ""}
      <span>${fmtDate(a.published_at)}</span>${a.expires_on ? html`<span>· ${t("until", { d: fmtDate(a.expires_on) })}</span>` : ""}</div>
  </article>`;
}
