// Personas › Directiva local: Encargado, Suplente, local board and society leaders of one church.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";

export async function render(view, app) {
  const churchId = app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const [held, people, fin] = await Promise.all([api.directory(null, churchId), api.people(churchId), api.financeLinks(churchId).catch(() => [])]);
  const canBoard = app.canAppointBoard(), canTop = app.leadsAbove();
  const slot = (org, title) => held.find((h) => h.organization_id === org && h.title === title);
  const row = (org, title, can, note) => {
    const h = slot(org, title);
    return html`<li><span class="who"><strong>${t("pos_" + title)}</strong><small>${h ? h.person_name + (h.contact_email ? " · " + h.contact_email : "") : t("vacant")}${note ? " · " + note : ""}</small></span>
      <span class="row">${h ? html`<span class="badge ok">${t("filled")}</span>` : html`<span class="badge warn">${t("vacant")}</span>`}
      ${can ? html`<button type="button" class="soft" data-assign="${org}|${title}">${h ? t("change") : t("assign")}</button>` : ""}
      ${can && h && title === "tesorero" && !["enviado", "ya_tiene"].includes((fin.find((f) => f.position_id === h.position_id) || {}).finance_status) ? html`<button type="button" class="ghost" data-fin="${h.position_id}">${t("finAsk")}</button>` : ""}
      ${can && h ? html`<button type="button" class="ghost" data-end="${h.position_id}">${t("endPosition")}</button>` : ""}</span></li>`;
  };
  const others = held.filter((h) => h.organization_id === churchId && h.title === "otro");
  const socs = app.societiesOf(churchId);
  setHTML(view, html`
    <section class="card glass">
      <h2>${app.churchLabel(churchId)}</h2>
      <ul class="list">
        ${row(churchId, "encargado", canTop, canTop ? "" : t("namedByZone"))}
        ${row(churchId, "suplente", canTop, canTop ? "" : t("namedByZone"))}
        ${row(churchId, "secretario", canBoard)}
        ${row(churchId, "tesorero", canBoard, financeNote(slot(churchId, "tesorero"), fin))}
        ${others.map((h) => html`<li><span class="who"><strong>${h.custom_title}</strong><small>${h.person_name}</small></span>${canBoard ? html`<button type="button" class="ghost" data-end="${h.position_id}">${t("endPosition")}</button>` : ""}</li>`)}
      </ul>
      ${canBoard ? html`<div class="row end"><button type="button" class="soft" data-assign="${churchId}|otro">+ ${t("otherPosition")}</button></div>` : ""}
    </section>
    <section class="two">${socs.map((s) => html`<div class="card glass"><h2>${s.name}</h2><ul class="list">${row(s.id, slot(s.id, "encargado") ? "encargado" : slot(s.id, "lider") ? "lider" : "encargado", false)}${row(s.id, "secretario", false)}${row(s.id, "tesorero", false)}</ul><div class="row end"><a class="btn soft" href="#/personas/sociedades">${t("bdSee")}</a></div></div>`)}</section>
    ${canBoard ? "" : html`<p class="note">${t("boardReadOnly")}</p>`}`);

  $$("[data-assign]", view).forEach((b) => b.addEventListener("click", () => {
    const [org, title] = b.dataset.assign.split("|");
    assign(app, org, title, people);
  }));
  $$("[data-end]", view).forEach((b) => b.addEventListener("click", () => endPos(app, b.dataset.end)));
  $$("[data-fin]", view).forEach((b) => b.addEventListener("click", async () => { b.disabled = true; await askFinance(b.dataset.fin); app.rerender(); }));
}

// What Finance answered for this church's Tesorero (Finance's administrator has the final say).
function financeNote(h, fin) {
  if (!h) return t("finWhenNamed");
  const f = fin.find((x) => x.position_id === h.position_id) || {};
  if (f.finance_status === "enviado") return t("finWaiting");
  if (f.finance_status === "ya_tiene") return t("finHas");
  if (f.finance_status === "error") return t("finError", { note: f.finance_note || "" });
  return t("finNotAsked");
}
async function askFinance(positionId) {
  const out = await api.financeLink(positionId).catch((x) => ({ status: "error", note: friendlyError(x, t) }));
  toast(out.status === "error" ? t("finError", { note: out.note || "" }) : out.status === "ya_tiene" ? t("finHas") : t("finSent"), out.status === "error" ? "error" : "ok");
}

export function assign(app, org, title, people) {
  const m = modal(t("assignTitle", { pos: title === "otro" ? t("otherPosition") : t("pos_" + title), org: app.orgName(org) }), html`
    <form id="af" novalidate>
      ${field(t("person"), html`<select name="person" required>${options(people.filter((p) => p.status === "active").map((p) => [p.id, app.fullName(p)]), "", t("choosePerson"))}</select>`, t("personHint"))}
      ${title === "otro" ? field(t("positionName"), html`<input name="custom" required minlength="2" maxlength="60" placeholder="${t("positionNamePh")}">`) : ""}
      ${field(t("positionEmail"), html`<input type="email" name="email" placeholder="secretario@iddioakland.org" autocomplete="off">`, t("positionEmailHint"))}
      <label class="check"><input type="checkbox" name="pub"> <span>${t("showOnPortal")}</span></label>
      ${title === "encargado" ? html`<p class="note">${t("nationalNotified")}</p>` : ""}
      <p class="error-box" id="err" role="alert" hidden></p>
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("assign")}</button></div>
    </form>`);
  const fm = $("#af", m.el);
  fm.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!fm.reportValidity()) return;
    const btn = $("[type=submit]", fm); btn.disabled = true;
    try {
      const pid = await api.positionAssign({ person_id: fm.person.value, organization_id: org, title, custom_title: fm.custom ? fm.custom.value.trim() : null, contact_email: fm.email.value.trim(), is_public: fm.pub.checked });
      m.close(); toast(t("saved"));
      // a church Tesorero: ask Finance for his access right away (Finance approves it there)
      if (title === "tesorero" && pid && (app.byId.get(org) || {}).kind === "church") await askFinance(pid);
      app.rerender();
    } catch (x) { btn.disabled = false; const err = $("#err", m.el); err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

export function endPos(app, id) {
  const m = modal(t("endPosition"), html`<form id="ef" novalidate>
    ${field(t("reason"), html`<input name="reason" required minlength="3" maxlength="200" autofocus>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="danger">${t("endPosition")}</button></div></form>`);
  const fm = $("#ef", m.el);
  fm.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!fm.reportValidity()) return;
    try { await api.positionEnd(id, fm.reason.value.trim()); m.close(); toast(t("saved")); app.rerender(); }
    catch (x) { const err = $("#err", m.el); err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
