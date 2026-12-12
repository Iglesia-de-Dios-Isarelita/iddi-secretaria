// Correspondencia › Biblioteca: council agreements (numbered; vigente or derogado), doctrinal documents, Sabbath
// school lessons and regulations. A zone, a country or the international office publishes; everyone below reads.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { publishOrgs, askReason, openFile, MAX_FILE } from "./corr-common.js";

export const CATS = ["acuerdo", "doctrinal", "leccion", "reglamento", "otro"];
const state = { cat: "", q: "", repealed: false };

export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  const pubs = publishOrgs(app);
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const all = await api.libraryList(state.cat || null, state.q || null);
  if (location.hash !== at) return;
  const rows = all.filter((r) => state.repealed || r.status === "vigente");
  const hidden = all.length - rows.length;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between"><p class="muted" style="margin:0">${t("libraryHelp")}</p><span class="row">${exportButtons()}${pubs.length ? html`<button type="button" class="primary" id="new">+ ${t("publishDoc")}</button>` : ""}</span></div>
    <div class="row wrap">
      <nav class="chips" aria-label="${t("docKind")}">${["", ...CATS].map((c) => html`<button type="button" class="chip-btn" data-cat="${c}" aria-pressed="${state.cat === c}">${c ? t("cat_" + c) : t("allWord")}</button>`)}</nav>
      <input type="search" id="q" class="grow" placeholder="${t("librarySearch")}" value="${state.q}" aria-label="${t("librarySearch")}">
      <label class="check-inline"><input type="checkbox" id="rep" ${state.repealed ? "checked" : ""}> ${t("showRepealed")}</label>
    </div>
    ${rows.length ? html`<ul class="list doc-list">${rows.map((r) => html`<li data-id="${r.id}">
      <span class="doc-ic" aria-hidden="true">${r.category === "acuerdo" ? "§" : r.category === "leccion" ? "✎" : "📄"}</span>
      <span class="who grow"><strong>${r.number ? html`<span class="num-tag">${r.number}</span> ` : ""}${r.title}</strong>
        <small>${[t("cat_" + r.category), r.org_name, fmtDay(r.published_on, { day: "numeric", month: "short", year: "numeric" }), r.session, r.period, r.lang !== "es" ? t("lang_" + r.lang) : ""].filter(Boolean).join(" · ")}</small>
        ${r.status === "derogado" ? html`<small class="warn-text">${t("repealedNote", { why: r.status_note || "" })}</small>` : ""}${r.description ? html`<small class="muted">${r.description}</small>` : ""}</span>
      <span class="row">${r.status === "derogado" ? html`<span class="badge warn">${t("st_derogado")}</span>` : ""}
        ${r.has_file ? html`<button type="button" class="soft" data-open="${r.file_id}">${t("openWord")}</button>` : ""}${r.link ? html`<a class="btn soft" href="${r.link}" target="_blank" rel="noopener">${t("openLink")}</a>` : ""}
        ${r.can_edit ? html`<button type="button" class="ghost" data-edit>${t("edit")}</button>` : ""}</span></li>`)}</ul>`
      : empty(state.q || state.cat ? t("noDocsFilter") : t("noLibraryDocs"))}
    ${hidden ? html`<p class="muted small">${t("repealedHidden", { n: hidden })}</p>` : ""}</section>`);
  const again = () => render(view, app);
  $$("[data-cat]", view).forEach((b) => b.addEventListener("click", () => { state.cat = b.dataset.cat; again(); }));
  let timer; $("#q", view).addEventListener("input", (e) => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value.trim(); again().then(() => { const q = $("#q", view); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }); }, 350); });
  $("#rep", view).addEventListener("change", (e) => { state.repealed = e.target.checked; again(); });
  $$("[data-open]", view).forEach((b) => b.addEventListener("click", () => openFile(b.dataset.open)));
  $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => docForm(app, pubs, rows.find((r) => r.id === b.closest("li").dataset.id), again)));
  if (pubs.length) $("#new", view).addEventListener("click", () => docForm(app, pubs, { category: state.cat || "acuerdo" }, again));
  wireExport(view, () => ({ title: t("sLibrary"), subtitle: state.cat ? t("cat_" + state.cat) : "", columns: [t("docNumber"), t("title"), t("docKind"), t("publishedBy"), t("date"), t("statusWord")],
    rows: rows.map((r) => [r.number || "", r.title, t("cat_" + r.category), r.org_name, r.published_on, t("st_" + r.status)]) }));
}

function docForm(app, pubs, r, onDone) {
  const isNew = !r.id;
  const m = modal(isNew ? t("publishDoc") : t("editDoc"), html`<form id="lf" class="stack" novalidate>
    <div class="grid2">${field(t("publishedBy") + " *", html`<select name="organization_id" required ${isNew ? "" : "disabled"}>${options(pubs.map((o) => [o.id, o.name]), r.organization_id || pubs[0].id)}</select>`)}
      ${field(t("docKind") + " *", html`<select name="category" required>${options(CATS.map((c) => [c, t("cat_" + c)]), r.category)}</select>`)}</div>
    ${field(t("title") + " *", html`<input name="title" required maxlength="200" value="${r.title || ""}">`)}
    <div class="grid2">${field(t("docNumber"), html`<input name="number" maxlength="40" value="${r.number || ""}" placeholder="${t("autoNumber")}">`, t("docNumberHint"))}
      ${field(t("date"), html`<input type="date" name="published_on" value="${r.published_on || today()}">`)}</div>
    <div class="grid2" id="extra">${field(t("councilSession"), html`<input name="session" maxlength="120" value="${r.session || ""}" placeholder="${t("councilSessionPh")}">`)}
      ${field(t("lessonPeriod"), html`<input name="period" maxlength="40" value="${r.period || ""}" placeholder="${t("lessonPeriodPh")}">`)}</div>
    <div class="grid2">${field(t("languageWord"), html`<select name="lang">${options([["es", t("lang_es")], ["en", t("lang_en")], ["ambos", t("lang_ambos")]], r.lang || "es")}</select>`)}
      ${isNew ? "" : field(t("statusWord"), html`<select name="status">${options([["vigente", t("st_vigente")], ["derogado", t("st_derogado")]], r.status)}</select>`)}</div>
    ${isNew ? "" : html`<div id="why" ${r.status === "derogado" ? "" : "hidden"}>${field(t("repealReason") + " *", html`<input name="status_note" maxlength="500" value="${r.status_note || ""}">`)}</div>`}
    ${field(t("descriptionWord"), html`<textarea name="description" rows="2" maxlength="2000">${r.description || ""}</textarea>`)}
    ${field(t("linkWord"), html`<input type="url" name="link" placeholder="https://drive.google.com/…" value="${r.link || ""}">`)}
    ${field(r.has_file ? t("replaceFile") : t("attachFile"), html`<input type="file" name="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png">`, r.has_file ? r.file_name : t("presentationFileHint"))}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row between">${isNew ? html`<span></span>` : html`<button type="button" class="ghost danger-text" id="rm">${t("removeDoc")}</button>`}
      <span class="row"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${isNew ? t("publishWord") : t("save")}</button></span></div></form>`, { wide: true });
  const f = $("#lf", m.el);
  const st = f.status; if (st) st.addEventListener("change", () => { $("#why", m.el).hidden = st.value !== "derogado"; });
  const rm = $("#rm", m.el); if (rm) rm.addEventListener("click", () => askReason(t("removeDoc"), t("removeDoc"), (why) => api.libraryRemove(r.id, why), () => { m.close(); onDone(); }));
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const err = $("#err", m.el); err.hidden = true;
    if (st && st.value === "derogado" && !f.status_note.value.trim()) { err.textContent = t("errRepealReason"); err.hidden = false; return; }
    const btn = $("[type=submit]", f); btn.disabled = true;
    try {
      const org = isNew ? f.organization_id.value : r.organization_id; const file = f.file.files[0];
      let file_id = null; if (file) { if (file.size > MAX_FILE) throw new Error(t("docTooBig")); file_id = await api.fileUpload("library", { org }, file); }
      await api.librarySave({ id: r.id || null, organization_id: org, category: f.category.value, title: f.title.value.trim(), number: f.number.value.trim(), published_on: f.published_on.value,
        session: f.session.value.trim(), period: f.period.value.trim(), lang: f.lang.value, status: st ? st.value : "vigente", status_note: f.status_note ? f.status_note.value.trim() : "",
        description: f.description.value.trim(), link: f.link.value.trim(), file_id });
      m.close(); toast(isNew ? t("docPublished") : t("saved")); onDone();
    } catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
