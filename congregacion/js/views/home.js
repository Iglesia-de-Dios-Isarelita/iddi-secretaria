// Inicio: the member's church, the latest announcements and quick actions; administrators also see what needs attention.
import { t } from "../i18n.js";
import { html, setHTML } from "../../../js/util.js";
import { empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { annCard } from "./common.js";

export async function render(view, app) {
  const [me, news] = await Promise.all([app.ctx.person ? api.me() : null, app.ctx.person ? api.announcements() : []]);
  if (app.isAdmin()) await app.refreshCounts();
  const c = (me && me.church) || {}, k = app.counts || {};
  setHTML(view, html`
    ${me ? html`<section class="card glass cg-hero">
      <div><h2>${t("churchOf", { name: c.name || "" })}</h2>
        <div class="facts">${c.service_times ? html`<span><b>${t("services")}:</b> ${c.service_times}</span>` : ""}
          ${c.address ? html`<span><b>${t("address")}:</b> ${c.address}</span>` : ""}${c.phone ? html`<span><b>${t("phone")}:</b> <a href="tel:${c.phone}">${c.phone}</a></span>` : ""}</div></div>
      <div class="row"><a class="btn primary" href="#/oracion">${t("askPrayer")}</a><a class="btn soft" href="#/perfil">${t("seeProfile")}</a></div>
    </section>` : ""}
    ${app.isAdmin() ? html`<section class="grid kpis" aria-label="${t("adminTitle")}">
      <a class="kpi glass link${k.to_approve ? " attn" : ""}" href="#/publicar"><span>${t("toApprove")}</span><strong>${k.to_approve || 0}</strong><small>${t("nPublish")}</small></a>
      <a class="kpi glass link${k.prayers ? " attn" : ""}" href="#/peticiones/oracion"><span>${t("openPrayers")}</span><strong>${k.prayers || 0}</strong><small>${t("nRequests")}</small></a>
      <a class="kpi glass link${k.corrections ? " attn" : ""}" href="#/peticiones/correcciones"><span>${t("openCorrections")}</span><strong>${k.corrections || 0}</strong><small>${t("nRequests")}</small></a>
    </section>` : ""}
    <section class="card glass">
      <div class="row between"><h2>${t("latestNews")}</h2>${news.length > 3 ? html`<a href="#/anuncios">${t("seeAll")}</a>` : ""}</div>
      ${news.length ? html`<div class="ann-list">${news.slice(0, 3).map(annCard)}</div>` : empty(t("noNews"))}
    </section>`);
}
