// Obreros › Exámenes: the zone and the national administration build one test per jerarquía (questions with points
// and the percent needed to pass). The zone picks one on the Exaltación visit and grades it there.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { RANKS, rankLabel, badge, scopeOf, scopePicker, dateLine } from "./ob-common.js";

const builders = (app) => app.orgs.filter((o) => ["national", "zone"].includes(o.kind) && !app.noOfficers(o.id) && (app.admin().has(o.id) || app.isMaster()));

export async function render(view, app) {
  const scope = scopeOf(app);
  const rows = await api.examsList(scope);
  const canNew = builders(app).length > 0;
  const byRank = RANKS.slice(1).map((r) => [r, rows.filter((e) => e.rank === r)]);
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}${canNew ? html`<button type="button" class="primary" id="tb-new">${t("tbNew")}</button>` : ""}</div>
    <p class="muted small">${t("tbHelp")}</p>
    ${!canNew ? html`<p class="note small">${t("tbCantBuild")}</p>` : ""}
    ${rows.length ? byRank.map(([r, list]) => html`<h2 class="sub-h">${rankLabel(r)}</h2>
      ${list.length ? html`<ul class="list">${list.map((e) => html`<li class="row between wrap"><span><strong>${e.title}</strong><br>
        <small class="muted">${e.org_name} · ${t("tbMax", { n: Number(e.max_points) })} · ${e.questions.length} ${t("tbQuestions").toLowerCase()} · ${e.pass_pct}% · ${t("tbUsed", { n: e.used })} · ${dateLine(e.updated_at)}</small></span>
        <span class="row">${e.active ? badge("approved", t("tbActive")) : badge("cancelled", t("tbInactive"))}${e.can_edit ? html`<button type="button" class="soft" data-edit="${e.id}">${t("tbEdit")}</button>` : ""}</span></li>`)}</ul>` : html`<p class="muted small">—</p>`}`) : empty(t("tbNone"))}
  </section>`);
  const nb = $("#tb-new", view); if (nb) nb.addEventListener("click", () => editor(app, null, () => render(view, app)));
  $$("[data-edit]", view).forEach((b) => b.addEventListener("click", () => editor(app, rows.find((e) => e.id === b.dataset.edit), () => render(view, app))));
}

function editor(app, ex, done) {
  const orgs = builders(app);
  const qs = ex ? ex.questions.map((q) => ({ ...q })) : [{ text: "", points: 10 }];
  const m = modal(ex ? t("tbEdit") : t("tbNew"), html`<form class="stack" id="tb-f">
    ${ex ? html`<p class="muted small">${t("tbOrg")}: <strong>${ex.org_name}</strong></p>` : field(t("tbOrg"), html`<select name="org">${options(orgs.map((o) => [o.id, o.name]), scopeOf(app))}</select>`)}
    <div class="grid2">${field(t("obRank"), html`<select name="rank">${options(RANKS.slice(1).map((r) => [r, rankLabel(r)]), ex ? ex.rank : "ayuda")}</select>`)}
      ${field(t("tbPass"), html`<input type="number" name="pass" min="1" max="100" value="${ex ? ex.pass_pct : 70}" required>`)}</div>
    ${field(t("tbTitle"), html`<input name="title" maxlength="160" required value="${ex ? ex.title : ""}">`)}
    ${field(t("tbInstructions"), html`<textarea name="ins" rows="2" maxlength="2000">${ex ? ex.instructions || "" : ""}</textarea>`)}
    <h3 class="sub-h">${t("tbQuestions")}</h3><div id="tb-qs" class="stack"></div>
    <div class="row between"><button type="button" class="soft" id="tb-add">${t("tbAddQ")}</button><strong id="tb-sum"></strong></div>
    <label class="check"><input type="checkbox" name="active" ${ex && !ex.active ? "" : "checked"}><span>${t("tbActive")}</span></label>
    <p class="error-box" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("save")}</button></div></form>`, { wide: true });
  const f = $("#tb-f", m.el), box = $("#tb-qs", f), err = $(".error-box", f);
  const read = () => $$(".q-edit", box).forEach((r, i) => { qs[i] = { text: $("textarea", r).value, points: Number($("input", r).value) }; });
  const sum = () => { $("#tb-sum", f).textContent = t("tbMax", { n: qs.reduce((a, q) => a + (Number(q.points) || 0), 0) }); };
  const draw = () => {
    setHTML(box, html`${qs.map((q, i) => html`<div class="q-edit">
      <label class="field"><span class="field-label">${t("tbQuestion", { n: i + 1 })}</span><textarea rows="2" maxlength="1000">${q.text}</textarea></label>
      <label class="field"><span class="field-label">${t("tbPoints")}</span><input type="number" min="1" max="100" value="${q.points}"></label>
      <button type="button" class="ghost danger-text" data-rm="${i}" style="align-self:end" ${qs.length < 2 ? "disabled" : ""}>${t("tbRemoveQ")}</button></div>`)}`);
    $$("input,textarea", box).forEach((x) => x.addEventListener("input", () => { read(); sum(); }));
    $$("[data-rm]", box).forEach((b) => b.addEventListener("click", () => { read(); qs.splice(Number(b.dataset.rm), 1); draw(); }));
    sum();
  };
  draw();
  $("#tb-add", f).addEventListener("click", () => { read(); if (qs.length >= 80) return; qs.push({ text: "", points: 10 }); draw(); $$("textarea", box).pop().focus(); });
  f.addEventListener("submit", async (e) => { e.preventDefault(); err.hidden = true; read();
    const p = { id: ex ? ex.id : null, organization_id: ex ? ex.organization_id : f.org.value, rank: f.rank.value, title: f.title.value, instructions: f.ins.value,
      pass_pct: Number(f.pass.value), active: f.active.checked, questions: qs.filter((q) => q.text.trim()) };
    try { await api.examSave(p); m.close(); toast(t("tbSaved")); done(); } catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
}
