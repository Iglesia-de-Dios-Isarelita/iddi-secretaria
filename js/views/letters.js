// Correspondencia › Cartas oficiales. A letter is signed by who sends it and goes up step by step (the database decides
// the steps): local, none; zone, the zone; national, the zone and then the nation; international, also the other countries.
import { t, getLang } from "../i18n.js";
import { html, setHTML, $, $$, esc, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";
import { scopeOf, scopePicker, sign } from "./ob-common.js";
import { askReason } from "./corr-common.js";

const TONE = { review: "warn", approved: "ok", returned: "bad", cancelled: "" };
const when = (ts) => fmtDay(String(ts).slice(0, 10), { day: "numeric", month: "short", year: "numeric" });
const who = (w) => (["zone", "country", "national", "origin"].includes(w.label) ? w.org : t("ltw_" + w.label));
const REACH = { church: ["church", "zone", "national"], zone: ["zone", "national"], national: ["national", "international"], international: ["international"] };

export async function render(view, app) {
  const at = location.hash, org = scopeOf(app), o = app.byId.get(org);
  const rows = await api.lettersList(org);
  if (location.hash !== at) return;
  const turn = rows.filter((r) => r.my_turn), rest = rows.filter((r) => !r.my_turn), by = (b) => rest.filter((r) => r.box === b);
  const item = (r) => html`<li class="click" data-id="${r.id}" tabindex="0"><span class="who grow"><strong>${r.number ? html`<span class="num-tag">${r.number}</span> ` : ""}${r.title}</strong>
      <small>${r.box === "mine" ? "" : r.origin + " · "}${t("ltr_" + r.reach)} · ${when(r.approved_at || r.sent_at)}</small>
      ${r.status === "review" && !r.my_turn && r.waiting.length ? html`<small class="muted">${t("ltWaiting", { who: r.waiting.map(who).join(" · ") })}</small>` : ""}
      ${["returned", "cancelled"].includes(r.status) && r.decision_note ? html`<small>${r.decided_name}: ${r.decision_note}</small>` : ""}</span>
    <span class="badge ${TONE[r.status]}">${t("lts_" + r.status)}</span></li>`;
  const block = (title, list) => (list.length ? html`<h2 class="sub-h">${title}</h2><ul class="list">${list.map(item)}</ul>` : "");
  const mayWrite = o && o.kind in REACH && app.canEdit(org) !== false && (app.isMaster() || (app.ctx.positions || []).some((p) => p.organization_id === org && ["encargado", "suplente", "secretario"].includes(p.title)));
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}${mayWrite ? html`<button type="button" class="primary" id="lt-new">+ ${t("ltNew")}</button>` : ""}</div>
    <p class="muted small">${t("ltHelp")}</p>
    ${turn.length ? html`<h2 class="sub-h">${t("ltTurn")}</h2><ul class="list" id="lt-turn">${turn.map(item)}</ul>` : ""}
    ${rows.length ? "" : empty(t("ltNone"))}${block(t("ltMine"), by("mine"))}${block(t("ltSteps"), by("steps"))}${block(t("ltIn"), by("in"))}</section>`);
  const again = () => render(view, app);
  const nb = $("#lt-new", view); if (nb) nb.addEventListener("click", () => form(app, o, null, again));
  $$("li[data-id]", view).forEach((li) => { const open = () => openLetter(app, li.dataset.id, org, again); li.addEventListener("click", open); li.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); }); });
}

function form(app, o, l, done) {
  const zone = app.ancestor(o.id, "zone"), noZone = !!(zone && (app.ctx.no_zone_officers || []).includes(zone.id)), nat = app.ancestor(o.id, "national");
  const one = !!nat && (app.ctx.no_zone_officers || []).some((z) => (app.byId.get(z) || {}).parent_id === nat.id);   // that country signs once
  const list = REACH[o.kind].filter((r) => !(r === "zone" && noZone));
  const help = (r) => (r === "international" ? t("lth_international") : r === "national" && o.kind === "national" ? t(one ? "lth_nat_own1" : "lth_nat_own2") : r === o.kind ? t("lth_own") : r === "zone" ? t("lth_zone") : t(o.kind === "church" && !noZone ? "lth_national_z" : "lth_national"));
  const cur = l && list.includes(l.reach) ? l.reach : list[0];
  const m = modal(l ? t("ltFix") : t("ltNew"), html`<form id="lf" class="stack" novalidate>
    ${l ? html`<p class="note">${l.decided_name}: ${l.decision_note}</p><p class="muted small">${t("ltFixNote")}</p>` : ""}
    <p class="muted small">${t("ltFrom", { org: o.name })}</p>
    <fieldset class="stack plain"><legend>${t("ltReach")}</legend>${list.map((r) => html`<label class="lt-reach"><input type="radio" name="reach" value="${r}" ${r === cur ? "checked" : ""}><span><strong>${t("ltr_" + r)}</strong><small>${help(r)}</small></span></label>`)}</fieldset>
    <div id="lt-aud">${field(t("ltAud"), html`<select name="audience">${options([["office", t("lta_office")], ["churches", t("lta_churches")]], l ? l.audience : "office")}</select>`)}</div>
    ${field(t("ltTo"), html`<input name="addressee" maxlength="200" value="${l ? l.addressee || "" : ""}" placeholder="${t("ltToPh")}">`)}
    ${field(t("ltSubject") + " *", html`<input name="title" required maxlength="200" value="${l ? l.title : ""}">`)}
    ${field(t("ltText") + " *", html`<textarea name="body" rows="9" required maxlength="20000">${l ? l.body : ""}</textarea>`)}
    ${field(t("linkWord"), html`<input type="url" name="link" value="${l ? l.link || "" : ""}" placeholder="https://…">`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("ltSignSend")}</button></div></form>`, { wide: true, keep: true });
  const f = $("#lf", m.el), err = $("#err", m.el), aud = () => { $("#lt-aud", m.el).hidden = f.reach.value === "church"; };
  $$("[name=reach]", f).forEach((r) => r.addEventListener("change", aud)); aud();
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const sig = await sign(app, t("ltDocName", { t: f.title.value.trim() })); if (!sig) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.letterSend({ id: l ? l.id : null, origin_org: o.id, reach: f.reach.value, audience: f.audience.value, addressee: f.addressee.value.trim(), title: f.title.value.trim(), body: f.body.value.trim(), link: f.link.value.trim() }, sig);
      m.close(); toast(t("ltSent")); done(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

async function openLetter(app, id, org, done) {
  let l; try { l = await api.letterGet(id, org); } catch (x) { return toast(friendlyError(x, t), "error"); }
  const turnNow = Math.min(...l.steps.filter((s) => !s.name).map((s) => s.turn));
  const m = modal(l.number || l.title, html`<div class="stack">
    <div class="row between wrap"><p class="muted small">${t("ltFrom", { org: l.origin })} · ${t("ltr_" + l.reach)} · ${when(l.approved_at || l.sent_at)}</p><span class="badge ${TONE[l.status]}">${t("lts_" + l.status)}</span></div>
    ${l.decision_note ? html`<p class="note">${l.decided_name}: ${l.decision_note}</p>` : ""}
    ${l.addressee ? html`<p>${l.addressee}</p>` : ""}${l.number ? html`<h2 class="sub-h">${l.title}</h2>` : ""}<div class="letter-body">${l.body}</div>
    ${l.link ? html`<div class="row"><a class="btn soft" href="${l.link}" target="_blank" rel="noopener">${t("openLink")}</a></div>` : ""}
    <h2 class="sub-h">${t("ltTrack")}</h2><ol class="lt-track">${l.steps.map((s) => html`<li class="${s.name ? "done" : l.status === "review" && s.turn === turnNow ? "now" : ""}"><span><strong>${who(s)}</strong>
      <small>${s.name ? `${t("ltSigned", { name: s.name })} · ${when(s.at)}` : l.status === "review" && s.turn === turnNow ? t("ltPending") : t("ltLater")}</small></span>${s.picture ? html`<img src="${s.picture}" alt="" width="120" height="40">` : ""}</li>`)}</ol>
    <div class="row between wrap"><span class="row">${l.can_cancel ? html`<button type="button" class="ghost danger-text" id="lt-cancel">${t("ltCancel")}</button>` : ""}${l.status === "approved" ? html`<button type="button" class="ghost" id="lt-print">${t("print")}</button>` : ""}</span>
      <span class="row">${l.my_turn ? html`${l.box === "mine" ? "" : html`<button type="button" class="ghost danger-text" id="lt-no">${t("ltReturn")}</button>`}<button type="button" class="primary" id="lt-yes">${t("ltApprove")}</button>` : l.can_edit ? html`<button type="button" class="primary" id="lt-fix">${t("ltFix")}</button>` : html`<button type="button" class="ghost" data-close>${t("close")}</button>`}</span></div></div>`, { wide: true });
  const on = (s, fn) => { const b = $(s, m.el); if (b) b.addEventListener("click", () => fn(b)); }, end = () => { m.close(); done(); };
  on("#lt-yes", async (b) => { const sig = await sign(app, t("ltDocName", { t: l.title })); if (!sig) return; b.disabled = true;
    try { await api.letterDecide(l.id, org, true, null, sig); toast(t("ltDone")); end(); } catch (x) { b.disabled = false; toast(friendlyError(x, t), "error"); } });
  on("#lt-no", () => askReason(t("ltReturnWhy"), t("ltReturn"), (why) => api.letterDecide(l.id, org, false, why, null), end));
  on("#lt-cancel", () => askReason(t("ltCancel"), t("ltCancel"), (why) => api.letterCancel(l.id, why), end));
  on("#lt-fix", () => { m.close(); form(app, app.byId.get(l.origin_org), l, done); });
  on("#lt-print", () => { m.close(); printLetter(l); });
}

// A plain letterhead until the church's official format arrives.
function printLetter(l) {
  const area = document.createElement("section"); area.id = "print-area"; area.className = "print-minute";
  const day = new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { dateStyle: "long" }).format(new Date(l.approved_at));
  area.innerHTML = `<header><img src="assets/logo-navy.png" alt="" width="90"><div><h1>Iglesia de Dios (Israelita)</h1><p>${esc(l.origin)} · ${esc(l.number)} · ${esc(day)}</p></div></header>
    ${l.addressee ? `<p><strong>${esc(l.addressee)}</strong></p>` : ""}<h2>${esc(l.title)}</h2><div class="pre">${esc(l.body)}</div>
    <div class="lt-signs">${l.steps.filter((s) => s.name).map((s) => `<span>${s.picture ? `<img src="${esc(s.picture)}" alt="" width="180" height="60">` : ""}<b>${esc(s.name)}</b>${esc(s.role || "")}<br>${esc(when(s.at))}</span>`).join("")}</div>`;
  document.body.append(area); document.body.classList.add("printing");
  const done = () => { area.remove(); document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done); setTimeout(() => window.print(), 50);
}
