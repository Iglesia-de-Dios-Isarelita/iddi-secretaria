// Correspondencia › Circulares: received by the chosen church (open, acknowledge) and, for a zone, country or the
// international office, sent ones with who has acknowledged and who has not.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { publishOrgs, churchesUnder, askReason, openFile, MAX_FILE } from "./corr-common.js";

const when = (ts) => fmtDay(ts.slice(0, 10), { day: "numeric", month: "short", year: "numeric" });
let tab = null, sender = null;

export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  const pubs = publishOrgs(app), churchId = app.churchId;
  if (!tab) tab = churchId ? "in" : "out";
  if (tab === "out" && !pubs.length) tab = "in";
  if (!sender || !pubs.some((o) => o.id === sender)) sender = pubs[0] ? pubs[0].id : null;
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const tabs = pubs.length ? html`<nav class="seg" aria-label="${t("sCirculars")}"><button type="button" data-tab="in" aria-pressed="${tab === "in"}">${t("received")}</button><button type="button" data-tab="out" aria-pressed="${tab === "out"}">${t("sent")}</button></nav>` : "";
  if (tab === "in") {
    if (!churchId) return setHTML(view, html`<section class="card glass stack">${tabs}${empty(t("chooseChurchFirst"))}</section>`), wireTabs(view, app);
    const rows = await api.circularsInbox(churchId);
    if (location.hash !== at) return;
    const pending = rows.filter((r) => !r.ack_at && !r.withdrawn_at).length;
    setHTML(view, html`<section class="card glass stack">
      <div class="row between">${tabs || html`<p class="muted" style="margin:0">${t("circularsHelpIn")}</p>`}<span class="row">${exportButtons()}</span></div>
      ${pending ? html`<p class="note">${t("circularsPending", { n: pending })}</p>` : ""}
      ${rows.length ? html`<ul class="list">${rows.map((r) => html`<li class="click" data-id="${r.id}" tabindex="0">
        <span class="who grow"><strong><span class="num-tag">${r.number}</span> ${r.title}</strong><small>${r.org_name} · ${when(r.sent_at)}${r.ack_by ? " · " + t("answerBy", { d: fmtDay(r.ack_by, { day: "numeric", month: "short" }) }) : ""}</small></span>
        ${r.withdrawn_at ? html`<span class="badge">${t("withdrawn")}</span>` : r.ack_at ? html`<span class="badge ok">${t("acknowledged")}</span>` : html`<span class="badge warn">${r.read_at ? t("notAcknowledged") : t("newWord")}</span>`}</li>`)}</ul>`
        : empty(t("noCirculars"))}</section>`);
    wireTabs(view, app);
    $$("li[data-id]", view).forEach((li) => { const open = () => readDialog(app, rows.find((r) => r.id === li.dataset.id), churchId, () => render(view, app));
      li.addEventListener("click", open); li.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); }); });
    wireExport(view, () => ({ title: t("sCirculars") + " · " + t("received"), subtitle: app.churchLabel(churchId), columns: [t("docNumber"), t("title"), t("fromWord"), t("date"), t("statusWord")],
      rows: rows.map((r) => [r.number, r.title, r.org_name, r.sent_at.slice(0, 10), r.withdrawn_at ? t("withdrawn") : r.ack_at ? t("acknowledged") : t("notAcknowledged")]) }));
    return;
  }
  const rows = (await api.circularsSent(sender)).filter((r) => r.organization_id === sender);
  if (location.hash !== at) return;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between">${tabs}<span class="row">${pubs.length > 1 ? html`<label class="sr-only" for="sender">${t("fromWord")}</label><select id="sender">${options(pubs.map((o) => [o.id, o.name]), sender)}</select>` : ""}${exportButtons()}<button type="button" class="primary" id="new">+ ${t("newCircular")}</button></span></div>
    ${rows.length ? html`<ul class="list">${rows.map((r) => html`<li class="click" data-id="${r.id}" tabindex="0">
      <span class="who grow"><strong><span class="num-tag">${r.number}</span> ${r.title}</strong><small>${when(r.sent_at)}${r.sent_by_name ? " · " + r.sent_by_name : ""}${r.audience === "chosen" ? " · " + t("chosenChurches") : ""}</small></span>
      ${r.withdrawn_at ? html`<span class="badge">${t("withdrawn")}</span>` : html`<span class="ack-meter" title="${t("ackOf", { n: r.acknowledged, of: r.churches })}"><meter min="0" max="${r.churches}" value="${r.acknowledged}"></meter><small>${r.acknowledged}/${r.churches}</small></span>`}</li>`)}</ul>`
      : empty(t("noSent"))}</section>`);
  wireTabs(view, app);
  const sel = $("#sender", view); if (sel) sel.addEventListener("change", () => { sender = sel.value; render(view, app); });
  $("#new", view).addEventListener("click", () => sendForm(app, pubs, sender, () => render(view, app)));
  $$("li[data-id]", view).forEach((li) => { const open = () => sentDialog(rows.find((r) => r.id === li.dataset.id), () => render(view, app));
    li.addEventListener("click", open); li.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); }); });
  wireExport(view, () => ({ title: t("sCirculars") + " · " + t("sent"), subtitle: app.orgName(sender), columns: [t("docNumber"), t("title"), t("date"), t("acknowledged")],
    rows: rows.map((r) => [r.number, r.title, r.sent_at.slice(0, 10), `${r.acknowledged}/${r.churches}`]) }));
}

function wireTabs(view, app) { $$("[data-tab]", view).forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; render(view, app); })); }

function attachments(r) {
  return html`${r.has_file || r.link ? html`<div class="row">${r.has_file ? html`<button type="button" class="soft" data-open="${r.file_id}">📎 ${r.file_name || t("openWord")}</button>` : ""}${r.link ? html`<a class="btn soft" href="${r.link}" target="_blank" rel="noopener">${t("openLink")}</a>` : ""}</div>` : ""}`;
}

function readDialog(app, r, churchId, onDone) {
  if (!r.read_at && r.can_ack) api.circularMarkRead(r.id, churchId).catch(() => {});
  const m = modal(`${r.number} · ${r.title}`, html`<div class="stack">
    <p class="muted small">${r.org_name} · ${when(r.sent_at)}${r.sent_by_name ? " · " + r.sent_by_name : ""}</p>
    ${r.withdrawn_at ? html`<p class="error-box">${t("withdrawnNote", { why: r.withdrawn_reason || "" })}</p>` : ""}
    <div class="letter-body">${r.body}</div>${attachments(r)}
    ${r.ack_at ? html`<p class="note">${t("ackDone", { name: r.ack_name || "", d: when(r.ack_at) })}${r.ack_note ? " — " + r.ack_note : ""}</p>`
      : !r.withdrawn_at && r.can_ack ? html`<form id="af" class="stack">${field(t("ackNote"), html`<input name="note" maxlength="1000" placeholder="${t("ackNotePh")}">`)}
        <div class="row end"><button type="button" class="ghost" data-close>${t("close")}</button><button type="submit" class="primary">✓ ${t("acknowledge")}</button></div></form>` : ""}</div>`, { wide: true });
  $$("[data-open]", m.el).forEach((b) => b.addEventListener("click", () => openFile(b.dataset.open)));
  const f = $("#af", m.el);
  if (f) f.addEventListener("submit", async (e) => { e.preventDefault(); const b = $("[type=submit]", f); b.disabled = true;
    try { await api.circularAck(r.id, churchId, f.note.value.trim()); r.read_at = r.read_at || "now"; m.close(); toast(t("ackSaved")); onDone(); } catch (x) { b.disabled = false; toast(friendlyError(x, t), "error"); } });
  m.el.addEventListener("close", () => { if (!r.read_at) onDone(); }, { once: true });
}

async function sentDialog(r, onDone) {
  const targets = await api.circularTargets(r.id);
  const m = modal(`${r.number} · ${r.title}`, html`<div class="stack">
    <p class="muted small">${when(r.sent_at)}${r.sent_by_name ? " · " + r.sent_by_name : ""}${r.ack_by ? " · " + t("answerBy", { d: fmtDay(r.ack_by, { day: "numeric", month: "short" }) }) : ""}</p>
    ${r.withdrawn_at ? html`<p class="error-box">${t("withdrawnNote", { why: r.withdrawn_reason || "" })}</p>` : ""}
    <div class="letter-body">${r.body}</div>${attachments(r)}
    <h3 class="sub-h">${t("ackOf", { n: r.acknowledged, of: r.churches })}</h3>
    <div class="table-wrap"><table><thead><tr><th>${t("churchWord")}</th><th>${t("zoneWord")}</th><th>${t("statusWord")}</th></tr></thead><tbody>
      ${targets.map((x) => html`<tr><td>${x.church}</td><td>${x.zone || ""}</td><td>${x.ack_at ? html`<span class="badge ok">✓ ${when(x.ack_at)}</span> <small class="muted">${x.ack_name || ""}${x.ack_note ? " — " + x.ack_note : ""}</small>` : x.read_at ? html`<span class="badge warn">${t("readNotAck")}</span>` : html`<span class="badge">${t("notOpened")}</span>`}</td></tr>`)}
    </tbody></table></div>
    <div class="row between">${r.can_edit && !r.withdrawn_at ? html`<button type="button" class="ghost danger-text" id="wd">${t("withdrawCircular")}</button>` : html`<span></span>`}<button type="button" class="ghost" data-close>${t("close")}</button></div></div>`, { wide: true });
  $$("[data-open]", m.el).forEach((b) => b.addEventListener("click", () => openFile(b.dataset.open)));
  const wd = $("#wd", m.el); if (wd) wd.addEventListener("click", () => askReason(t("withdrawCircular"), t("withdrawCircular"), (why) => api.circularWithdraw(r.id, why), () => { m.close(); onDone(); }));
}

function sendForm(app, pubs, from, onDone) {
  const m = modal(t("newCircular"), html`<form id="cf" class="stack" novalidate>
    ${pubs.length > 1 ? field(t("fromWord") + " *", html`<select name="organization_id">${options(pubs.map((o) => [o.id, o.name]), from)}</select>`) : html`<input type="hidden" name="organization_id" value="${from}">`}
    ${field(t("title") + " *", html`<input name="title" required maxlength="200">`)}
    ${field(t("circularText") + " *", html`<textarea name="body" rows="7" required maxlength="20000"></textarea>`)}
    <fieldset class="stack plain"><legend>${t("sendTo")}</legend>
      <label class="check-inline"><input type="radio" name="audience" value="all" checked> <span id="all-l"></span></label>
      <label class="check-inline"><input type="radio" name="audience" value="chosen"> ${t("chosenChurches")}</label>
      <div id="pick" class="check-list" hidden></div></fieldset>
    <div class="grid2">${field(t("answerByLabel"), html`<input type="date" name="ack_by" min="${today()}">`, t("answerByHint"))}
      ${field(t("linkWord"), html`<input type="url" name="link" placeholder="https://…">`)}</div>
    ${field(t("attachFile"), html`<input type="file" name="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png">`, t("presentationFileHint"))}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("sendCircular")}</button></div></form>`, { wide: true });
  const f = $("#cf", m.el), pick = $("#pick", m.el);
  const fill = () => { const list = churchesUnder(app, f.organization_id.value);
    $("#all-l", m.el).textContent = t("allChurchesN", { n: list.length });
    pick.innerHTML = ""; list.forEach((c) => { const l = document.createElement("label"); l.className = "check-row"; const i = document.createElement("input"); i.type = "checkbox"; i.name = "church"; i.value = c.id;
      const s = document.createElement("span"); s.textContent = c.name; const z = document.createElement("small"); z.className = "muted"; z.textContent = app.orgName(c.parent_id); l.append(i, s, z); pick.append(l); }); };
  fill(); if (f.organization_id.tagName === "SELECT") f.organization_id.addEventListener("change", fill);
  $$("[name=audience]", f).forEach((r) => r.addEventListener("change", () => { pick.hidden = f.audience.value !== "chosen"; }));
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const err = $("#err", m.el); err.hidden = true;
    const chosen = $$("[name=church]:checked", f).map((i) => i.value);
    if (f.audience.value === "chosen" && !chosen.length) { err.textContent = t("errChooseChurch"); err.hidden = false; return; }
    const btn = $("[type=submit]", f); btn.disabled = true;
    try {
      const org = f.organization_id.value, file = f.file.files[0];
      let file_id = null; if (file) { if (file.size > MAX_FILE) throw new Error(t("docTooBig")); file_id = await api.fileUpload("circular", { org }, file); }
      await api.circularSend({ organization_id: org, title: f.title.value.trim(), body: f.body.value.trim(), audience: f.audience.value, churches: chosen, ack_by: f.ack_by.value || null, link: f.link.value.trim(), file_id });
      m.close(); toast(t("circularSent")); onDone();
    } catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
