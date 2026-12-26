// Obreros › Directorio: everyone registered as obrero in the church / zone / country, with their file.
// The local Secretaría registers a member as obrero and asks the zone for Exaltación or a move;
// the zone proposes suspensions from here too.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, todayISO, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { RANKS, rankLabel, badge, scopeOf, scopePicker, dateLine, kv, sign } from "./ob-common.js";

export async function render(view, app) {
  const scope = scopeOf(app);
  const [rows, pend] = await Promise.all([api.obrerosList(scope), api.obreroPending(scope).catch(() => [])]);
  const canRegister = app.churches().some((c) => app.canEdit(c.id));
  setHTML(view, html`${pend.length ? html`<section class="card glass stack" id="ob-pending"><h2>${t("obPendTitle")} <span class="badge warn">${pend.length}</span></h2>
    <p class="muted small">${t("obPendHelp")}</p>
    <ul class="list">${pend.map((p) => html`<li><span class="who"><strong>${p.name}</strong><small>${p.church} · ${p.need === "rank" ? t("obNeedRank") : `${rankLabel(p.rank)} · ${t("obNeedSince")}`}${p.phone ? " · " + p.phone : ""}</small></span>
      ${p.can_edit ? html`<button type="button" class="btn soft" data-pend="${p.person_id}" aria-label="${t("complete")} · ${p.name}">${t("complete")}</button>` : ""}</li>`)}</ul></section>` : ""}
  <section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}
      ${canRegister ? html`<button type="button" class="primary" id="ob-add">${t("obRegister")}</button>` : ""}</div>
    ${rows.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("name")}</th><th>${t("churchWord")}</th><th>${t("obRank")}</th><th>${t("obSince")}</th><th>${t("status")}</th><th><span class="visually-hidden">${t("actions")}</span></th></tr></thead>
      <tbody>${rows.map((o) => html`<tr>
        <td><strong>${o.name}</strong>${o.pending_docs ? html`<br><small class="badge warn">${t("obPendingDocs", { n: o.pending_docs })}</small>` : ""}</td>
        <td>${o.church}</td><td>${rankLabel(o.rank)}</td><td>${dateLine(o.since)}</td>
        <td>${o.status === "active" ? badge("approved", t("obActive")) : badge("rejected", o.status === "suspended" ? t("obSuspended") : t("obInactive"))}
          ${o.open_promotion ? html`<br><small class="badge info">${t("sPromotions")}: ${t("st_" + o.open_promotion)}</small>` : ""}</td>
        <td><button type="button" class="soft" data-file="${o.person_id}">${t("obFile")}</button></td></tr>`)}</tbody></table></div>` : empty(t("obNone"))}
  </section>`);
  const add = $("#ob-add", view);
  if (add) add.addEventListener("click", () => register(app, () => render(view, app)));
  $$("[data-pend]", view).forEach((b) => b.addEventListener("click", () => complete(pend.find((p) => p.person_id === b.dataset.pend), () => render(view, app))));
  $$("[data-file]", view).forEach((b) => b.addEventListener("click", () => openFile(app, rows.find((r) => r.person_id === b.dataset.file), () => render(view, app))));
}

// A pending jerarquía or date: the local or zone Secretaría writes what it has confirmed; the date may wait.
function complete(p, done) {
  const rank = p.need === "rank";
  const m = modal(p.name, html`<form class="stack" id="ob-comp">
    <p class="muted small">${p.church}${rank ? "" : " · " + rankLabel(p.rank)}</p>
    ${rank ? field(t("obRank"), html`<select name="rank" required>${options(RANKS.map((r) => [r, rankLabel(r)]), "", t("obPickRank"))}</select>`) : ""}
    ${field(t("obSinceRank"), rank ? html`<input type="date" name="since" max="${todayISO()}">` : html`<input type="date" name="since" max="${todayISO()}" required>`)}
    ${rank ? html`<p class="muted small">${t("obSinceLater")}</p>` : ""}
    <p class="error-box" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("save")}</button></div></form>`);
  const f = $("#ob-comp", m.el), err = $(".error-box", f);
  f.addEventListener("submit", async (e) => { e.preventDefault(); err.hidden = true;
    try { if (rank) await api.obreroSave(p.person_id, f.rank.value, f.since.value, ""); else await api.obreroSinceSet(p.person_id, f.since.value); m.close(); toast(t("obCompleted")); done(); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
}

async function register(app, done) {
  const editable = app.churches().filter((c) => app.canEdit(c.id));
  let church = editable.some((c) => c.id === app.churchId) ? app.churchId : editable[0].id;
  const m = modal(t("obRegister"), html`<form class="stack" id="ob-reg">
    <p class="muted small">${t("obRegisterHelp")}</p>
    ${editable.length > 1 ? field(t("churchWord"), html`<select name="church">${options(editable.map((c) => [c.id, c.name]), church)}</select>`) : ""}
    ${field(t("obPerson"), html`<select name="person" required></select>`)}
    ${field(t("obRank"), html`<select name="rank">${options(RANKS.slice(1).map((r) => [r, rankLabel(r)]), "ayuda")}</select>`)}
    ${field(t("obSince"), html`<input type="date" name="since" max="${todayISO()}">`)}
    <p class="muted small">${t("obSinceLater")}</p>
    ${field(t("obNotes"), html`<textarea name="notes" rows="2" maxlength="500"></textarea>`)}
    <p class="error-box" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("save")}</button></div></form>`);
  const f = $("#ob-reg", m.el), err = $(".error-box", f);
  const load = async () => { const list = await api.obreroCandidates(church);
    setHTML(f.person, list.length ? options(list.map((p) => [p.person_id, p.name]), "", t("obPickPerson")) : options([], "", t("obNoCandidates"))); };
  if (f.church) f.church.addEventListener("change", () => { church = f.church.value; load(); });
  await load();
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true;
    if (!f.person.value) { err.textContent = t("obPickPerson"); err.hidden = false; return; }
    try { await api.obreroSave(f.person.value, f.rank.value, f.since.value, f.notes.value); m.close(); toast(t("obRegistered")); done(); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

async function openFile(app, row, done) {
  const file = await api.obreroFile(row.person_id);
  const local = app.canEdit(row.church_id), zone = !!app.leadsAbove();
  const ob = file.obrero || {};
  const canAsk = app.isLocalOf(row.church_id) && ob.status === "active" && ob.rank !== "ministro" && !row.open_promotion;
  const m = modal(row.name, html`<div class="stack">
    <dl class="kvs">${kv(t("churchWord"), row.church)}${kv(t("obRank"), rankLabel(ob.rank))}${kv(t("obSince"), dateLine(ob.since))}
      ${row.email ? kv(t("email"), row.email) : ""}${row.phone ? kv(t("phone"), row.phone) : ""}</dl>
    <h3 class="sub-h">${t("obRanksHist")}</h3>
    <ul class="plain-list">${(file.ranks || []).map((r) => html`<li>${rankLabel(r.rank)} · ${dateLine(r.from_date)}${r.note ? html` <span class="muted small">· ${r.note}</span>` : ""}</li>`)}</ul>
    <h3 class="sub-h">${t("obDocs")}</h3>
    ${(file.documents || []).length ? html`<ul class="plain-list">${file.documents.map((d) => html`<li class="row between"><span>${d.name} ${d.review_status && d.review_status !== "approved" ? badge(d.review_status === "pending" ? "pending" : "rejected") : ""}</span>
      <button type="button" class="ghost" data-open="${d.id}">${t("obOpen")}</button></li>`)}</ul>` : html`<p class="muted small">${t("obNoDocs")}</p>`}
    <h3 class="sub-h">${t("obCerts")}</h3>
    ${(file.certificates || []).length ? html`<ul class="plain-list">${file.certificates.map((c) => html`<li class="row between"><span>${c.title} · ${dateLine(c.issued_at)} <small class="muted">${c.code}</small></span>
      ${c.file_id ? html`<button type="button" class="ghost" data-open="${c.file_id}">${t("obOpen")}</button>` : ""}</li>`)}</ul>` : html`<p class="muted small">${t("obNoCerts")}</p>`}
    <div class="row end wrap">
      ${local && ob.status === "active" ? html`<button type="button" class="soft" id="f-move">${t("obMove")}</button>` : ""}
      ${zone && ob.status === "active" ? html`<button type="button" class="ghost danger-text" id="f-susp">${t("obSuspend")}</button>` : ""}
      ${canAsk ? html`<button type="button" class="primary" id="f-ask">${t("obAskExalt")}</button>` : ""}</div></div>`, { wide: true });
  $$("[data-open]", m.el).forEach((b) => b.addEventListener("click", async () => { try { window.open(await api.fileUrl(b.dataset.open), "_blank", "noopener"); } catch (x) { toast(friendlyError(x, t), "bad"); } }));
  const ask = $("#f-ask", m.el); if (ask) ask.addEventListener("click", () => { m.close(); askExaltacion(app, row, done); });
  const mv = $("#f-move", m.el); if (mv) mv.addEventListener("click", () => { m.close(); askMove(app, row, done); });
  const sp = $("#f-susp", m.el); if (sp) sp.addEventListener("click", () => { m.close(); proposeSuspension(app, row, done); });
}

// ready-made reasons: the church ticks the ones that apply and may add its own words; all are sent as one text
const REASONS = ["exR1", "exR2", "exR3", "exR4", "exR5", "exR6", "exR7", "exR8"];
export function askExaltacion(app, row, done) {
  const next = RANKS[RANKS.indexOf(row.rank) + 1];
  const m = modal(t("exNew"), html`<form class="stack" id="ex-ask">
    <p class="muted small">${t("exNewHelp")}</p>
    <dl class="kvs">${kv(t("name"), row.name)}${kv(t("exFrom"), rankLabel(row.rank))}${kv(t("exTo"), rankLabel(next))}</dl>
    <fieldset class="presets"><legend>${t("exReason")}</legend><p class="muted small">${t("exReasonHelp")}</p>
      ${REASONS.map((k) => html`<label class="check"><input type="checkbox" name="preset" value="${k}"> ${t(k)}</label>`)}</fieldset>
    ${field(t("exReasonMore"), html`<textarea name="reason" rows="2" maxlength="500"></textarea>`)}
    <p class="error-box" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("exNew")}</button></div></form>`);
  const f = $("#ex-ask", m.el), err = $(".error-box", f);
  f.addEventListener("submit", async (e) => { e.preventDefault();
    const why = [...$$("[name=preset]:checked", f).map((c) => t(c.value)), f.reason.value.trim()].filter(Boolean).join(" · ");
    try { await api.promotionRequest(row.person_id, why); m.close(); toast(t("exSent")); done(); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
}

async function askMove(app, row, done) {
  const churches = (await api.churchesAll()).filter((c) => c.id !== row.church_id);
  const m = modal(t("mvNew"), html`<form class="stack" id="mv-ask">
    <dl class="kvs">${kv(t("name"), row.name)}${kv(t("churchWord"), row.church)}</dl>
    ${field(t("mvTo"), html`<select name="to" required>${options(churches.map((c) => [c.id, `${c.name} · ${c.zone || ""}`]), "", t("mvTo"))}</select>`)}
    ${field(t("mvReason"), html`<textarea name="reason" rows="2" maxlength="500"></textarea>`)}
    <p class="error-box" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("mvNew")}</button></div></form>`);
  const f = $("#mv-ask", m.el), err = $(".error-box", f);
  f.addEventListener("submit", async (e) => { e.preventDefault();
    try { await api.moveRequest(row.person_id, f.to.value, f.reason.value); m.close(); toast(t("mvSent")); done(); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
}

export function proposeSuspension(app, row, done) {
  const oneSignature = app.noOfficers((app.byId.get(row.church_id) || {}).parent_id);   // El Salvador: starts with this signature
  const m = modal(t("spNew"), html`<form class="stack" id="sp-new">
    <p class="muted small">${t("spNewHelp")}</p>
    <dl class="kvs">${kv(t("name"), row.name)}${kv(t("churchWord"), row.church)}</dl>
    ${field(t("spReason"), html`<textarea name="reason" rows="3" maxlength="2000" required></textarea>`)}
    ${field(t("spEnd"), html`<input type="date" name="end" min="${todayISO()}">`)}
    ${field(t("spLetter"), html`<textarea name="letter" rows="4" maxlength="5000"></textarea>`)}
    ${field(t("spAudience"), html`<select name="aud">${options([["local_leaders", t("spAudLeaders")], ["all_obreros", t("spAudAll")]], "local_leaders")}</select>`)}
    ${oneSignature ? html`<p class="note">${t("spNow")}</p>` : ""}
    <p class="error-box" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("sigSign")}</button></div></form>`);
  const f = $("#sp-new", m.el), err = $(".error-box", f);
  f.addEventListener("submit", async (e) => { e.preventDefault(); err.hidden = true;
    if (!f.reason.value.trim()) { err.textContent = t("errReason"); err.hidden = false; return; }
    const sig = await sign(app, t("spDoc", { name: row.name })); if (!sig) return;
    try { await api.suspensionPropose(row.person_id, f.reason.value, f.end.value, f.letter.value, f.aud.value, sig); m.close(); toast(t(oneSignature ? "spActive" : "spProposed")); done(); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
}
