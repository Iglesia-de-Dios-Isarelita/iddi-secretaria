// Cultos y actividades › Cultos y predicaciones: one standard record for every service — date, type, who preached,
// title, topic, attendance by group (the total adds itself up), Bible citations (the first is required) and the
// presentation (a file in the church's Drive or a link).
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, monthStart, monthEnd, addMonths, fmtDay, fmtMonth, fmtTime } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";

export const TYPES = ["sabado", "sabado_tarde", "miercoles", "viernes", "domingo", "juvenil", "femenil", "varonil", "infantil", "especial"];
export const TOPICS = ["profetico", "evangelismo", "puntos_de_fe", "parabolas"];
const GROUPS = ["men", "women", "youth", "children", "visitors"];
export const BOOKS = ["Génesis", "Éxodo", "Levítico", "Números", "Deuteronomio", "Josué", "Jueces", "Rut", "1 Samuel", "2 Samuel", "1 Reyes", "2 Reyes", "1 Crónicas", "2 Crónicas", "Esdras", "Nehemías", "Ester", "Job", "Salmos", "Proverbios", "Eclesiastés", "Cantares", "Isaías", "Jeremías", "Lamentaciones", "Ezequiel", "Daniel", "Oseas", "Joel", "Amós", "Abdías", "Jonás", "Miqueas", "Nahúm", "Habacuc", "Sofonías", "Hageo", "Zacarías", "Malaquías", "Mateo", "Marcos", "Lucas", "Juan", "Hechos", "Romanos", "1 Corintios", "2 Corintios", "Gálatas", "Efesios", "Filipenses", "Colosenses", "1 Tesalonicenses", "2 Tesalonicenses", "1 Timoteo", "2 Timoteo", "Tito", "Filemón", "Hebreos", "Santiago", "1 Pedro", "2 Pedro", "1 Juan", "2 Juan", "3 Juan", "Judas", "Apocalipsis"];
let month = monthStart(today());

export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  // A society officer works on his society's services; church staff see every service of the church.
  const soc = app.roles().societyOnly ? app.societyOrgs()[0] : null;
  const churchId = soc ? (app.byId.get(soc) || {}).parent_id : app.churchId;
  if (!churchId) return setHTML(view, empty(t("chooseChurchFirst")));
  const canEdit = app.canEdit(churchId) || !!soc;
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const rows = await api.servicesList(soc || churchId, month, monthEnd(month));
  if (location.hash !== at) return;
  const att = rows.length ? Math.round(rows.reduce((a, r) => a + r.total, 0) / rows.length) : 0;
  const topicCount = TOPICS.map((k) => [k, rows.filter((r) => r.topic === k).length]).sort((a, b) => b[1] - a[1]);
  setHTML(view, html`
    <section class="card glass stack">
      <div class="row between">
        <div class="month-nav"><button type="button" class="icon-round" id="prev" aria-label="${t("prevMonth")}">‹</button><strong>${fmtMonth(month)}</strong><button type="button" class="icon-round" id="next" aria-label="${t("nextMonth")}">›</button></div>
        <span class="row">${exportButtons()}${canEdit ? html`<button type="button" class="primary" id="new">+ ${t("newService")}</button>` : ""}</span>
      </div>
      <div class="grid kpis">
        <div class="kpi glass"><span>${t("servicesWord")}</span><strong>${rows.length}</strong><small>${fmtMonth(month)}</small></div>
        <div class="kpi glass"><span>${t("avgAttendance")}</span><strong>${att}</strong><small>${t("perService")}</small></div>
        <div class="kpi glass"><span>${t("visitorsWord")}</span><strong>${rows.reduce((a, r) => a + r.visitors, 0)}</strong><small>${t("thisMonth")}</small></div>
        <div class="kpi glass"><span>${t("topTopic")}</span><strong class="kpi-text">${topicCount[0] && topicCount[0][1] ? t("topic_" + topicCount[0][0]) : "—"}</strong><small>${topicCount[0] && topicCount[0][1] ? t(topicCount[0][1] === 1 ? "timesOne" : "timesN", { n: topicCount[0][1] }) : t("noData")}</small></div>
      </div>
      <div class="table-wrap" id="tbl">${rows.length ? html`<table><thead><tr><th>${t("date")}</th><th>${t("serviceType")}</th><th>${t("preacher")}</th><th>${t("sermonTitle")}</th><th>${t("topic")}</th><th class="num">${t("total")}</th><th>${t("rollCall")}</th></tr></thead>
        <tbody>${rows.map((r) => html`<tr class="click" data-id="${r.id}" tabindex="0"><td><strong>${fmtDay(r.service_date)}</strong>${r.service_time ? html`<br><small class="muted">${fmtTime(r.service_time)}</small>` : ""}</td>
          <td>${t("st2_" + r.service_type)}${r.society ? html`<br><small class="muted">${r.society}</small>` : ""}</td><td>${r.preacher || "—"}</td><td>${r.title || "—"}<br><small class="muted">${r.citations.map((c) => c.reference).join(" · ")}</small></td>
          <td>${r.topic ? html`<span class="chip">${t("topic_" + r.topic)}</span>` : "—"}</td><td class="num"><strong>${r.total}</strong></td>
          <td>${r.roll_taken ? html`<button type="button" class="soft small-btn" data-roll="${r.id}">✓ ${t("rollDone", { n: r.roll_present, v: r.roll_visitors })}</button>`
            : r.can_edit ? html`<button type="button" class="primary small-btn" data-roll="${r.id}">${t("takeRoll")}</button>` : "—"}</td></tr>`)}</tbody></table>` : empty(t("noServices"))}</div>
    </section>`);
  $("#prev", view).addEventListener("click", () => { month = addMonths(month, -1); render(view, app); });
  $("#next", view).addEventListener("click", () => { month = addMonths(month, 1); render(view, app); });
  const open = (id) => { const row = rows.find((r) => r.id === id); serviceForm(app, churchId, row, row.can_edit, () => render(view, app), soc); };
  $$("tr[data-id]", view).forEach((tr) => { tr.addEventListener("click", (e) => { if (!e.target.closest("[data-roll]")) open(tr.dataset.id); }); tr.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.target.closest("[data-roll]")) open(tr.dataset.id); }); });
  $$("[data-roll]", view).forEach((b) => b.addEventListener("click", async () => { const { openRoll } = await import("./roll-call.js"); openRoll(app, rows.find((r) => r.id === b.dataset.roll), () => render(view, app)); }));
  const nb = $("#new", view); if (nb) nb.addEventListener("click", () => serviceForm(app, churchId, null, true, () => render(view, app), soc));
  wireExport(view, () => ({ title: t("sServices") + " · " + fmtMonth(month), subtitle: app.churchLabel(churchId),
    columns: [t("date"), t("serviceType"), t("preacher"), t("sermonTitle"), t("topic"), t("citations"), ...GROUPS.map((g) => t("att_" + g)), t("total")],
    rows: rows.map((r) => [r.service_date, t("st2_" + r.service_type), r.preacher || "", r.title || "", r.topic ? t("topic_" + r.topic) : "", r.citations.map((c) => c.reference).join("; "), ...GROUPS.map((g) => r[g]), r.total]) }));
}

async function serviceForm(app, churchId, row, canEdit, onDone, soc = null) {
  const people = (await api.people(churchId).catch(() => [])).filter((p) => p.status === "active");
  const socs = app.societiesOf(churchId).filter((o) => o.kind === "society");
  const r = row || { service_date: today(), service_type: new Date().getDay() === 6 ? "sabado" : "especial", citations: [{ reference: "", comment: "" }], men: 0, women: 0, youth: 0, children: 0, visitors: 0 };
  const cites = r.citations.length ? r.citations : [{ reference: "", comment: "" }];
  const ro = !canEdit;
  const citeRow = (c, i) => html`<div class="cite-row" data-cite>
    <label class="field grow"><span class="field-label">${t("citationN", { n: i + 1 })}${i === 0 ? " *" : ""}</span><input name="ref" list="bible-books" value="${c.reference || ""}" placeholder="${t("citationPh")}" ${i === 0 ? "required" : ""} ${ro ? "readonly" : ""}></label>
    <label class="field grow"><span class="field-label">${t("comment")}</span><input name="cmt" value="${c.comment || ""}" ${ro ? "readonly" : ""}></label>
    ${!ro && i > 0 ? html`<button type="button" class="ghost" data-rm-cite aria-label="${t("remove")}">×</button>` : ""}</div>`;
  const m = modal(row ? t("serviceOf", { d: fmtDay(r.service_date, { weekday: "long", day: "numeric", month: "long" }) }) : t("newService"), html`<form id="sf" novalidate class="stack">
    <datalist id="bible-books">${BOOKS.map((b) => html`<option value="${b} "></option>`)}</datalist>
    <fieldset class="grid2 plain" ${ro ? "disabled" : ""}>
      ${field(t("date") + " *", html`<input type="date" name="service_date" required value="${r.service_date}" max="${today()}">`)}
      ${field(t("time"), html`<input type="time" name="service_time" value="${r.service_time ? r.service_time.slice(0, 5) : ""}">`)}
      ${field(t("serviceType") + " *", html`<select name="service_type" required>${options(TYPES.map((k) => [k, t("st2_" + k)]), r.service_type)}</select>`)}
      ${field(t("topic"), html`<select name="topic">${options(TOPICS.map((k) => [k, t("topic_" + k)]), r.topic, t("choose"))}</select>`)}
      ${soc || row ? html`<input type="hidden" name="society_id" value="${soc || r.society_id || ""}">` : field(t("serviceFor"), html`<select name="society_id">${options([["", t("wholeChurch")], ...socs.map((o) => [o.id, o.name])], "")}</select>`, t("serviceForHint"))}
      ${field(t("preacher") + " *", html`<select name="preacher_person">${options([...people.map((p) => [p.id, app.fullName(p)]), ["__visit", t("visitingPreacher")]], r.preacher_person || (row && !r.preacher_person ? "__visit" : ""), t("choose"))}</select>`, t("preacherHint"))}
      ${field(t("visitorName"), html`<input name="preacher_name" maxlength="120" value="${!r.preacher_person && row ? r.preacher || "" : ""}" placeholder="${t("visitorNamePh")}">`)}
    </fieldset>
    <fieldset class="plain stack" ${ro ? "disabled" : ""}>${field(t("sermonTitle"), html`<input name="title" maxlength="200" value="${r.title || ""}">`)}
      ${field(t("songsWord"), html`<textarea name="songs" rows="2" maxlength="2000" placeholder="${t("songsPh")}">${r.songs || ""}</textarea>`)}</fieldset>
    <fieldset class="att plain" ${ro ? "disabled" : ""}><legend class="field-label">${t("attendance")}</legend>
      <div class="att-grid">${GROUPS.map((g) => html`<label class="field"><span class="field-label">${t("att_" + g)}</span><input type="number" inputmode="numeric" min="0" max="5000" name="${g}" value="${r[g] || 0}"></label>`)}
        <div class="att-total"><span>${t("total")}</span><strong id="tot">0</strong></div></div></fieldset>
    <fieldset class="stack plain" ${ro ? "disabled" : ""}><legend class="field-label">${t("citations")}</legend><div id="cites" class="stack">${cites.map(citeRow)}</div>
      ${ro ? "" : html`<button type="button" class="soft" id="add-cite">+ ${t("addCitation")}</button>`}</fieldset>
    <fieldset class="stack plain" ${ro ? "disabled" : ""}><legend class="field-label">${t("presentation")}</legend>
      ${field(t("presentationLink"), html`<input type="url" name="presentation_link" value="${r.presentation_link || ""}" placeholder="https://docs.google.com/presentation/…">`)}
      ${ro || soc ? "" : field(t("presentationFile"), html`<input type="file" name="pfile" accept=".pdf,.ppt,.pptx,.key,.odp,image/*">`, t("presentationFileHint"))}
      ${r.presentation_file ? html`<button type="button" class="link-btn" id="open-pres">${t("openPresentation")}</button>` : ""}
      ${field(t("notes"), html`<textarea name="notes" rows="2">${r.notes || ""}</textarea>`)}</fieldset>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row between">${row && canEdit ? html`<button type="button" class="danger" id="del">${t("delete")}</button>` : html`<span></span>`}
      <span class="row"><button type="button" class="ghost" data-close>${canEdit ? t("cancel") : t("close")}</button>${canEdit ? html`<button type="submit" class="primary">${t("save")}</button>` : ""}</span></div>
  </form>`, { wide: true });
  const f = $("#sf", m.el), err = $("#err", m.el);
  const total = () => { $("#tot", m.el).textContent = GROUPS.reduce((a, g) => a + (parseInt(f[g].value, 10) || 0), 0); };
  GROUPS.forEach((g) => f[g].addEventListener("input", total)); total();
  const syncVisit = () => { const v = f.preacher_person.value === "__visit"; f.preacher_name.closest(".field").hidden = !v; f.preacher_name.required = v; };
  f.preacher_person.addEventListener("change", syncVisit); syncVisit();
  const wireRm = () => $$("[data-rm-cite]", m.el).forEach((b) => { b.onclick = () => b.closest("[data-cite]").remove(); });
  const ac = $("#add-cite", m.el);
  if (ac) ac.addEventListener("click", () => { const box = $("#cites", m.el); const d = document.createElement("div"); box.append(d); setHTML(d, citeRow({}, box.children.length - 1)); d.replaceWith(...d.childNodes); wireRm(); });
  wireRm();
  const op = $("#open-pres", m.el); if (op) op.addEventListener("click", async () => { try { window.open(await api.fileUrl(r.presentation_file), "_blank", "noopener"); } catch (x) { toast(friendlyError(x, t), "error"); } });
  const del = $("#del", m.el);
  if (del) del.addEventListener("click", () => {
    const d = modal(t("delete"), html`<form id="df" class="stack" novalidate>${field(t("hReason") + " *", html`<input name="reason" required minlength="3">`)}<div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="danger">${t("delete")}</button></div></form>`);
    $("#df", d.el).addEventListener("submit", async (e) => { e.preventDefault(); if (!e.target.reportValidity()) return; try { await api.serviceDelete(r.id, e.target.reason.value); d.close(); m.close(); toast(t("saved")); onDone(); } catch (x) { toast(friendlyError(x, t), "error"); } });
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true;
    if (!f.reportValidity()) return;
    if (!f.preacher_person.value) { err.textContent = t("errPreacher"); err.hidden = false; f.preacher_person.focus(); return; }
    const btn = $("[type=submit]", f); btn.disabled = true;
    try {
      const visit = f.preacher_person.value === "__visit";
      const p = { id: row ? row.id : null, church_id: churchId, service_date: f.service_date.value, service_time: f.service_time.value, service_type: f.service_type.value, topic: f.topic.value,
        preacher_person: visit ? "" : f.preacher_person.value, preacher_name: visit ? f.preacher_name.value.trim() : "", title: f.title.value.trim(),
        presentation_link: f.presentation_link.value.trim(), notes: f.notes.value.trim(), songs: f.songs.value.trim(), society_id: f.society_id ? f.society_id.value : "",
        citations: $$("[data-cite]", m.el).map((d) => ({ reference: $("[name=ref]", d).value.trim(), comment: $("[name=cmt]", d).value.trim() })).filter((c) => c.reference) };
      GROUPS.forEach((g) => { p[g] = Math.max(0, parseInt(f[g].value, 10) || 0); });
      const file = f.pfile && f.pfile.files[0];
      if (file) { if (file.size > 25 * 1024 * 1024) throw new Error(t("docTooBig")); p.presentation_file = await api.fileUpload("org_document", { org: churchId }, file); }
      await api.serviceSave(p); m.close(); toast(row ? t("saved") : t("serviceSavedRoll")); onDone();
    } catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
