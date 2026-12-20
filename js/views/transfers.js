// Personas › Traslados: moving a member to another church. The sending church asks, the receiving church accepts
// (or says why not); on acceptance the record moves with its history, without making a second record.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { askReason } from "./corr-common.js";
import { exportButtons, wireExport } from "../lists.js";
import { fmtDay } from "../dates.js";

const day = (ts) => (ts ? fmtDay(String(ts).slice(0, 10), { day: "numeric", month: "short", year: "numeric" }) : "");
const badge = (s) => html`<span class="badge ${s === "aceptado" ? "ok" : s === "pendiente" ? "info" : s === "rechazado" ? "bad" : "muted"}">${t("tr_" + s)}</span>`;

export async function render(view, app) {
  const at = location.hash;
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const canEdit = app.canEdit(churchId);
  const rows = await api.transfersList(churchId);
  if (location.hash !== at) return;
  const incoming = rows.filter((r) => r.status === "pendiente" && r.direction === "in");
  const waiting = rows.filter((r) => r.status === "pendiente" && r.direction === "out");
  const done = rows.filter((r) => r.status !== "pendiente");
  const who = (r) => html`<a href="#/personas/miembros/${r.person_id}">${r.person}</a>`;
  setHTML(view, html`
    <section class="card glass stack">
      <div class="row between"><div><h2>${t("trIncoming")}${incoming.length ? html` <span class="badge">${incoming.length}</span>` : ""}</h2><p class="muted small">${t("trIncomingHelp")}</p></div>
        ${canEdit ? html`<button type="button" class="primary" id="new">+ ${t("trNew")}</button>` : ""}</div>
      ${incoming.length ? html`<ul class="list">${incoming.map((r) => html`<li><span class="who"><strong>${r.person}</strong>
          <small>${t("trFrom", { church: r.from_name })} · ${t("trAskedBy", { name: r.requested_name || "—", d: day(r.requested_at) })}${r.note ? " · " + r.note : ""}</small></span>
          ${r.can_decide ? html`<span class="row"><button type="button" class="ghost" data-no="${r.id}">${t("trReject")}</button><button type="button" class="primary" data-yes="${r.id}">${t("trAccept")}</button></span>` : badge(r.status)}</li>`)}</ul>`
        : empty(t("trNoIncoming"))}
    </section>
    <section class="card glass stack"><h2>${t("trWaiting")}</h2>
      ${waiting.length ? html`<ul class="list">${waiting.map((r) => html`<li><span class="who"><strong>${who(r)}</strong><small>${t("trTo", { church: r.to_name })} · ${day(r.requested_at)}${r.note ? " · " + r.note : ""}</small></span>
          ${r.can_cancel ? html`<button type="button" class="ghost" data-cancel="${r.id}">${t("cancelRequest")}</button>` : badge(r.status)}</li>`)}</ul>` : empty(t("trNoWaiting"))}
    </section>
    <section class="card glass stack"><div class="row between"><h2>${t("trHistory")}</h2>${exportButtons()}</div>
      ${done.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("person")}</th><th>${t("trFromCol")}</th><th>${t("trToCol")}</th><th>${t("status")}</th><th>${t("trAskedCol")}</th><th>${t("trDecidedCol")}</th></tr></thead>
        <tbody>${done.map((r) => html`<tr><td>${r.direction === "in" && r.status === "aceptado" ? who(r) : r.person}</td><td>${r.from_name}</td><td>${r.to_name}</td><td>${badge(r.status)}</td><td>${day(r.requested_at)}</td>
          <td>${day(r.decided_at)}${r.decided_name ? html`<br><small class="muted">${r.decided_name}</small>` : ""}${r.decision_note ? html`<br><small class="muted">${r.decision_note}</small>` : ""}</td></tr>`)}</tbody></table></div>`
        : empty(t("trNoHistory"))}
    </section>`);
  const again = () => render(view, app);
  const n = $("#new", view); if (n) n.addEventListener("click", () => transferForm(app, churchId, null, again));
  $$("[data-yes]", view).forEach((b) => b.addEventListener("click", () => accept(rows.find((r) => r.id === b.dataset.yes), again)));
  $$("[data-no]", view).forEach((b) => b.addEventListener("click", () => askReason(t("trReject"), t("trReject"), (reason) => api.transferDecide(b.dataset.no, false, reason), again)));
  $$("[data-cancel]", view).forEach((b) => b.addEventListener("click", () => askReason(t("cancelRequest"), t("cancelRequest"), (reason) => api.transferCancel(b.dataset.cancel, reason), again)));
  wireExport(view, () => ({ title: t("sTransfers"), subtitle: app.churchLabel(churchId), columns: [t("person"), t("trFromCol"), t("trToCol"), t("status"), t("trAskedCol"), t("trDecidedCol"), t("hReason")],
    rows: rows.map((r) => [r.person, r.from_name, r.to_name, t("tr_" + r.status), String(r.requested_at || "").slice(0, 10), String(r.decided_at || "").slice(0, 10), r.decision_note || r.note || ""]) }));
}

function accept(r, onDone) {
  const m = modal(t("trAccept"), html`<form id="af" class="stack" novalidate>
    <p>${t("trAcceptQ", { name: r.person, church: r.from_name })}</p>
    <ul class="muted small bullets"><li>${t("trAcceptMoves")}</li><li>${t("trAcceptEnds")}</li><li>${t("trAcceptFamily")}</li></ul>
    ${field(t("notes"), html`<input name="note" maxlength="300">`)}
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("trAccept")}</button></div></form>`);
  $("#af", m.el).addEventListener("submit", async (e) => {
    e.preventDefault(); const btn = $("[type=submit]", e.target); btn.disabled = true;
    try { await api.transferDecide(r.id, true, e.target.note.value.trim()); m.close(); toast(t("trAccepted")); onDone(); }
    catch (x) { btn.disabled = false; toast(friendlyError(x, t), "error"); }
  });
}

/** Ask another church to receive a member. Also opened from the member's page with the person already chosen. */
export async function transferForm(app, churchId, person, onDone) {
  const [people, churches] = await Promise.all([person ? [person] : api.people(churchId), api.churchesAll()]);
  const active = people.filter((p) => p.status === "active").sort((a, b) => app.fullName(a).localeCompare(app.fullName(b)));
  const others = churches.filter((c) => c.id !== churchId);
  // group the churches by country and zone, so the list stays readable as it grows
  const groups = [...new Set(others.map((c) => [c.country, c.zone].filter(Boolean).join(" › ")))];
  const m = modal(t("trNew"), html`<form id="tf" class="stack" novalidate>
    ${field(t("person") + " *", html`<select name="person" required ${person ? "disabled" : ""}>${options(active.map((p) => [p.id, app.fullName(p)]), person ? person.id : "", t("choose"))}</select>`)}
    ${field(t("trToChurch") + " *", html`<select name="to" required><option value="">${t("choose")}</option>${groups.map((g) => html`<optgroup label="${g || t("otherWord")}">${others.filter((c) => [c.country, c.zone].filter(Boolean).join(" › ") === g).map((c) => html`<option value="${c.id}">${c.name}</option>`)}</optgroup>`)}</select>`)}
    ${field(t("notes"), html`<textarea name="note" rows="2" maxlength="1000" placeholder="${t("trNotePh")}"></textarea>`)}
    <p class="muted small">${t("trHow")}</p>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("trSend")}</button></div></form>`);
  const f = $("#tf", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.transferRequest(person ? person.id : f.person.value, f.to.value, f.note.value.trim()); m.close(); toast(t("trSent")); onDone(); }
    catch (x) { btn.disabled = false; $("#err", m.el).textContent = friendlyError(x, t); $("#err", m.el).hidden = false; }
  });
}
