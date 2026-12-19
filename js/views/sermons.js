// Biblioteca de predicaciones: sermons from every church, to study and prepare (title, topic, Bible citations with
// comments, presentation). Search reads only the church's own records. Attendance and private notes are not shown.
import { t } from "../i18n.js";
import { html, setHTML, $, $$ } from "../util.js";
import { options, empty } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";
import { TOPICS } from "./services.js";
import { openFile } from "./corr-common.js";

const state = { q: "", topic: "", place: "", offset: 0 };

export async function render(view, app) {
  const at = location.hash;
  const places = (app && app.orgs ? app.orgs : []).filter((o) => ["national", "zone"].includes(o.kind)).sort((a, b) => (a.kind === "national" ? 0 : 1) - (b.kind === "national" ? 0 : 1) || a.name.localeCompare(b.name));
  const rows = await api.sermonsSearch(state.q, state.topic || null, state.place || null, state.offset);
  if (location.hash !== at) return;
  const total = rows.length ? Number(rows[0].total_count) : 0;
  setHTML(view, html`<section class="card glass stack">
    <p class="muted" style="margin:0">${t("sermonsHelp")}</p>
    <form id="sf" class="row wrap sermon-filters" role="search">
      <input type="search" name="q" class="grow" value="${state.q}" placeholder="${t("sermonsSearchPh")}" aria-label="${t("sermonsSearchPh")}" maxlength="100">
      <select name="topic" aria-label="${t("topic")}">${options(TOPICS.map((k) => [k, t("topic_" + k)]), state.topic, t("allTopics"))}</select>
      ${places.length ? html`<select name="place" aria-label="${t("placeWord")}">${options(places.map((o) => [o.id, o.name]), state.place, t("allPlaces"))}</select>` : ""}
      <button type="submit" class="primary">${t("search")}</button></form>
    <p class="muted small" aria-live="polite">${total ? t("sermonsFound", { n: total }) : ""}</p>
    ${rows.length ? html`<ul class="sermon-list">${rows.map((r) => html`<li class="sermon">
        <div class="row between wrap"><h3>${r.title || t("noTitle")}</h3>${r.topic ? html`<span class="chip">${t("topic_" + r.topic)}</span>` : ""}</div>
        <p class="muted small">${fmtDay(r.service_date, { day: "numeric", month: "long", year: "numeric" })} · ${r.church}${r.zone ? " · " + r.zone : ""}${r.preacher ? " · " + r.preacher : ""}</p>
        ${r.citations.length ? html`<ul class="cites">${r.citations.map((c) => html`<li><strong>${c.reference}</strong>${c.comment ? html` — <span>${c.comment}</span>` : ""}</li>`)}</ul>` : ""}
        ${r.presentation_link || r.presentation_file ? html`<p class="row">${r.presentation_link ? html`<a class="btn ghost" href="${r.presentation_link}" target="_blank" rel="noopener">${t("openPresentation")}</a>` : ""}
          ${r.presentation_file ? html`<button type="button" class="btn ghost" data-file="${r.presentation_file}">${t("openPresentation")}</button>` : ""}</p>` : ""}
      </li>`)}</ul>
      <div class="row between">${state.offset ? html`<button type="button" class="ghost" id="prev">‹ ${t("previous")}</button>` : html`<span></span>`}
        ${state.offset + rows.length < total ? html`<button type="button" class="ghost" id="more">${t("nextPage")} ›</button>` : ""}</div>`
      : empty(state.q || state.topic || state.place ? t("noSermonsFilter") : t("noSermons"))}
  </section>`);
  const again = () => render(view, app);
  $("#sf", view).addEventListener("submit", (e) => { e.preventDefault(); const f = e.target; state.q = f.q.value.trim(); state.topic = f.topic.value; state.place = f.place ? f.place.value : ""; state.offset = 0; again(); });
  $$("#sf select", view).forEach((s) => s.addEventListener("change", () => $("#sf", view).requestSubmit()));
  const m = $("#more", view); if (m) m.addEventListener("click", () => { state.offset += 30; again(); });
  const p = $("#prev", view); if (p) p.addEventListener("click", () => { state.offset = Math.max(0, state.offset - 30); again(); });
  $$("[data-file]", view).forEach((b) => b.addEventListener("click", () => openFile(b.dataset.file)));
}
