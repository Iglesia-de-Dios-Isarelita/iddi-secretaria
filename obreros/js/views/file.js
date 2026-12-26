// Expediente: rank and its history, certificates, documents (uploaded by him, approved by the Secretario local),
// and a place for Academia progress.
import { t, friendly } from "../i18n.js";
import { html, setHTML, $, fmtDate } from "../../../js/util.js";
import { modal, toast, empty, options } from "../../../js/ui.js";
import * as api from "../api.js";
import { credential, wireCredential } from "./home.js";
import { rankLabel } from "./common.js";

const RANKS = ["laico", "ayuda", "diacono", "ministro"];
const DOCS = ["doc_id", "doc_birth", "doc_marriage", "doc_education", "doc_baptism", "doc_other"];
const rev = (s) => html`<span class="badge ${{ pending: "warn", approved: "ok", rejected: "bad" }[s] || "muted"}">${t("rev_" + (s || "approved"))}</span>`;

export async function render(view, app) {
  const f = await api.myFile(app.me.person.id);
  const at = RANKS.indexOf(app.me.rank);
  const promo = (f.promotions || []).find((p) => ["requested", "review", "visit"].includes(p.status));
  setHTML(view, html`
    ${credential(app.me)}
    <section class="card glass"><h2>${t("myRank")}</h2>
      <div class="ladder">${RANKS.map((r, i) => html`<span class="rung${i === at ? " on" : i > at ? " off" : ""}"${i === at ? ' aria-current="step"' : ""}>${rankLabel(r)}</span>`)}</div>
      <p class="muted">${app.me.since ? t("rankSince", { rank: rankLabel(app.me.rank), d: fmtDate(app.me.since) }) : rankLabel(app.me.rank)}</p>
      ${promo ? html`<p class="note">${t("promotionNow")}: ${rankLabel(promo.from_rank)} → ${rankLabel(promo.to_rank)}</p>` : ""}
      ${(f.ranks || []).length ? html`<h3 class="sub-h">${t("rankHistory")}</h3><ul class="list">${f.ranks.map((r) => html`<li><div><strong>${rankLabel(r.rank)}</strong><small>${fmtDate(r.from_date)}${r.note ? " · " + r.note : ""}</small></div></li>`)}</ul>` : ""}
    </section>
    <section class="card glass"><h2>${t("certificates")}</h2>
      ${(f.certificates || []).length ? html`<ul class="list">${f.certificates.map((c) => html`<li><div><strong>${c.title}</strong><small>${fmtDate(c.issued_at)} · ${c.code}</small></div></li>`)}</ul>` : empty(t("noCertificates"))}
    </section>
    <section class="card glass"><div class="row between"><h2>${t("myDocs")}</h2><button type="button" class="primary" id="up">${t("upload")}</button></div>
      ${(f.documents || []).length ? html`<ul class="list">${f.documents.map((d) => html`<li><div><strong>${d.doc_type ? t(d.doc_type) : d.name}</strong><small>${d.name} · ${fmtDate(d.created_at)}${d.review_note ? " · " + d.review_note : ""}</small></div>${rev(d.review_status)}</li>`)}</ul>` : empty(t("noDocs"))}
      <p class="note">${t("docsNote")}</p>
    </section>
    <section class="card glass"><h2>${t("academia")}</h2><p class="muted">${t("academiaSoon")}</p></section>`);
  wireCredential(app.me);
  $("#up").addEventListener("click", () => {
    const m = modal(t("upload"), html`<form class="stack" id="up-form">
      <label class="field"><span class="field-label">${t("docType")}</span><select name="type">${options(DOCS.map((k) => [k, t(k)]), "doc_id")}</select></label>
      <label class="field"><span class="field-label">${t("file")}</span><input type="file" name="file" accept="application/pdf,image/*" required></label>
      <p class="muted small">${t("docsNote")}</p>
      <div class="row end"><button type="submit" class="primary">${t("upload")}</button></div></form>`);
    $("#up-form", m.el).addEventListener("submit", async (e) => {
      e.preventDefault();
      const file = e.target.file.files[0], btn = e.submitter;
      if (!file) return toast(t("chooseFile"), "bad");
      if (file.size > 26214400) return toast(t("tooBig"), "bad");
      btn.disabled = true;
      try { await api.documentUpload(app.me.person.id, file, e.target.type.value); m.close(); toast(t("uploaded")); render(view, app); }
      catch (x) { btn.disabled = false; toast(friendly(x), "bad"); }
    });
  });
}
