// Publicar anuncios: people in charge write announcements for members; they go live once their level approves them.
import { t, friendly } from "../i18n.js";
import { html, raw, setHTML, $, $$, esc, fmtDate, fmtDateTime, todayISO } from "../../../js/util.js";
import { modal, toast, empty, field, options } from "../../../js/ui.js";
import * as api from "../api.js";
import { kindLabel, socLabel } from "./common.js";

const BADGE = { draft: "muted", pending: "warn", published: "ok", rejected: "bad", withdrawn: "muted" };

export async function render(view, app) {
  const list = await api.annList();
  const writeOrgs = app.ctx.write_orgs || [];
  setHTML(view, html`
    <section class="card glass">
      <div class="row between"><p class="muted" style="margin:0;max-width:70ch">${t("publishHelp")}</p>
        ${writeOrgs.length ? html`<button type="button" class="primary" id="new">${t("newAnn")}</button>` : html`<span class="muted small">${t("noWriteOrgs")}</span>`}</div>
      <p class="note" style="margin-top:12px">${t("rulesNote")}</p>
    </section>
    <section class="card glass">${list.length ? html`<div>${list.map((a) => html`<div class="req" data-ann="${a.id}">
      <div class="status-row"><span class="row" style="gap:6px"><span class="badge ${BADGE[a.status]}">${t("an_" + a.status)}</span>
        <span class="badge">${kindLabel(a.org_kind)} · ${a.org_name}</span>${a.society_subtype ? html`<span class="badge ok">${t("forSociety", { s: socLabel(a.society_subtype) })}</span>` : ""}</span>
        <span class="muted small">${t("by", { name: a.author })} · ${fmtDateTime(a.published_at || a.updated_at)}</span></div>
      <h3 style="font-size:16px">${a.title}</h3><p>${a.body}</p>
      ${a.approvals.length ? html`<span class="muted small">${t("approvedBy", { list: a.approvals.map((x) => `${x.name} (${t("pos_" + x.as)})`).join(", ") })}</span>` : ""}
      ${a.status === "pending" ? html`<span class="muted small">${t("need_" + a.needed)}</span>` : ""}
      ${a.reject_reason && ["rejected", "withdrawn"].includes(a.status) ? html`<p class="reply">${t("reason")}: ${a.reject_reason}</p>` : ""}
      <div class="row end">
        ${a.mine && ["draft", "rejected"].includes(a.status) ? html`<button type="button" class="soft" data-edit>${t("edit")}</button><button type="button" class="primary" data-submit>${t("sendApproval")}</button>` : ""}
        ${a.i_can_approve ? html`<button type="button" class="ghost" data-reject>${t("reject")}</button><button type="button" class="primary" data-approve>${t("approve")}</button>` : ""}
        ${a.status === "published" && (a.mine || a.i_can_approve || a.approvals.length) ? html`<button type="button" class="ghost" data-withdraw>${t("withdraw")}</button>` : ""}
      </div></div>`)}</div>` : empty(t("noAnns"))}</section>`);
  const byId = new Map(list.map((a) => [a.id, a]));
  const nb = $("#new", view); if (nb) nb.addEventListener("click", () => editor(app, null));
  const act = async (fn, msg) => { try { const r = await fn(); toast(msg(r)); await app.refreshCounts(); app.rerender(); } catch (x) { toast(friendly(x), "bad"); } };
  $$("[data-ann]", view).forEach((box) => {
    const a = byId.get(box.dataset.ann), on = (sel, f) => { const b = $(sel, box); if (b) b.addEventListener("click", f); };
    on("[data-edit]", () => editor(app, a));
    on("[data-submit]", () => act(() => api.annSubmit(a.id), (s) => s === "published" ? t("published") : t("sentForApproval")));
    on("[data-approve]", () => act(() => api.annApprove(a.id), (s) => s === "published" ? t("published") : t("saved")));
    on("[data-reject]", () => askReason(t("rejectTitle"), (r) => act(() => api.annReject(a.id, r), () => t("saved"))));
    on("[data-withdraw]", () => askReason(t("withdrawTitle"), (r) => act(() => api.annWithdraw(a.id, r), () => t("saved"))));
  });
}

function askReason(title, done) {
  const m = modal(title, html`<form id="rf" class="stack" novalidate>
    <label class="field"><span class="field-label">${t("reason")}</span><textarea name="r" rows="3" maxlength="500" required></textarea></label>
    <p class="error-box" id="rerr" role="alert" hidden>${t("errReason")}</p>
    <div class="row end"><button type="button" data-close>${t("cancel")}</button><button class="primary" type="submit">${t("saveBtn")}</button></div></form>`);
  $("#rf", m.el).addEventListener("submit", (e) => { e.preventDefault(); const r = e.target.r.value.trim(); if (!r) { $("#rerr", m.el).hidden = false; return; } m.close(); done(r); });
}

function editor(app, a) {
  const orgs = app.ctx.write_orgs || [];
  const orgOf = (id) => orgs.find((o) => o.id === id) || {};
  const m = modal(a ? t("editAnn") : t("newAnn"), html`<form id="af" class="stack" novalidate>
    ${a ? "" : field(t("annFor"), html`<select name="org">${raw(orgs.map((o) => `<option value="${o.id}">${esc(kindLabel(o.kind))} · ${esc(o.name)}</option>`).join(""))}</select>`)}
    <div id="socwrap">${field(t("annOnlySoc"), html`<select name="soc">${options(["femenil", "varonil", "juvenil", "infantil"].map((s) => [s, socLabel(s)]), a ? a.society_subtype : "", t("everyone"))}</select>`)}</div>
    ${field(t("title"), html`<input name="title" maxlength="140" required value="${a ? a.title : ""}">`)}
    ${field(t("body"), html`<textarea name="body" rows="6" maxlength="4000" required>${a ? a.body : ""}</textarea>`)}
    ${field(t("expires"), html`<input name="exp" type="date" min="${todayISO()}" value="${a && a.expires_on ? a.expires_on : ""}">`)}
    <p class="error-box" id="aerr" role="alert" hidden></p>
    <div class="row end"><button type="button" data-close>${t("cancel")}</button><button type="submit" class="soft" name="draft" value="1">${t("saveDraft")}</button><button type="submit" class="primary" name="send" value="1">${t("sendApproval")}</button></div>
  </form>`, { wide: true });
  const f = $("#af", m.el), err = $("#aerr", m.el);
  const syncSoc = () => { const k = a ? a.org_kind : orgOf(f.org.value).kind; $("#socwrap", m.el).hidden = k === "society" || k === "department"; };
  if (f.org) f.org.addEventListener("change", syncSoc); syncSoc();
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const send = e.submitter && e.submitter.name === "send";
    const p = { id: a ? a.id : null, organization_id: a ? a.organization_id : f.org.value, title: f.title.value.trim(), body: f.body.value.trim(), society_subtype: $("#socwrap", m.el).hidden ? null : f.soc.value || null, expires_on: f.exp.value || null };
    if (p.title.length < 3) { err.textContent = t("errTitle"); err.hidden = false; return; }
    if (p.body.length < 3) { err.textContent = t("errBody"); err.hidden = false; return; }
    $$("button", f).forEach((b) => (b.disabled = true));
    try {
      const id = await api.annSave(p);
      let msg = t("annSaved");
      if (send) { const s = await api.annSubmit(id); msg = s === "published" ? t("published") : t("sentForApproval"); }
      m.close(); toast(msg); await app.refreshCounts(); app.rerender();
    } catch (x) { $$("button", f).forEach((b) => (b.disabled = false)); err.textContent = friendly(x); err.hidden = false; }
  });
}
