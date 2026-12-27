// The structure (directiva) of a sociedad or departamento: Encargado on top, Secretario and Tesorero, then the optional
// ones (Departamento espiritual, Departamento social…). The Encargado de sociedad names them; when his Secretario
// chooses, it waits for the Encargado local. The database decides which of the two happens.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";
import { endPos } from "./board.js";

const CORE = ["encargado", "secretario", "tesorero"], WRITE = "__write";
const PRESET = ["bdSpiritual", "bdSocial"];
export const roleName = (r) => (r.title === "otro" ? r.custom_title : t("pos_" + (r.title === "lider" ? "encargado" : r.title)));
const same = (a, b) => (a.title === "otro" ? b.title === "otro" && (a.custom_title || "").toLowerCase() === (b.custom_title || "").toLowerCase() : (a.title === "lider" ? "encargado" : a.title) === (b.title === "lider" ? "encargado" : b.title));

export async function boardPanel(host, app, orgId, onDone) {
  let b; try { b = await api.boardGet(orgId); } catch (x) { return setHTML(host, html`<p class="error-box">${friendlyError(x, t)}</p>`); }
  const may = b.can_name || b.can_propose, extra = [];
  [...b.held, ...b.proposals].forEach((r) => { if (!CORE.includes(r.title) && r.title !== "lider" && !extra.some((e) => same(e, r))) extra.push({ title: r.title, custom_title: r.custom_title }); });
  const card = (slot, i) => {
    const h = b.held.find((x) => same(slot, x)), p = b.proposals.find((x) => same(slot, x)), top = slot.title === "encargado", can = top ? b.can_name_leader : may;
    return html`<li class="bd-card${h ? "" : " empty"}"><span class="bd-role">${roleName(slot)}</span><strong>${h ? h.person : t("vacant")}</strong>
      ${h && h.contact_email ? html`<small>${h.contact_email}</small>` : ""}
      ${top && !can ? html`<small>${t("bdTopBy")}</small>` : ""}
      ${p && p.status === "pending" ? html`<span class="badge warn">${t("bdWaiting", { name: p.person })}</span>` : p ? html`<small class="bd-no">${t("bdRejected", { name: p.person, why: p.note || "" })}</small>` : ""}
      ${can ? html`<span class="row"><button type="button" class="soft small-btn" data-set="${i}">${h ? t("change") : t("assign")}</button>${h && (top ? b.can_name_leader : b.can_name) ? html`<button type="button" class="ghost small-btn" data-end="${h.position_id}">${t("endPosition")}</button>` : ""}</span>` : ""}</li>`; };
  const slots = [...CORE.map((title) => ({ title })), ...extra];
  setHTML(host, html`<div class="stack">
    ${may ? html`<p class="muted small">${t(b.can_name ? "bdHelpName" : "bdHelpPropose")}</p>` : ""}
    <div class="bd"><ul class="bd-row one">${card(slots[0], 0)}</ul><ul class="bd-row two">${card(slots[1], 1)}${card(slots[2], 2)}</ul>
      ${extra.length || may ? html`<ul class="bd-row more">${extra.map((s, k) => card(s, k + 3))}${may ? html`<li class="bd-add"><button type="button" id="bd-new">+ ${t("bdAdd")}</button><small>${t("bdAddHint")}</small></li>` : ""}</ul>` : ""}</div>
    ${b.completed_at ? html`<p class="muted small">✓ ${t("bdComplete", { d: fmtDay(b.completed_at.slice(0, 10), { day: "numeric", month: "long", year: "numeric" }) })}</p>` : ""}</div>`);
  const done = () => (onDone ? onDone() : boardPanel(host, app, orgId, onDone));
  $$("[data-set]", host).forEach((x) => x.addEventListener("click", () => choose(app, orgId, b, slots[Number(x.dataset.set)], done)));
  $$("[data-end]", host).forEach((x) => x.addEventListener("click", () => endPos(app, x.dataset.end)));
  const nb = $("#bd-new", host); if (nb) nb.addEventListener("click", () => choose(app, orgId, b, null, done));
}

async function choose(app, orgId, b, slot, done) {
  const churchId = (app.byId.get(orgId) || {}).parent_id;
  let people; try { people = (await api.dutyPeople(churchId, orgId)).filter((p) => p.own); } catch (x) { return toast(friendlyError(x, t), "error"); }
  const direct = slot && slot.title === "encargado" ? b.can_name_leader : b.can_name, free = PRESET.map((k) => t(k)).filter((n) => !b.held.some((h) => h.title === "otro" && (h.custom_title || "").toLowerCase() === n.toLowerCase()));
  const m = modal(slot ? `${roleName(slot)} · ${b.name}` : t("bdAdd"), html`<form id="bf" class="stack" novalidate>
    ${slot ? "" : html`${field(t("bdWhich") + " *", html`<select name="which">${options([...free.map((n) => [n, n]), ...(b.held.some((h) => h.title === "ayudante") ? [] : [["@ayudante", t("pos_ayudante")]]), [WRITE, t("bdOther")]], free[0] || "@ayudante")}</select>`)}
      <div id="bd-name" hidden>${field(t("name") + " *", html`<input name="custom" minlength="2" maxlength="60" placeholder="${t("bdOtherPh")}">`)}</div>`}
    ${field(t("person") + " *", html`<select name="person" required>${options(people.map((p) => [p.id, p.name]), "", t("choosePerson"))}</select>`)}
    ${field(t("positionEmail"), html`<input type="email" name="email" autocomplete="off">`, t("bdEmailHint"))}
    ${direct ? "" : html`<p class="note">${t("bdWillWait")}</p>`}<p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${direct ? t("assign") : t("bdSend")}</button></div></form>`);
  const f = $("#bf", m.el), err = $("#err", m.el);
  const sync = () => { const w = f.which && f.which.value === WRITE; if (f.custom) { $("#bd-name", m.el).hidden = !w; f.custom.required = w; } }; if (f.which) { f.which.addEventListener("change", sync); sync(); }
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    const w = slot || (f.which.value === "@ayudante" ? { title: "ayudante" } : { title: "otro", custom_title: f.which.value === WRITE ? f.custom.value.trim() : f.which.value });
    try { const r = await api.boardSet({ organization_id: orgId, person_id: f.person.value, title: w.title, custom_title: w.custom_title || null, contact_email: f.email.value.trim() }); m.close(); toast(t(r === "proposed" ? "bdSent" : "saved")); done(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

/** What the sociedades' secretaries chose and the Encargado local has to approve. */
export function pendingBox(list) {
  if (!list.length) return "";
  return html`<section class="card glass stack" id="bd-pending"><h2>${t("bdPending")}</h2><ul class="list">${list.map((p) => html`<li data-prop="${p.id}"><span class="who grow"><strong>${p.person}</strong><small>${roleName(p)} · ${p.org_name}</small>
      <small class="muted">${t("bdBy", { name: p.by_name || "" })}${p.now_person ? " · " + t("bdNow", { name: p.now_person }) : ""}</small></span>
    ${p.can_decide ? html`<span class="row"><button type="button" class="ghost danger-text" data-no>${t("bdNo")}</button><button type="button" class="primary" data-yes>${t("bdYes")}</button></span>` : html`<span class="badge warn">${t("bdWaitsLocal")}</span>`}</li>`)}</ul></section>`;
}
export function wirePending(view, askReason, done) {
  const id = (x) => x.closest("[data-prop]").dataset.prop;
  $$("[data-prop] [data-yes]", view).forEach((x) => x.addEventListener("click", async () => { x.disabled = true; try { await api.boardDecide(id(x), true, null); toast(t("bdApproved")); done(); } catch (e) { x.disabled = false; toast(friendlyError(e, t), "error"); } }));
  $$("[data-prop] [data-no]", view).forEach((x) => x.addEventListener("click", () => askReason(t("bdNo"), t("bdNo"), (why) => api.boardDecide(id(x), false, why), done)));
}
