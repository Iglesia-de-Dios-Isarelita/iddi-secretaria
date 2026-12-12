// Cultos y actividades › Seguimiento: new visitors and members who stopped coming, each assigned to the society that
// fits them. Society officers see their society's list; the Secretario and Encargado local see a summary of every
// society and can open any list. Pending for more than 7 days is marked for the Encargado local.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";

const STATES = ["pendiente", "contactado", "visitado", "cerrado"];
let filter = "", showClosed = false;

export async function render(view, app) {
  const at = location.hash;
  const r = app.roles();
  const soc = r.societyOnly ? app.societyOrgs()[0] : null;
  const churchId = soc ? (app.byId.get(soc) || {}).parent_id : app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const [rows, sum] = await Promise.all([api.followupsList(soc || churchId, !showClosed), soc ? Promise.resolve([]) : api.followupSummary(churchId).catch(() => [])]);
  if (location.hash !== at) return;
  const list = rows.filter((x) => !filter || (x.society_id || "none") === filter);
  setHTML(view, html`
    ${sum.length ? html`<section class="grid kpis">${sum.map((s) => html`<button type="button" class="kpi glass kpi-btn" data-soc="${s.society_id || "none"}" aria-pressed="${filter === (s.society_id || "none")}">
      <span>${s.society_id ? s.society : t("wholeChurch")}</span><strong>${s.pending}</strong><small>${t("pendingWord")}${s.overdue ? " · " + t("overdueN", { n: s.overdue }) : ""}${s.new_visitors ? " · " + t("newVisitorsN", { n: s.new_visitors }) : ""}</small></button>`)}</section>` : ""}
    <section class="card glass stack">
      <div class="row between wrap"><p class="muted" style="margin:0">${soc ? t("followupHelpSoc") : t("followupHelp")}</p>
        <span class="row"><label class="check-inline"><input type="checkbox" id="closed" ${showClosed ? "checked" : ""}> ${t("showClosed")}</label>${exportButtons()}</span></div>
      ${filter ? html`<p><button type="button" class="ghost" id="clear">× ${t("allSocieties")}</button></p>` : ""}
      ${list.length ? html`<ul class="list">${list.map((x) => html`<li data-id="${x.id}">
        <span class="who grow"><strong>${x.name}</strong>
          <small>${x.kind === "visita" ? (x.visits > 1 ? t("visitN", { n: x.visits }) : t("firstVisit")) : t("absentLast3")}${x.age != null ? " · " + t("yearsN", { n: x.age }) : ""}${x.society ? " · " + x.society : ""} · ${fmtDay(x.created_at.slice(0, 10))}</small>
          ${x.phone ? html`<small><a href="tel:${x.phone}">${x.phone}</a></small>` : ""}
          ${x.note ? html`<small class="muted">${x.note}${x.updated_name ? " — " + x.updated_name : ""}</small>` : ""}
          ${x.kind === "visita" && x.visits >= 3 ? html`<small class="warn-text">${t("suggestMember")}</small>` : ""}</span>
        <span class="row">${x.overdue ? html`<span class="badge warn">${t("overdue7")}</span>` : ""}<span class="badge ${x.status === "cerrado" ? "ok" : x.status === "pendiente" ? "" : "info"}">${t("fu_" + x.status)}</span>
          ${x.status !== "cerrado" ? html`<button type="button" class="soft" data-upd>${t("updateWord")}</button>` : ""}</span></li>`)}</ul>` : empty(t("noFollowups"))}
    </section>`);
  const again = () => render(view, app);
  $$("[data-soc]", view).forEach((b) => b.addEventListener("click", () => { filter = filter === b.dataset.soc ? "" : b.dataset.soc; again(); }));
  const cl = $("#clear", view); if (cl) cl.addEventListener("click", () => { filter = ""; again(); });
  $("#closed", view).addEventListener("change", (e) => { showClosed = e.target.checked; again(); });
  $$("[data-upd]", view).forEach((b) => b.addEventListener("click", () => updateForm(rows.find((x) => x.id === b.closest("li").dataset.id), again)));
  wireExport(view, () => ({ title: t("sFollowup"), subtitle: app.orgName(soc || churchId), columns: [t("nameWord"), t("kindWord"), t("societyWord"), t("phone"), t("statusWord"), t("notes"), t("date")],
    rows: list.map((x) => [x.name, x.kind === "visita" ? t("visitorWord") : t("absentWord"), x.society || "", x.phone || "", t("fu_" + x.status), x.note || "", x.created_at.slice(0, 10)]) }));
}

function updateForm(x, onDone) {
  const next = STATES[Math.min(STATES.indexOf(x.status) + 1, 3)];
  const m = modal(x.name, html`<form id="uf" class="stack" novalidate>
    ${field(t("statusWord"), html`<select name="status">${options(STATES.map((k) => [k, t("fu_" + k)]), next)}</select>`)}
    ${field(t("whatHappened"), html`<textarea name="note" rows="3" maxlength="2000" placeholder="${t("whatHappenedPh")}"></textarea>`)}
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  $("#uf", m.el).addEventListener("submit", async (e) => { e.preventDefault(); const f = e.target;
    try { await api.followupUpdate(x.id, f.status.value, f.note.value.trim()); m.close(); toast(t("saved")); onDone(); } catch (err) { toast(friendlyError(err, t), "error"); } });
}
