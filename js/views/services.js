// Cultos y actividades › Cultos y predicaciones: one standard record for every service. The order of the service is
// written step by step as it happens (canto, oración, predicación, lectura previa a la ley…): who prayed or read, and
// which verses. Also the superintendente, attendance by group and the presentation.
import { t } from "../i18n.js";
import { html, raw, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, monthStart, monthEnd, addMonths, fmtDay, fmtMonth, fmtTime } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { refField, wireRef, checkRef } from "../bible.js";

export const TYPES = ["sabado", "sabado_tarde", "miercoles", "viernes", "domingo", "juvenil", "femenil", "varonil", "infantil", "especial"];
export const TOPICS = ["profetico", "evangelismo", "puntos_de_fe", "parabolas"];
const GROUPS = ["men", "women", "youth", "children", "visitors"];
let month = monthStart(today());
const songsSeen = new Set();   // songs already written this session, offered while typing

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
  rows.forEach((x) => (x.program || []).forEach((y) => { if (y.kind === "canto" && y.text) songsSeen.add(y.text); }));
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
          <td>${t("st2_" + r.service_type)}${r.society ? html`<br><small class="muted">${r.society}</small>` : ""}</td><td>${r.preacher || "—"}${r.superintendent ? html`<br><small class="muted">${t("svSuperShort", { name: r.superintendent })}</small>` : ""}</td><td>${r.title || "—"}<br><small class="muted">${r.citations.map((c) => c.reference).join(" · ")}</small></td>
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
    columns: [t("date"), t("serviceType"), t("svSuper"), t("preacher"), t("sermonTitle"), t("topic"), t("citations"), ...GROUPS.map((g) => t("att_" + g)), t("total")],
    rows: rows.map((r) => [r.service_date, t("st2_" + r.service_type), r.superintendent || "", r.preacher || "", r.title || "", r.topic ? t("topic_" + r.topic) : "", r.citations.map((c) => c.reference).join("; "), ...GROUPS.map((g) => r[g]), r.total]) }));
}

// ---------- the record of one service ----------
export const STEPS = ["canto", "oracion", "predicacion", "lectura_ley", "ley", "lectura", "otro"];
const USUAL = ["canto", "oracion", "canto", "oracion", "predicacion", "canto", "lectura_ley", "ley"];   // the usual order (owner, 26 Dec 2026)
const VISIT = "__visit";

/** Who did it: obreros of the church first, then other members, or a visitor whose name is written. */
function whoField(people, label, person, name, { required = false, attr = "" } = {}) {
  const known = !person || people.some((p) => p.id === person), sel = person || (name ? VISIT : "");
  const opt = (p) => html`<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${p.name}</option>`;
  const ob = people.filter((p) => p.is_obrero), rest = people.filter((p) => !p.is_obrero);
  return html`<div class="who-pick grid2" data-who>
    <label class="field"><span class="field-label">${label}${required ? " *" : ""}</span><select ${attr ? raw(`name="${attr}_person"`) : ""} data-who-sel>
      <option value="">${t("choose")}</option>${known ? "" : html`<option value="${person}" selected>${name || "—"}</option>`}
      ${ob.length ? html`<optgroup label="${t("svObreros")}">${ob.map(opt)}</optgroup>` : ""}${rest.length ? html`<optgroup label="${t("svMembers")}">${rest.map(opt)}</optgroup>` : ""}
      <option value="${VISIT}" ${sel === VISIT ? "selected" : ""}>${t("svVisitor")}</option></select></label>
    <label class="field" data-who-name ${sel === VISIT ? "" : "hidden"}><span class="field-label">${t("visitorName")}</span><input ${attr ? raw(`name="${attr}_name"`) : ""} data-who-txt maxlength="120" value="${sel === VISIT ? name || "" : ""}" placeholder="${t("visitorNamePh")}"></label></div>`;
}
function wireWho(root) {
  $$("[data-who]", root).filter((w) => !w.dataset.on).forEach((w) => { w.dataset.on = "1";
    const sel = $("[data-who-sel]", w), box = $("[data-who-name]", w), txt = $("[data-who-txt]", w);
    sel.addEventListener("change", () => { box.hidden = sel.value !== VISIT; txt.required = !box.hidden; if (!box.hidden) txt.focus(); }); txt.required = !box.hidden; });
}
const readWho = (w) => { const v = $("[data-who-sel]", w).value; return v === VISIT ? { person: "", name: $("[data-who-txt]", w).value.trim() } : { person: v, name: "" }; };

async function serviceForm(app, churchId, row, canEdit, onDone, soc = null) {
  let people;
  try { people = await api.servicePeople(churchId, soc); } catch (x) { return toast(friendlyError(x, t), "error"); }   // never open a form that could not be saved whole
  const socs = app.societiesOf(churchId).filter((o) => o.kind === "society");
  const own = soc ? (app.byId.get(soc) || {}).subtype : null;   // a sociedad starts on its own kind of service
  const r = row || { service_date: today(), service_type: TYPES.includes(own) ? own : new Date().getDay() === 6 ? "sabado" : "especial", citations: [], men: 0, women: 0, youth: 0, children: 0, visitors: 0 };
  const cites = (r.citations || []).length ? r.citations : [{ reference: "", comment: "" }], ro = !canEdit;
  // records from before the step-by-step order keep their songs as steps
  const steps = !row ? USUAL.map((kind) => ({ kind })) : (r.program || []).length ? [...r.program] : [...(r.songs || "").split("\n").filter((x) => x.trim()).map((text) => ({ kind: "canto", text })), { kind: "predicacion" }];
  if (!steps.some((x) => x.kind === "predicacion")) steps.push({ kind: "predicacion" });
  const citeRow = (c, i) => html`<div class="cite-row" data-cite>
    ${refField(html`${t("citationN", { n: i + 1 })}${i === 0 ? " *" : ""}`, c.reference, { required: i === 0, readonly: ro })}
    <label class="field grow"><span class="field-label">${t("comment")}</span><input name="cmt" value="${c.comment || ""}"></label>
    ${!ro && i > 0 ? html`<button type="button" class="ghost" data-rm-cite aria-label="${t("remove")}">×</button>` : ""}</div>`;
  const readRow = (ref, i) => html`<div class="cite-row" data-read>${refField(t("svVerse"), ref, { readonly: ro })}${!ro && i > 0 ? html`<button type="button" class="ghost" data-rm-read aria-label="${t("remove")}">×</button>` : ""}</div>`;
  const bodies = {
    canto: (x) => field(t("svSong"), html`<input data-text maxlength="200" list="sv-songs" value="${x.text || ""}" placeholder="${t("svSongPh")}">`),
    oracion: (x) => whoField(people, t("svPrayed"), x.person, x.name),
    lectura: (x) => html`${whoField(people, t("svRead"), x.person, x.name)}<div class="stack" data-reads>${((x.refs || []).length ? x.refs : [""]).map(readRow)}</div>${ro ? "" : html`<button type="button" class="soft small-btn" data-add-read>+ ${t("svMoreVerse")}</button>`}`,
    otro: (x) => html`${field(t("svWhat"), html`<input data-text maxlength="200" value="${x.text || ""}" placeholder="${t("svWhatPh")}">`)}${whoField(people, t("svWho"), x.person, x.name)}`,
    predicacion: () => html`${whoField(people, t("preacher"), r.preacher_person, r.preacher_person ? r.preacher : row ? r.preacher : "", { required: true, attr: "preacher" })}
      <div class="grid2">${field(t("sermonTitle"), html`<input name="title" maxlength="200" value="${r.title || ""}">`)}
        ${field(t("topic"), html`<select name="topic">${options(TOPICS.map((k) => [k, t("topic_" + k)]), r.topic, t("choose"))}</select>`)}</div>
      <div class="stack"><span class="field-label">${t("citations")}</span><div id="cites" class="stack">${cites.map(citeRow)}</div>
        ${ro ? "" : html`<button type="button" class="soft small-btn" id="add-cite">+ ${t("addCitation")}</button>`}</div>` };
  bodies.lectura_ley = bodies.lectura; bodies.ley = (x) => whoField(people, t("svRead"), x.person, x.name);
  const stepCard = (x) => html`<li class="sv-step" data-step="${x.kind}"><div class="row between sv-head"><strong><span class="sv-n" aria-hidden="true"></span> ${t("svk_" + x.kind)}</strong>
      ${ro ? "" : html`<span class="row sv-tools"><button type="button" class="ghost" data-up aria-label="${t("svUp", { s: t("svk_" + x.kind) })}">↑</button><button type="button" class="ghost" data-down aria-label="${t("svDown", { s: t("svk_" + x.kind) })}">↓</button>
        ${x.kind === "predicacion" ? "" : html`<button type="button" class="ghost" data-rm aria-label="${t("svRemove", { s: t("svk_" + x.kind) })}">×</button>`}</span>`}</div>
    <div class="stack">${bodies[x.kind](x)}</div></li>`;
  const m = modal(row ? t("serviceOf", { d: fmtDay(r.service_date, { weekday: "long", day: "numeric", month: "long" }) }) : t("newService"), html`<form id="sf" novalidate class="stack">
    <datalist id="sv-songs">${[...songsSeen].slice(0, 200).map((x) => html`<option value="${x}"></option>`)}</datalist>
    <fieldset class="grid2 plain" ${ro ? "disabled" : ""}>
      ${field(t("date") + " *", html`<input type="date" name="service_date" required value="${r.service_date}" max="${today()}">`)}
      ${field(t("time"), html`<input type="time" name="service_time" value="${r.service_time ? r.service_time.slice(0, 5) : ""}">`)}
      ${field(t("serviceType") + " *", html`<select name="service_type" required>${options(TYPES.map((k) => [k, t("st2_" + k)]), r.service_type)}</select>`)}
      ${soc || row ? html`<input type="hidden" name="society_id" value="${soc || r.society_id || ""}">` : field(t("serviceFor"), html`<select name="society_id">${options([["", t("wholeChurch")], ...socs.map((o) => [o.id, o.name])], "")}</select>`, t("serviceForHint"))}
    </fieldset>
    <fieldset class="plain" id="sup" ${ro ? "disabled" : ""}>${whoField(people, t("svSuper"), r.superintendent_person, r.superintendent)}<p class="muted small" id="from-pg" hidden>${t("svFromProgram")}</p></fieldset>
    <fieldset class="plain stack" ${ro ? "disabled" : ""}><legend class="field-label">${t("svOrder")}</legend>${ro ? "" : html`<p class="muted small">${t("svOrderHelp")}</p>`}
      <ol class="sv-steps" id="steps">${steps.map(stepCard)}</ol>
      ${ro ? "" : html`<div class="row wrap" role="group" aria-label="${t("svAdd")}">${STEPS.filter((k) => k !== "predicacion").map((k) => html`<button type="button" class="soft small-btn" data-add="${k}">+ ${t("svk_" + k)}</button>`)}</div>`}</fieldset>
    <fieldset class="att plain" ${ro ? "disabled" : ""}><legend class="field-label">${t("attendance")}</legend>
      <div class="att-grid">${GROUPS.map((g) => html`<label class="field"><span class="field-label">${t("att_" + g)}</span><input type="number" inputmode="numeric" min="0" max="5000" name="${g}" value="${r[g] || 0}"></label>`)}
        <div class="att-total"><span>${t("total")}</span><strong id="tot">0</strong></div></div></fieldset>
    <fieldset class="stack plain" ${ro ? "disabled" : ""}><legend class="field-label">${t("presentation")}</legend>
      ${field(t("presentationLink"), html`<input type="url" name="presentation_link" value="${r.presentation_link || ""}" placeholder="https://docs.google.com/presentation/…">`)}
      ${ro || soc ? "" : field(t("presentationFile"), html`<input type="file" name="pfile" accept=".pdf,.ppt,.pptx,.key,.odp,image/*">`, t("presentationFileHint"))}
      ${r.presentation_file ? html`<button type="button" class="link-btn" id="open-pres">${t("openPresentation")}</button>` : ""}
      ${field(t("notes"), html`<textarea name="notes" rows="2">${r.notes || ""}</textarea>`)}</fieldset>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row between">${row && canEdit ? html`<button type="button" class="danger" id="del">${t("delete")}</button>` : html`<span></span>`}
      <span class="row"><button type="button" class="ghost" data-close>${canEdit ? t("cancel") : t("close")}</button>${canEdit ? html`<button type="submit" class="primary">${t("save")}</button>` : ""}</span></div>
  </form>`, { wide: true, keep: canEdit });
  const f = $("#sf", m.el), err = $("#err", m.el), ol = $("#steps", m.el);
  const total = () => { $("#tot", m.el).textContent = GROUPS.reduce((a, g) => a + (parseInt(f[g].value, 10) || 0), 0); };
  GROUPS.forEach((g) => f[g].addEventListener("input", total)); total();
  // the order: numbers, moving up and down, removing, adding
  const number = () => [...ol.children].forEach((li, i, all) => { $(".sv-n", li).textContent = i + 1 + "."; const u = $("[data-up]", li), d = $("[data-down]", li); if (u) { u.disabled = i === 0; d.disabled = i === all.length - 1; } });
  const wire = () => { wireWho(m.el); wireRef(m.el); number(); };
  const node = (markup) => { const d = document.createElement("div"); setHTML(d, markup); return d.firstElementChild; };
  ol.addEventListener("click", (e) => {
    const b = e.target.closest("button"), li = e.target.closest("[data-step]"); if (!b || !li) return;
    if (b.matches("[data-up]") && li.previousElementSibling) { li.previousElementSibling.before(li); number(); (b.disabled ? $("[data-down]", li) : b).focus(); }
    else if (b.matches("[data-down]") && li.nextElementSibling) { li.nextElementSibling.after(li); number(); (b.disabled ? $("[data-up]", li) : b).focus(); }
    else if (b.matches("[data-rm]")) { li.remove(); number(); }
    else if (b.matches("[data-add-read]")) { const box = $("[data-reads]", li), n = node(readRow("", box.children.length)); box.append(n); wire(); $("input", n).focus(); }
    else if (b.matches("[data-rm-read]")) b.closest("[data-read]").remove();
    else if (b.matches("#add-cite")) { const box = $("#cites", li), n = node(citeRow({}, box.children.length)); box.append(n); wire(); $("input", n).focus(); }
    else if (b.matches("[data-rm-cite]")) b.closest("[data-cite]").remove();
  });
  $$("[data-add]", m.el).forEach((b) => b.addEventListener("click", () => { const n = node(stepCard({ kind: b.dataset.add })); ol.append(n); wire(); n.scrollIntoView({ block: "center" }); const c = $("input, select", n); if (c) c.focus({ preventScroll: true }); }));
  wire();
  // a new record takes the superintendente and the predicador from that day's schedule, unless they were already chosen
  if (!row) { const auto = {}, put = (key, w, d) => { const sel = $("[data-who-sel]", w), txt = $("[data-who-txt]", w), now = sel.value + "|" + txt.value; if (sel.value && auto[key] !== now) return false;
      const v = d ? d.person_id || VISIT : ""; if (d && d.person_id && ![...sel.options].some((o) => o.value === v)) sel.add(new Option(d.person, v), 1);
      sel.value = v; txt.value = d && !d.person_id ? d.person : ""; $("[data-who-name]", w).hidden = v !== VISIT; txt.required = v === VISIT; auto[key] = sel.value + "|" + txt.value; return !!d; };
    let turn = 0; const take = async () => { const mine = ++turn, day = f.service_date.value, org = f.society_id.value; if (!day) return;
      const list = (await api.dutiesList(org || churchId, day, day).catch(() => [])).filter((d) => (d.society_id || "") === org && ["pendiente", "confirmado"].includes(d.status) && (org || d.service_type === f.service_type.value)); if (mine !== turn || !m.el.isConnected) return;
      const a = put("sup", $("#sup [data-who]", f), list.find((d) => d.role === "superintendente")), b = put("pre", f.preacher_person.closest("[data-who]"), list.find((d) => d.role === "predicador")); $("#from-pg", f).hidden = !(a || b); };
    [f.service_date, f.service_type, f.society_id].forEach((x) => x.addEventListener("change", take)); take(); }
  const op = $("#open-pres", m.el); if (op) op.addEventListener("click", async () => { try { window.open(await api.fileUrl(r.presentation_file), "_blank", "noopener"); } catch (x) { toast(friendlyError(x, t), "error"); } });
  const del = $("#del", m.el);
  if (del) del.addEventListener("click", () => {
    const d = modal(t("delete"), html`<form id="df" class="stack" novalidate>${field(t("hReason") + " *", html`<input name="reason" required minlength="3">`)}<div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="danger">${t("delete")}</button></div></form>`);
    $("#df", d.el).addEventListener("submit", async (e) => { e.preventDefault(); if (!e.target.reportValidity()) return; try { await api.serviceDelete(r.id, e.target.reason.value); d.close(); m.close(); toast(t("saved")); onDone(); } catch (x) { toast(friendlyError(x, t), "error"); } });
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true;
    const refs = $$("[data-bref] input", f); refs.forEach(checkRef);
    if (!f.reportValidity()) return;
    if (!f.preacher_person.value) { err.textContent = t("errPreacher"); err.hidden = false; f.preacher_person.focus(); return; }
    const btn = $("[type=submit]", f); btn.disabled = true;
    try {
      const pre = readWho(f.preacher_person.closest("[data-who]")), sup = readWho($("#sup [data-who]", f));
      const program = $$("[data-step]", ol).map((li) => { const kind = li.dataset.step, w = kind === "predicacion" ? null : $("[data-who]", li), x = $("[data-text]", li);
        return { kind, text: x ? x.value.trim() : "", ...(w ? readWho(w) : { person: "", name: "" }), refs: $$("[data-read] input", li).map((n) => n.value.trim()).filter(Boolean) }; })
        .filter((x) => x.kind === "predicacion" || x.text || x.person || x.name || x.refs.length);
      const p = { id: row ? row.id : null, church_id: churchId, service_date: f.service_date.value, service_time: f.service_time.value, service_type: f.service_type.value, topic: f.topic.value,
        preacher_person: pre.person, preacher_name: pre.name, superintendent_person: sup.person, superintendent_name: sup.name, program, title: f.title.value.trim(),
        presentation_link: f.presentation_link.value.trim(), notes: f.notes.value.trim(), society_id: f.society_id ? f.society_id.value : "",
        citations: $$("[data-cite]", m.el).map((d) => ({ reference: $("[name=ref]", d).value.trim(), comment: $("[name=cmt]", d).value.trim() })).filter((c) => c.reference) };
      GROUPS.forEach((g) => { p[g] = Math.max(0, parseInt(f[g].value, 10) || 0); });
      const file = f.pfile && f.pfile.files[0];
      if (file) { if (file.size > 25 * 1024 * 1024) throw new Error(t("docTooBig")); p.presentation_file = await api.fileUpload("org_document", { org: churchId }, file); }
      await api.serviceSave(p); m.close(); toast(row ? t("saved") : t("serviceSavedRoll")); onDone();
    } catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
