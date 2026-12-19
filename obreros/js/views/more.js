// Más: "¿Puede predicar?" (who is active), letters for obreros, the library of his zone and country, other apps.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, fmtDate } from "../../../js/util.js";
import { toast, empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { rankLabel } from "./common.js";

const CATS = ["", "acuerdo", "doctrinal", "leccion", "reglamento", "otro"];
let cat = "";

export async function render(view, app, parts) {
  const [dir, letters, lib] = await Promise.all([api.directory(), api.suspensionLetters().catch(() => []), api.library(cat || null, null)]);
  setHTML(view, html`
    <section class="card glass" id="check"><h2>${t("checkTitle")}</h2><p class="muted">${t("checkHelp")}</p>
      <label class="search"><span class="sr-only">${t("searchPh")}</span><input type="search" id="q" placeholder="${t("searchPh")}" autocomplete="off"></label>
      <ul class="list" id="dir"></ul></section>
    ${letters.length ? html`<section class="card glass"><h2>${t("letters")}</h2>${letters.map((l) => html`<article class="letter"><strong>${l.person} · ${l.church}</strong><small>${fmtDate(l.start_date)}</small><p>${l.letter}</p></article>`)}</section>` : ""}
    <section class="card glass" id="biblioteca"><h2>${t("library")}</h2>
      <nav class="pills" aria-label="${t("library")}">${CATS.map((c) => html`<button type="button" class="pill" data-cat="${c}" aria-current="${c === cat ? "page" : "false"}">${t("cat_" + (c || "all"))}</button>`)}</nav>
      ${lib.length ? html`<ul class="list">${lib.map((d) => html`<li><div><strong>${d.number ? d.number + " · " : ""}${d.title}</strong>
        <small>${d.org_name} · ${fmtDate(d.published_on)}${d.status === "derogado" ? " · " + t("derogado") : ""}</small>${d.description ? html`<small>${d.description}</small>` : ""}</div>
        ${d.has_file ? html`<button type="button" class="soft" data-file="${d.file_id}">${t("open")}</button>` : d.link ? html`<a class="btn soft" href="${d.link}" target="_blank" rel="noopener">${t("open")}</a>` : ""}</li>`)}</ul>` : empty(t("noLibrary"))}
    </section>
    <section class="card glass"><h2>${t("apps")}</h2><a class="btn soft" href="/">${t("toSecretaria")}</a></section>`);
  const draw = (q) => {
    const s = q.trim().toLowerCase();
    const rows = dir.filter((o) => !s || (o.name + " " + o.church + " " + (o.zone || "")).toLowerCase().includes(s)).slice(0, 40);
    setHTML($("#dir"), rows.length ? html`${rows.map((o) => html`<li><div><strong>${o.name}</strong><small>${rankLabel(o.rank)} · ${o.church} · ${o.zone || ""}</small></div>
      <span class="badge ${o.status === "active" ? "ok" : "bad"}">${o.status === "active" ? t("canPreach") : t("suspended")}</span></li>`)}` : html`<li class="muted">${t("noMatch")}</li>`);
  };
  draw("");
  $("#q").addEventListener("input", (e) => draw(e.target.value));
  $$("[data-cat]", view).forEach((b) => b.addEventListener("click", () => { cat = b.dataset.cat; render(view, app, ["biblioteca"]); }));
  $$("[data-file]", view).forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    try { const url = await api.fileUrl(b.dataset.file); if (url) window.open(url, "_blank", "noopener"); } catch (e) { toast(t("errorGeneric"), "bad"); } finally { b.disabled = false; }
  }));
  if (parts[0] === "biblioteca") $("#biblioteca").scrollIntoView({ block: "start" });
}
