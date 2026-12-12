// Peticiones: prayer requests for the Encargado (and Secretario), and data corrections for the people who keep the records.
import { t, friendly } from "../i18n.js";
import { html, setHTML, $, $$, fmtDate } from "../../../js/util.js";
import { modal, toast, empty } from "../../../js/ui.js";
import * as api from "../api.js";

const SECRETARIA_URL = "https://iddi-secretaria.vercel.app/";

export async function render(view, app, rest) {
  const tab = rest[0] === "correcciones" ? "correcciones" : "oracion";
  const [prayers, fixes] = await Promise.all([api.prayerInbox(), api.correctionInbox()]);
  const openP = prayers.filter((r) => r.status === "open").length, openF = fixes.filter((r) => r.status === "open").length;
  setHTML(view, html`
    <nav class="pills" aria-label="${t("nRequests")}">
      <a class="pill" href="#/peticiones/oracion" aria-current="${tab === "oracion" ? "page" : "false"}">${t("tabPrayer")}${openP ? html` <span class="badge warn">${openP}</span>` : ""}</a>
      <a class="pill" href="#/peticiones/correcciones" aria-current="${tab === "correcciones" ? "page" : "false"}">${t("tabFix")}${openF ? html` <span class="badge warn">${openF}</span>` : ""}</a>
    </nav>
    <section class="card glass">${tab === "oracion"
      ? (prayers.length ? html`<div>${prayers.map((r) => html`<div class="req" data-id="${r.id}">
          <div class="status-row"><strong>${r.person_name} <span class="muted small">· ${r.church_name} · ${fmtDate(r.created_at)}</span></strong>
            <span class="row" style="gap:6px">${r.only_encargado ? html`<span class="badge">${t("onlyEncTag")}</span>` : ""}<span class="badge ${r.status === "answered" ? "ok" : r.status === "open" ? "warn" : "muted"}">${t("pr_" + r.status)}</span></span></div>
          <p>${r.body}</p>
          ${r.leader_note ? html`<p class="reply"><strong>${t("leaderNote")}:</strong> ${r.leader_note}</p>` : ""}
          ${r.testimony ? html`<p class="reply" style="background:var(--ok-bg);color:var(--ok)">${r.testimony}</p>` : ""}
          ${["open", "praying"].includes(r.status) ? html`<div class="row end"><button type="button" class="ghost" data-mark="closed">${t("close")}</button><button type="button" class="primary" data-mark="praying">${t("markPraying")}</button></div>` : ""}
        </div>`)}</div>` : empty(t("noOpen")))
      : html`<p class="note">${t("fixInSec")}</p>${fixes.length ? html`<div style="margin-top:12px">${fixes.map((r) => html`<div class="req" data-id="${r.id}">
          <div class="status-row"><strong>${r.person_name} <span class="muted small">· ${r.church_name} · ${fmtDate(r.created_at)}</span></strong>
            <span class="badge ${r.status === "done" ? "ok" : r.status === "open" ? "warn" : "muted"}">${t("fx_" + r.status)}</span></div>
          <p>${r.message}</p>${r.note ? html`<p class="reply">${r.note}</p>` : ""}
          ${r.status === "open" ? html`<div class="row end"><a class="btn ghost" href="${SECRETARIA_URL}#/personas/miembros" target="_blank" rel="noopener">${t("openInSec")}</a><button type="button" class="ghost" data-fix="declined">${t("decline")}</button><button type="button" class="primary" data-fix="done">${t("markDone")}</button></div>` : ""}
        </div>`)}</div>` : empty(t("noOpen"))}`}</section>`);
  const note = (title, required, done) => {
    const m = modal(title, html`<form id="nf" class="stack" novalidate>
      <label class="field"><span class="field-label">${required ? t("reason") : t("noteOptional")}</span><textarea name="n" rows="3" maxlength="1000"${required ? " required" : ""}></textarea></label>
      <p class="error-box" id="nerr" role="alert" hidden>${t("errReason")}</p>
      <div class="row end"><button type="button" data-close>${t("cancel")}</button><button class="primary" type="submit">${t("saveBtn")}</button></div></form>`);
    $("#nf", m.el).addEventListener("submit", async (e) => {
      e.preventDefault(); const v = e.target.n.value.trim();
      if (required && !v) { $("#nerr", m.el).hidden = false; return; }
      try { await done(v); m.close(); toast(t("saved")); await app.refreshCounts(); app.rerender(); } catch (x) { $("#nerr", m.el).textContent = friendly(x); $("#nerr", m.el).hidden = false; }
    });
  };
  $$("[data-mark]", view).forEach((b) => b.addEventListener("click", () => { const id = b.closest("[data-id]").dataset.id;
    note(b.dataset.mark === "praying" ? t("markPraying") : t("close"), false, (v) => api.prayerMark(id, b.dataset.mark, v)); }));
  $$("[data-fix]", view).forEach((b) => b.addEventListener("click", () => { const id = b.closest("[data-id]").dataset.id;
    note(b.dataset.fix === "done" ? t("markDone") : t("decline"), b.dataset.fix === "declined", (v) => api.correctionMark(id, b.dataset.fix, v)); }));
}
