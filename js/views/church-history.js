// Informes › Historia de la iglesia: a timeline of one church. The Secretario or Encargado adds what happened
// (founding, the building, anniversaries, visits, events) with an optional Google Drive link for photos; the app adds
// the milestones it already knows: each Encargado and Suplente, baptisms and marriages per year. The zone and the
// country read it.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { askReason } from "./corr-common.js";

export const KINDS = ["fundacion", "edificio", "aniversario", "visita", "evento", "otro"];
const ICON = { fundacion: "★", edificio: "⌂", aniversario: "◎", visita: "✉", evento: "●", otro: "●", encargado: "♦", bautismos: "≈", matrimonios: "∞" };

const when = (e) => e.date_precision === "year" ? e.event_date.slice(0, 4)
  : e.date_precision === "month" ? fmtDay(e.event_date, { month: "long", year: "numeric" }) : fmtDay(e.event_date, { day: "numeric", month: "long", year: "numeric" });

export async function render(view, app) {
  const at = location.hash, churches = app.churches();
  if (!churches.length) return setHTML(view, html`<section class="card glass">${empty(t("chNoChurch"))}</section>`);
  if (!churches.some((c) => c.id === app.historyChurch)) app.historyChurch = churches.some((c) => c.id === app.churchId) ? app.churchId : churches[0].id;
  const church = app.historyChurch;
  const rows = await api.churchTimeline(church);
  if (location.hash !== at) return;
  const canEdit = app.canEdit(church), kind = app.historyKind || "all";
  const show = rows.filter((e) => kind === "all" || (kind === "mine" ? e.source === "evento" : e.source !== "evento"));
  const years = [...new Set(show.map((e) => e.event_date.slice(0, 4)))];
  const item = (e) => html`<li class="tl-item ${e.source}" data-id="${e.id || ""}">
    <span class="tl-dot" aria-hidden="true">${ICON[e.kind] || "●"}</span>
    <div class="grow"><p class="small muted">${when(e)} · ${t("chk_" + e.kind)}${e.is_public ? " · " + t("chPublic") : ""}</p>
      <p><strong>${e.source === "bautismos" || e.source === "matrimonios" ? t(e.source === "bautismos" ? "chBaptN" : "chMarrN", { n: parseInt(e.title, 10) }) : e.title}</strong></p>${e.body ? html`<p class="small tl-body">${e.body}</p>` : ""}
      ${e.link ? html`<p class="small"><a href="${e.link}" target="_blank" rel="noopener noreferrer">${t("chPhotos")} ↗</a></p>` : ""}
      ${e.created_name ? html`<p class="small muted">${t("chAddedBy", { name: e.created_name })}</p>` : ""}</div>
    ${e.source === "evento" && e.can_edit ? html`<span class="row"><button type="button" class="ghost" data-edit>${t("edit")}</button><button type="button" class="ghost danger-text" data-rm>${t("chRemove")}</button></span>` : ""}</li>`;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">
      ${churches.length > 1 ? html`<label class="inline-field"><span>${t("churchWord")}</span><select id="ch-church">${options(churches.map((c) => [c.id, c.name]), church)}</select></label>` : html`<h2>${app.orgName(church)}</h2>`}
      ${canEdit ? html`<button type="button" class="primary" id="ch-new">+ ${t("chAdd")}</button>` : ""}</div>
    <p class="muted small">${t("chHelp")}</p>
    <div class="row wrap" role="group" aria-label="${t("chShow")}">${[["all", t("chAll")], ["mine", t("chEvents")], ["auto", t("chAuto")]].map(([k, l]) =>
      html`<button type="button" class="chip ${k === kind ? "on" : ""}" data-k="${k}" aria-pressed="${k === kind}">${l}</button>`)}</div>
    ${show.length ? years.map((y) => html`<h3 class="tl-year">${y}</h3><ol class="tl">${show.filter((e) => e.event_date.startsWith(y)).map(item)}</ol>`) : empty(canEdit ? t("chEmptyEdit") : t("chEmpty"))}
  </section>`);
  const again = () => render(view, app), find = (b) => rows.find((e) => e.id === b.closest("li").dataset.id && e.source === "evento");
  const sel = $("#ch-church", view); if (sel) sel.addEventListener("change", () => { app.historyChurch = sel.value; again(); });
  $$("[data-k]", view).forEach((b) => b.addEventListener("click", () => { app.historyKind = b.dataset.k; again(); }));
  const nb = $("#ch-new", view); if (nb) nb.addEventListener("click", () => form(church, null, again));
  $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => form(church, find(b), again)));
  $$("[data-rm]", view).forEach((b) => b.addEventListener("click", () => askReason(t("chRemove"), t("chRemove"), (why) => api.churchEventRemove(find(b).id, why), again)));
}

function form(church, e, done) {
  const m = modal(e ? t("chEdit") : t("chAdd"), html`<form id="ch-f" class="stack" novalidate>
    ${field(t("chTitle") + " *", html`<input name="title" required maxlength="120" value="${e ? e.title : ""}">`)}
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="date" required max="${today().slice(0, 4)}-12-31" value="${e ? e.event_date : ""}">`)}
      ${field(t("chPrecision"), html`<select name="prec">${options([["day", t("chpDay")], ["month", t("chpMonth")], ["year", t("chpYear")]], e ? e.date_precision : "day")}</select>`, t("chPrecisionHint"))}</div>
    ${field(t("chKind"), html`<select name="kind">${options(KINDS.map((k) => [k, t("chk_" + k)]), e ? e.kind : "evento")}</select>`)}
    ${field(t("chBody"), html`<textarea name="body" rows="4" maxlength="3000">${e && e.body ? e.body : ""}</textarea>`)}
    ${field(t("chLink"), html`<input type="url" name="link" inputmode="url" placeholder="https://drive.google.com/…" value="${e && e.link ? e.link : ""}">`, t("chLinkHint"))}
    <label class="check"><input type="checkbox" name="pub" ${e && e.is_public ? "checked" : ""}> ${t("chPublicHint")}</label>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  const f = $("#ch-f", m.el), err = $("#err", m.el);
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.churchEventSave({ id: e ? e.id : null, church_id: church, title: f.title.value.trim(), event_date: f.date.value, date_precision: f.prec.value,
        kind: f.kind.value, body: f.body.value.trim(), link: f.link.value.trim(), is_public: f.pub.checked });
      m.close(); toast(t("saved")); done(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
