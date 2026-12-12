// Oración: the member sends a request to the people in charge of their church and follows its answer.
import { t, friendly } from "../i18n.js";
import { html, setHTML, $, $$, fmtDate } from "../../../js/util.js";
import { modal, toast, empty } from "../../../js/ui.js";
import * as api from "../api.js";

const badge = (s) => ({ open: "", praying: "warn", answered: "ok", closed: "muted" }[s]);

export async function render(view, app) {
  const mine = await api.myPrayers();
  setHTML(view, html`
    <section class="card glass">
      <form id="pf" class="stack" novalidate>
        <p class="muted" style="margin:0">${t("prayerHelp")}</p>
        <textarea name="body" rows="4" maxlength="2000" required aria-label="${t("nPrayer")}" placeholder="${t("prayerPh")}"></textarea>
        <label class="row" style="gap:8px"><input type="checkbox" name="only"> <span>${t("prayerOnlyEnc")}</span></label>
        <p class="error-box" id="perr" role="alert" hidden></p>
        <div class="row end"><button class="primary" type="submit">${t("prayerSend")}</button></div>
      </form>
    </section>
    <section class="card glass"><h2>${t("myPrayers")}</h2>
      ${mine.length ? html`<div>${mine.map((r) => html`<div class="req">
        <div class="status-row"><span class="muted small">${fmtDate(r.created_at)}${r.only_encargado ? html` · ${t("onlyEncTag")}` : ""}</span><span class="badge ${badge(r.status)}">${t("pr_" + r.status)}</span></div>
        <p>${r.body}</p>
        ${r.leader_note ? html`<p class="reply"><strong>${t("leaderNote")}:</strong> ${r.leader_note}</p>` : ""}
        ${r.testimony ? html`<p class="reply" style="background:var(--ok-bg);color:var(--ok)">${r.testimony}</p>` : ""}
        ${r.status === "open" || r.status === "praying" ? html`<div class="row end"><button type="button" class="soft" data-answered="${r.id}">${t("markAnswered")}</button></div>` : ""}
      </div>`)}</div>` : empty(t("noPrayers"))}
    </section>`);
  const f = $("#pf", view);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#perr", view), btn = $("[type=submit]", f), body = f.body.value.trim();
    if (body.length < 3) { err.textContent = t("errWriteRequest"); err.hidden = false; return; }
    btn.disabled = true; err.hidden = true;
    try { await api.prayerSubmit(body, f.only.checked); toast(t("prayerSent")); app.rerender(); }
    catch (x) { btn.disabled = false; err.textContent = friendly(x); err.hidden = false; }
  });
  $$("[data-answered]", view).forEach((b) => b.addEventListener("click", () => {
    const m = modal(t("testimonyTitle"), html`<form id="tf" class="stack" novalidate><p class="muted">${t("testimonyHelp")}</p>
      <textarea name="tx" rows="3" maxlength="2000" placeholder="${t("testimonyPh")}" aria-label="${t("testimonyTitle")}"></textarea>
      <div class="row end"><button type="button" data-close>${t("cancel")}</button><button class="primary" type="submit">${t("saveBtn")}</button></div></form>`);
    $("#tf", m.el).addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api.prayerAnswered(b.dataset.answered, e.target.tx.value.trim()); m.close(); toast(t("saved")); app.rerender(); }
      catch (x) { toast(friendly(x), "bad"); }
    });
  }));
}
