// Inicio: the credential (rank, church, active), the next preaching to answer, quick actions and notices.
import { t, friendly } from "../i18n.js";
import { html, raw, setHTML, $, $$, fmtDate } from "../../../js/util.js";
import { modal, toast, empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { svg, ICON, initials } from "../main.js";
import { rankLabel, svcLabel, timeLabel, longDate, credentialId } from "./common.js";

export function credential(me) {
  const name = `${me.person.first_name} ${me.person.last_name}`;
  return html`<section class="cred" aria-label="${t("credential")}">
    <span class="cred-av" aria-hidden="true">${initials(name)}</span>
    <div class="cred-body"><strong class="cred-name">${t("hermanoCap")} ${name}</strong>
      <span class="cred-rank">${rankLabel(me.rank)} · ${me.church}</span>
      <span class="cred-place">${me.zone || ""}</span>
      <span class="cred-ok">${raw(svg("M20 6 9 17l-5-5", 14))}${t("active")} · ${t("canPreach")}</span></div>
    <button type="button" class="cred-code" id="cred-code" aria-label="${t("showCode")}"><img src="/assets/emblem-navy.png" alt="" width="40" height="42"><span>${credentialId(me.person.id)}</span></button>
  </section>`;
}
export function wireCredential(me) {
  const b = $("#cred-code"); if (!b) return;
  b.addEventListener("click", () => modal(t("codeTitle"), html`<div class="cred-big">
    <p class="cred-name">${me.person.first_name} ${me.person.last_name}</p>
    <p>${rankLabel(me.rank)} ${t("since", { d: fmtDate(me.since) })}</p><p>${me.church} · ${me.zone || ""}</p>
    <p class="cred-id">${credentialId(me.person.id)}</p><span class="badge ok">${t("active")} · ${t("canPreach")}</span>
    <p class="muted small">${t("codeHelp")}</p></div>`));
}

export function preachCard(a, { big = false } = {}) {
  return html`<article class="preach${big ? " big" : ""}" data-id="${a.id}">
    <div class="preach-when">${big ? html`<span class="lbl">${t("nextPreaching")}</span>` : ""}<strong>${longDate(a.service_date)}${a.service_time ? " · " + timeLabel(a.service_time) : ""}</strong></div>
    <p class="preach-where">${a.church} · ${svcLabel(a.service_type)}${a.note ? html`<br>${a.note}` : ""}</p>
    ${a.status === "pendiente" ? html`<div class="row"><button type="button" class="primary" data-accept="${a.id}">${t("accept")}</button><button type="button" class="ghost line" data-decline="${a.id}">${t("decline")}</button></div>`
      : html`<span class="badge ok">${t("accepted")}</span>`}
  </article>`;
}
export function wirePreach(scope, app, after) {
  $$("[data-accept]", scope).forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    try { await api.preachingAnswer(b.dataset.accept, true); toast(t("acceptedNote")); await app.reload(); after(); } catch (e) { b.disabled = false; toast(friendly(e), "bad"); }
  }));
  $$("[data-decline]", scope).forEach((b) => b.addEventListener("click", () => {
    const m = modal(t("declineTitle"), html`<form class="stack" id="dec-form"><p class="muted">${t("declineHelp")}</p>
      <label class="field"><span class="field-label">${t("declineNote")}</span><textarea name="note" rows="3" required></textarea></label>
      <div class="row end"><button type="submit" class="primary">${t("send")}</button></div></form>`);
    $("#dec-form", m.el).addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api.preachingAnswer(b.dataset.decline, false, e.target.note.value); m.close(); toast(t("declined")); await app.reload(); after(); } catch (x) { toast(friendly(x), "bad"); }
    });
  }));
}

export async function render(view, app) {
  await app.reload();
  const me = app.me;
  const next = (me.preaching || [])[0];
  const quick = [["out", "qSalida", "#/solicitudes/salida"], ["move", "qMove", "#/solicitudes/traslado"], ["book", "qLibrary", "#/mas/biblioteca"], ["check", "qCheck", "#/mas"]];
  const unread = (me.notices || []).some((n) => !n.read);
  setHTML(view, html`
    ${credential(me)}
    <section class="card glass">${next ? preachCard(next, { big: true }) : html`<span class="lbl">${t("nextPreaching")}</span>${empty(t("noPreaching"))}`}</section>
    <section class="tiles">${quick.map(([ic, k, href]) => html`<a class="tile glass" href="${href}"><span class="tile-ic">${raw(svg(ICON[ic], 21))}</span>${t(k)}</a>`)}</section>
    <section class="card glass">
      <div class="row between"><h2>${t("notices")}</h2>${unread ? html`<button type="button" class="link-btn" id="read-all">${t("markRead")}</button>` : ""}</div>
      ${(me.notices || []).length ? html`<ul class="list">${me.notices.slice(0, 6).map((n) => html`<li class="${n.read ? "" : "unread"}"><span class="dot" aria-hidden="true"></span><div><strong>${n.title}</strong>${n.body ? html`<small>${n.body}</small>` : ""}<small>${fmtDate(n.at)}</small></div></li>`)}</ul>` : empty(t("noNotices"))}
    </section>`);
  wireCredential(me);
  wirePreach(view, app, () => render(view, app));
  const ra = $("#read-all"); if (ra) ra.addEventListener("click", async () => { await api.noticesRead().catch(() => {}); render(view, app); });
}
