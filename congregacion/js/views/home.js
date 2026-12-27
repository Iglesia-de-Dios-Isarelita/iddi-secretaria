// Inicio: the member's church, the latest announcements and quick actions; administrators also see what needs attention.
import { t, friendly } from "../i18n.js";
import { html, setHTML, $, $$ } from "../../../js/util.js";
import { empty, field, modal, toast } from "../../../js/ui.js";
import { today, fmtDay, fmtTime } from "../../../js/dates.js";
import * as api from "../api.js";
import { annCard } from "./common.js";

const partName = (d) => (d.role === "otro" ? d.role_label || t("role_otro") : t("role_" + d.role));
// "Le piden participar": accept or say why not; the ones accepted stay listed until the day
function duties(list) {
  const next = list.filter((d) => d.service_date >= today() && ["pendiente", "confirmado"].includes(d.status)); if (!next.length) return "";
  const ask = next.some((d) => d.status === "pendiente");
  return html`<section class="card glass" id="duties"><h2>${t(ask ? "cgDuties" : "cgDutiesNext")}</h2><ul class="list">${next.map((d) => html`<li data-duty="${d.id}"><span class="who grow"><strong>${partName(d)} · ${d.society || d.church}</strong><small>${fmtDay(d.service_date, { weekday: "long", day: "numeric", month: "long" })}${d.service_time ? " · " + fmtTime(d.service_time) : ""}</small></span>
    <span class="row"><button type="button" class="ghost" data-no>${t("cgCannot")}</button>${d.status === "pendiente" ? html`<button type="button" class="primary" data-yes>${t("cgAccept")}</button>` : html`<span class="badge ok">${t("pr_confirmado")}</span>`}</span></li>`)}</ul></section>`;
}

export async function render(view, app) {
  const [me, news, parts] = await Promise.all([app.ctx.person ? api.me() : null, app.ctx.person ? api.announcements() : [], app.ctx.person ? api.myDuties().catch(() => []) : []]);
  if (app.isAdmin()) await app.refreshCounts();
  const c = (me && me.church) || {}, k = app.counts || {};
  setHTML(view, html`
    ${me ? html`<section class="card glass cg-hero">
      <div><h2>${t("churchOf", { name: c.name || "" })}</h2>
        <div class="facts">${c.service_times ? html`<span><b>${t("services")}:</b> ${c.service_times}</span>` : ""}
          ${c.address ? html`<span><b>${t("address")}:</b> ${c.address}</span>` : ""}${c.phone ? html`<span><b>${t("phone")}:</b> <a href="tel:${c.phone}">${c.phone}</a></span>` : ""}</div></div>
      <div class="row"><a class="btn primary" href="#/oracion">${t("askPrayer")}</a><a class="btn soft" href="#/perfil">${t("seeProfile")}</a></div>
    </section>` : ""}
    ${duties(parts)}
    ${app.isAdmin() ? html`<section class="grid kpis" aria-label="${t("adminTitle")}">
      <a class="kpi glass link${k.to_approve ? " attn" : ""}" href="#/publicar"><span>${t("toApprove")}</span><strong>${k.to_approve || 0}</strong><small>${t("nPublish")}</small></a>
      <a class="kpi glass link${k.prayers ? " attn" : ""}" href="#/peticiones/oracion"><span>${t("openPrayers")}</span><strong>${k.prayers || 0}</strong><small>${t("nRequests")}</small></a>
      <a class="kpi glass link${k.corrections ? " attn" : ""}" href="#/peticiones/correcciones"><span>${t("openCorrections")}</span><strong>${k.corrections || 0}</strong><small>${t("nRequests")}</small></a>
    </section>` : ""}
    <section class="card glass">
      <div class="row between"><h2>${t("latestNews")}</h2>${news.length > 3 ? html`<a href="#/anuncios">${t("seeAll")}</a>` : ""}</div>
      ${news.length ? html`<div class="ann-list">${news.slice(0, 3).map(annCard)}</div>` : empty(t("noNews"))}
    </section>`);
  const idOf = (b) => b.closest("[data-duty]").dataset.duty;
  $$("[data-duty] [data-yes]", view).forEach((b) => b.addEventListener("click", async () => { b.disabled = true; try { await api.dutyAnswer(idOf(b), true); toast(t("cgThanks")); render(view, app); } catch (x) { b.disabled = false; toast(friendly(x), "bad"); } }));
  $$("[data-duty] [data-no]", view).forEach((b) => b.addEventListener("click", () => { const m = modal(t("cgCannot"), html`<form id="dn" class="stack" novalidate>${field(t("cgWhy") + " *", html`<input name="why" required minlength="3" maxlength="300">`)}<div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("cgCannot")}</button></div></form>`);
    $("#dn", m.el).addEventListener("submit", async (e) => { e.preventDefault(); if (!e.target.reportValidity()) return; try { await api.dutyAnswer(idOf(b), false, e.target.why.value.trim()); m.close(); toast(t("cgThanks")); render(view, app); } catch (x) { toast(friendly(x), "bad"); } }); }));
}
