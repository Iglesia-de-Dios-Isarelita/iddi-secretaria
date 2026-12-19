// Solicitudes: Notificar Salida and Traslado, with where each one is; the "+" button starts a new one.
import { t, friendly } from "../i18n.js";
import { html, raw, setHTML, $, $$, todayISO, fmtDate } from "../../../js/util.js";
import { modal, toast, empty, options } from "../../../js/ui.js";
import * as api from "../api.js";
import { svg, ICON } from "../main.js";
import { dateRange, statusBadge } from "./common.js";

let churchCache = null;
const churchOptions = async (exclude) => {
  churchCache = churchCache || (await api.churches());
  return options(churchCache.filter((c) => c.name !== exclude).map((c) => [c.id, `${c.name} · ${c.zone || ""}`]), "", t("chooseChurch"));
};

function moveCard(m) {
  let waitingShown = false;
  return html`<article class="card glass"><div class="row between"><h2>${t("moveTo", { church: m.to })}</h2>${statusBadge(m.status)}</div>
    <p class="muted small">${m.from} → ${m.to} · ${fmtDate(m.requested_at)}</p>
    <ol class="steps">${(m.steps || []).map((s, i) => {
      let cls = "", note;
      if (s.status === "approved") { cls = "ok"; note = t("signedBy", { name: s.by_name || "" }); }
      else if (s.status === "rejected") { cls = "bad"; note = s.note || t("st_rejected"); }
      else if (!waitingShown && m.status === "pending") { cls = "now"; note = t("stepWaiting"); waitingShown = true; }
      else note = t("stepAfter");
      return html`<li class="${cls}"><span class="m" aria-hidden="true">${s.status === "approved" ? "✓" : i + 1}</span><div><strong>${t("step_" + s.level)} · ${s.org_name || ""}</strong><small>${note}</small></div></li>`;
    })}</ol></article>`;
}

export async function render(view, app, parts) {
  const file = await api.myFile(app.me.person.id);
  const salidas = (file.salidas || []).filter((s) => s.status !== "cancelled"), moves = file.moves || [];
  setHTML(view, html`
    ${moves.map(moveCard)}
    <section class="card glass"><h2>${t("qSalida")}</h2>
      ${salidas.length ? html`<ul class="list">${salidas.map((s) => html`<li><div><strong>${t("kind_" + s.kind)}${s.visiting ? " · " + s.visiting : s.destination ? " · " + s.destination : ""}</strong>
        <small>${dateRange(s.from_date, s.to_date)}${s.decision_note ? " · " + s.decision_note : ""}</small></div>
        <span class="row">${statusBadge(s.status)}${["pending", "approved"].includes(s.status) && s.from_date >= todayISO() ? html`<button type="button" class="link-btn" data-cancel="${s.id}">${t("cancel")}</button>` : ""}</span></li>`)}</ul>` : empty(t("noRequests"))}
    </section>
    <p class="note">${t("literatureNote")}</p>
    <button type="button" class="fab" id="fab" aria-label="${t("newRequest")}">${raw(svg(ICON.plus, 26))}</button>`);
  $$("[data-cancel]", view).forEach((b) => b.addEventListener("click", async () => {
    if (!confirm(t("cancelAsk"))) return;
    try { await api.salidaCancel(b.dataset.cancel); toast(t("cancelled")); render(view, app); } catch (e) { toast(friendly(e), "bad"); }
  }));
  $("#fab").addEventListener("click", () => chooser(view, app));
  if (parts[0] === "salida") { history.replaceState(null, "", "#/solicitudes"); salidaForm(view, app); }
  if (parts[0] === "traslado") { history.replaceState(null, "", "#/solicitudes"); moveForm(view, app); }
}

function chooser(view, app) {
  const m = modal(t("whatToDo"), html`<nav class="opts">
    <button type="button" class="opt" data-go="salida"><span class="opt-ic">${raw(svg(ICON.out))}</span><span><b>${t("qSalida")}</b><small>${t("salidaHelp")}</small></span></button>
    <button type="button" class="opt" data-go="traslado"><span class="opt-ic">${raw(svg(ICON.move))}</span><span><b>${t("qMove")}</b><small>${t("moveHelp")}</small></span></button></nav>`);
  $$("[data-go]", m.el).forEach((b) => b.addEventListener("click", () => { m.close(); (b.dataset.go === "salida" ? salidaForm : moveForm)(view, app); }));
}

async function salidaForm(view, app) {
  const ch = await churchOptions(app.me.church);
  const m = modal(t("qSalida"), html`<form class="stack" id="sal-form"><p class="muted">${t("salidaHelp")}</p>
    <label class="field"><span class="field-label">${t("kind")}</span><select name="kind">${options(["visita", "viaje", "vacaciones"].map((k) => [k, t("kind_" + k)]), "visita")}</select></label>
    <label class="field" id="visit-f"><span class="field-label">${t("visiting")}</span><select name="visiting">${ch}</select></label>
    <label class="field" id="dest-f" hidden><span class="field-label">${t("destination")}</span><input name="destination" maxlength="120"></label>
    <div class="two"><label class="field"><span class="field-label">${t("from")}</span><input type="date" name="from" required min="${todayISO()}"></label>
    <label class="field"><span class="field-label">${t("to")}</span><input type="date" name="to" required min="${todayISO()}"></label></div>
    <label class="field"><span class="field-label">${t("note")}</span><input name="note" maxlength="300"></label>
    <div class="row end"><button type="submit" class="primary">${t("send")}</button></div></form>`);
  const f = $("#sal-form", m.el);
  f.kind.addEventListener("change", () => { const v = f.kind.value === "visita"; $("#visit-f", m.el).hidden = !v; $("#dest-f", m.el).hidden = v; });
  f.from.addEventListener("change", () => { if (!f.to.value || f.to.value < f.from.value) f.to.value = f.from.value; });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const visit = f.kind.value === "visita";
    try { await api.salidaCreate(f.kind.value, f.from.value, f.to.value, visit ? null : f.destination.value, visit ? f.visiting.value : null, f.note.value);
      m.close(); toast(t("salidaSent")); await app.reload(); render(view, app, []); } catch (x) { toast(friendly(x), "bad"); }
  });
}

async function moveForm(view, app) {
  const ch = await churchOptions(app.me.church);
  const m = modal(t("qMove"), html`<form class="stack" id="mv-form"><p class="muted">${t("moveHelp")}</p>
    <label class="field"><span class="field-label">${t("newChurch")}</span><select name="to" required>${ch}</select></label>
    <label class="field"><span class="field-label">${t("reason")}</span><textarea name="reason" rows="3" maxlength="500"></textarea></label>
    <div class="row end"><button type="submit" class="primary">${t("send")}</button></div></form>`);
  $("#mv-form", m.el).addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await api.moveRequest(app.me.person.id, e.target.to.value, e.target.reason.value); m.close(); toast(t("moveSent")); await app.reload(); render(view, app, []); } catch (x) { toast(friendly(x), "bad"); }
  });
}
