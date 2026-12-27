// One acta: the form (who was present, the details, the topics, the agreements) and the finished document made from it,
// to read on screen, print or download as a PDF.
import { t, getLang } from "../i18n.js";
import { html, raw, setHTML, $, $$, esc, download, friendlyError } from "../util.js";
import { field, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay, fmtTime } from "../dates.js";
import { roleName } from "./society-board.js";

const longDay = (d) => new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { dateStyle: "long" }).format(new Date(d + "T12:00:00"));
export const CHURCH = "Iglesia de Dios (Israelita)";
const withArticle = (n) => (getLang() !== "es" ? n : /^sociedad/i.test(n) ? "la " + n : /^(departamento|grupo|coro|ministerio)/i.test(n) ? "el " + n : n);
const lines = (s) => (s || "").split("\n").map((x) => x.trim()).filter(Boolean);

export async function minuteForm(app, org, m, onDone) {
  const o = app.byId.get(org) || {}, church = o.kind === "church";
  let held = [], members = [];
  try { held = (await api.boardGet(org)).held; members = church ? (await api.people(org)).filter((p) => p.status === "active") : await api.peopleIn(org); } catch (x) { if (!held.length) return toast(friendlyError(x, t), "error"); }
  const board = []; held.forEach((h) => { const was = board.find((x) => x.person === h.person_id); if (was) was.role += ", " + roleName(h); else board.push({ person: h.person_id, name: h.person, role: roleName(h), title: h.title }); });
  const ord = ["encargado", "lider", "suplente", "secretario", "tesorero"], at = (x) => (ord.includes(x.title) ? ord.indexOf(x.title) : 9); board.sort((a, b) => at(a) - at(b));
  const rest = members.filter((p) => !board.some((x) => x.person === p.id)).map((p) => ({ person: p.id, name: app.fullName(p) })).sort((a, b) => a.name.localeCompare(b.name));
  const d = (m && m.details) || {}, was = (m && m.present) || [], officer = (k) => (board.find((x) => x.title === k || (k === "encargado" && x.title === "lider")) || {}).name || "";
  const r = m || { meeting_date: today(), title: church ? t("boardMeeting") : t("acMeeting"), agreements: [] };
  const on = (p) => (m ? was.some((x) => x.person === p.person) : false);
  // names from before, people who left since, and what was written by hand stay in "Otros"
  const others = m ? [...was.filter((x) => !x.person || ![...board, ...rest].some((p) => p.person === x.person)).map((x) => x.name), ...(was.length ? [] : lines((m.attendees || "").replaceAll(",", "\n")))] : [];
  const pick = (p, grp) => html`<label class="ac-pick"><input type="checkbox" data-present="${grp}" value="${p.person}" ${on(p) ? "checked" : ""}><span>${p.name}${p.role ? html`<small>${p.role}</small>` : ""}</span></label>`;
  const agRow = (a = {}) => html`<li class="ag-row" data-agid="${a.id || ""}"><span class="num-tag">${a.number || t("newWord")}</span>
    <textarea rows="2" maxlength="2000" aria-label="${t("agreementWord")}" ${a.status && a.status !== "vigente" ? "readonly" : ""}>${a.body || ""}</textarea></li>`;
  const who = (name, label, v) => field(label, html`<input name="${name}" list="ac-names" maxlength="120" value="${v || ""}" autocomplete="off">`);
  const dlg = modal(m ? t("editMinute") : t("newMinute"), html`<form id="mnf" class="stack" novalidate>
    <datalist id="ac-names">${[...board, ...rest].map((p) => html`<option value="${p.name}"></option>`)}</datalist>
    <p class="muted small">${t("acHelp")}</p>
    ${field(t("titleWord") + " *", html`<input name="title" required minlength="2" maxlength="160" value="${r.title}">`)}
    <div class="ac-grid">${field(t("date") + " *", html`<input type="date" name="meeting_date" required max="${today()}" value="${r.meeting_date}">`)}${field(t("acStart"), html`<input type="time" name="start_time" value="${d.start_time || ""}">`)}${field(t("acEnd"), html`<input type="time" name="end_time" value="${d.end_time || ""}">`)}</div>
    ${field(t("acPlace"), html`<input name="place" maxlength="200" value="${d.place || ""}" placeholder="${t("acPlacePh")}">`)}
    <div class="grid2">${who("presides", t("acPresides"), m ? d.presides : officer("encargado"))}${who("secretary", t("acSecretary"), m ? d.secretary : officer("secretario"))}${who("prayer_open", t("acPrayerOpen"), d.prayer_open)}${who("prayer_close", t("acPrayerClose"), d.prayer_close)}</div>
    <fieldset class="plain stack"><legend>${t("attendeesWord")} <span id="ac-n" class="badge info"></span></legend>
      ${board.length ? html`<div class="row between"><strong class="small">${t("acBoard")}</strong><button type="button" class="link-btn" data-all="directiva">${t("acAll")}</button></div><div class="ac-picks">${board.map((p) => pick(p, "directiva"))}</div>` : ""}
      ${rest.length ? html`<div class="row between"><strong class="small">${t(church ? "acChurch" : "acMembers")}</strong><button type="button" class="link-btn" data-all="miembro">${t("acAll")}</button></div>
        ${rest.length > 12 ? html`<input type="search" id="ac-q" placeholder="${t("search")}" aria-label="${t("search")}">` : ""}<div class="ac-picks scroll">${rest.map((p) => pick(p, "miembro"))}</div>` : ""}
      <label class="ac-pick"><input type="checkbox" id="ac-other" ${others.length ? "checked" : ""}><span>${t("acOther")}</span></label>
      <div id="ac-others" ${others.length ? "" : "hidden"}>${field(t("acOtherNames"), html`<textarea name="others" rows="3" maxlength="4000">${others.join("\n")}</textarea>`)}</div></fieldset>
    ${field(t("acAgenda"), html`<textarea name="agenda" rows="3" maxlength="5000" placeholder="${t("acAgendaPh")}">${d.agenda || ""}</textarea>`)}
    ${field(t("acBody"), html`<textarea name="body" rows="7" maxlength="30000" placeholder="${t("minuteTextPh")}">${r.body || ""}</textarea>`)}
    <fieldset class="plain stack"><legend>${t("agreementsWord")}</legend><p class="muted small">${t("agreementsHelp")}</p><ul class="list ag-list">${r.agreements.map(agRow)}</ul><div><button type="button" class="soft" id="add-ag">+ ${t("addAgreement")}</button></div></fieldset>
    ${field(t("acNext"), html`<input type="date" name="next_date" value="${d.next_date || ""}">`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("acSave")}</button></div></form>`, { wide: true, keep: true });
  const el = dlg.el, f = $("#mnf", el), ags = $(".ag-list", el), boxes = () => $$("[data-present]", el);
  const count = () => { $("#ac-n", el).textContent = boxes().filter((b) => b.checked).length + ($("#ac-other", el).checked ? lines(f.others.value).length : 0); };
  el.addEventListener("change", count); f.others.addEventListener("input", count); count();
  $("#ac-other", el).addEventListener("change", (e) => { $("#ac-others", el).hidden = !e.target.checked; if (e.target.checked) f.others.focus(); });
  $$("[data-all]", el).forEach((b) => b.addEventListener("click", () => { const l = boxes().filter((x) => x.dataset.present === b.dataset.all && !x.closest("label").hidden), v = l.some((x) => !x.checked); l.forEach((x) => { x.checked = v; }); count(); }));
  const flat = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), q = $("#ac-q", el);
  if (q) q.addEventListener("input", () => boxes().filter((x) => x.dataset.present === "miembro").forEach((x) => { const l = x.closest("label"); l.hidden = !flat(l.textContent).includes(flat(q.value)); }));
  $("#add-ag", el).addEventListener("click", () => { ags.insertAdjacentHTML("beforeend", String(agRow())); ags.lastElementChild.querySelector("textarea").focus(); });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    const present = [...boxes().filter((b) => b.checked).map((b) => { const p = [...board, ...rest].find((x) => x.person === b.value); return { person: p.person, name: p.name, role: p.role || "", grp: b.dataset.present }; }), ...($("#ac-other", el).checked ? lines(f.others.value).map((name) => ({ name, grp: "otro" })) : [])];
    const details = Object.fromEntries(["start_time", "end_time", "place", "presides", "secretary", "prayer_open", "prayer_close", "agenda", "next_date"].map((k) => [k, f[k].value.trim()]));
    const agreements = [...ags.querySelectorAll(".ag-row")].map((li) => ({ id: li.dataset.agid || null, body: li.querySelector("textarea").value.trim() })).filter((a) => a.body);
    try { const id = await api.minuteSave({ id: m ? m.id : null, organization_id: org, meeting_date: f.meeting_date.value, title: f.title.value.trim(), attendees: present.map((p) => p.name + (p.role ? ` (${p.role})` : "")).join(", ").slice(0, 2000), body: f.body.value.trim(), agreements, present, details });
      dlg.close(); toast(t("saved")); onDone(id, Number(f.meeting_date.value.slice(0, 4))); }
    catch (x) { btn.disabled = false; $("#err", el).textContent = friendlyError(x, t); $("#err", el).hidden = false; }
  });
}

// the document as plain parts, so the screen, the print and the PDF always say the same
function parts(app, m) {
  const o = app.byId.get(m.organization_id) || {}, ch = o.kind === "church" ? o : app.byId.get(o.parent_id) || {}, d = m.details || {}, out = [], names = (g) => (m.present || []).filter((p) => p.grp === g);
  const body = o.kind === "church" ? t("acOrgBoard", { church: ch.name || "" }) : t("acOrgSoc", { org: withArticle(m.org_name), church: ch.name || "" });
  let s = t("acIntro", { date: longDay(m.meeting_date), at: d.start_time ? t("acAt", { h: fmtTime(d.start_time) }) : "", place: d.place ? t("acIn", { p: d.place }) : "", org: body });
  if (d.presides) s += " " + t("acPres", { name: d.presides }); if (d.prayer_open) s += " " + t("acPrayO", { name: d.prayer_open });
  out.push({ p: s });
  const groups = [["acBoard", names("directiva")], [o.kind === "church" ? "acChurch" : "acMembers", names("miembro")], ["acOther", names("otro")]].filter(([, l]) => l.length);
  if (groups.length || m.attendees) out.push({ h: t("attendeesWord") });
  if (groups.length) groups.forEach(([k, l]) => out.push({ b: t(k), p: l.map((p) => p.name + (p.role ? ` (${p.role})` : "")).join(", ") + "." })); else if (m.attendees) out.push({ p: m.attendees });
  if (d.agenda) out.push({ h: t("acAgendaH") }, ...lines(d.agenda).map((x, i) => ({ n: `${i + 1}.`, p: x.replace(/^\d+[.)]\s*/, "") })));
  if (m.body) out.push({ h: t("acBody") }, ...m.body.split(/\n+/).filter((x) => x.trim()).map((p) => ({ p: p.trim() })));
  if (m.agreements.length) out.push({ h: t("agreementsWord") }, ...m.agreements.map((a) => ({ n: a.number, p: a.body + (a.status !== "vigente" ? ` (${t("ag_" + a.status)})` : "") })));
  const end = [d.prayer_close ? t("acPrayC", { name: d.prayer_close }) : "", d.end_time ? t("acEnded", { h: fmtTime(d.end_time) }) : "", d.next_date ? t("acNextAt", { date: longDay(d.next_date) }) : ""].filter(Boolean).join(" ").replace(/\.\.(?=\s|$)/g, ".");
  if (end) out.push({ h: t("acClosing") }, { p: end });
  const enc = (m.present || []).find((p) => p.grp === "directiva" && (p.role || "").startsWith(t("pos_encargado")));
  return { title: t("acDoc"), sub: m.title, place: [o.kind === "church" ? "" : m.org_name, t("churchOf", { name: ch.name || "" })].filter(Boolean).join(" · "), out, signs: [[d.secretary || "", t("pos_secretario")], [enc ? enc.name : d.presides || "", t("pos_encargado")]] };
}
const markup = (x) => `<header><img src="assets/emblem-navy.png" alt="" width="58" height="61"><div><b>${esc(CHURCH)}</b><span>${esc(x.place)}</span></div></header><h1>${esc(x.title)}</h1><p class="ac-sub">${esc(x.sub)}</p>
  ${x.out.map((p) => (p.h ? `<h2>${esc(p.h)}</h2>` : `<p${p.n ? ' class="ac-n"' : ""}>${p.n ? `<b>${esc(p.n)}</b> ` : ""}${p.b ? `<b>${esc(p.b)}:</b> ` : ""}${esc(p.p)}</p>`)).join("")}
  <div class="ac-signs">${x.signs.map(([n, r]) => `<span><b>${esc(n) || "&nbsp;"}</b>${esc(r)}</span>`).join("")}</div>`;

export function openActa(app, m, onEdit) {
  const x = parts(app, m), dlg = modal(m.title, html`<div class="stack"><article class="acta-doc" lang="${getLang()}">${raw(markup(x))}</article>
    <div class="row end wrap"><button type="button" class="ghost" id="ac-edit">${t("edit")}</button><button type="button" class="soft" id="ac-print">${t("print")}</button><button type="button" class="primary" id="ac-pdf">${t("acPdf")}</button></div></div>`, { wide: true });
  $("#ac-edit", dlg.el).addEventListener("click", () => { dlg.close(); onEdit(); });
  $("#ac-print", dlg.el).addEventListener("click", () => { dlg.close(); const area = document.createElement("section"); area.id = "print-area"; setHTML(area, raw(`<article class="acta-doc">${markup(x)}</article>`));
    document.body.append(area); document.body.classList.add("printing"); const done = () => { area.remove(); document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); }; window.addEventListener("afterprint", done); setTimeout(() => window.print(), 80); });
  $("#ac-pdf", dlg.el).addEventListener("click", async (e) => { const b = e.currentTarget; b.disabled = true;
    try { download(`Acta-${m.meeting_date}.pdf`, await actaPdf(x)); toast(t("acPdfDone")); } catch (err) { toast(friendlyError(err, t), "error"); } b.disabled = false; });
}

export async function actaPdf(x) {
  const { Doc, emblemJpeg, textWidth, NAVY, INK, MUTED } = await import("../certificate.js");
  const d = new Doc(), L = 72, R = 540, emblem = await emblemJpeg(); let y = 742;
  const room = (n) => { if (y - n < 72) { d.newPage(); y = 726; } };
  if (emblem) d.image(emblem, L, y - 44, 46, 46 * (emblem.h / emblem.w));
  d.text(L + 60, y - 12, CHURCH, 14, true, "left", NAVY); d.text(L + 60, y - 30, x.place, 10.5, false, "left", MUTED); d.line(L, y - 58, R, y - 58, 1.2, NAVY); y -= 90;
  d.text(306, y, x.title, 18, true, "center", NAVY); y -= 20; d.text(306, y, x.sub, 12, false, "center", MUTED); y -= 30;
  // words one by one, so a bold label and its text share the line; the last line of a paragraph is not left alone
  const para = (runs, indent = 0) => { let cx = L + indent; const words = runs.flatMap(([s, bold]) => s.split(/\s+/).filter(Boolean).map((w) => [w, bold])); room(17);
    words.forEach(([w, bold]) => { let tw = textWidth(w, 11.5, bold); if (cx + tw > R && cx > L + indent) { y -= 17; cx = L + indent; room(17); }
      while (tw > R - L - indent) { let k = w.length; while (textWidth(w.slice(0, k), 11.5, bold) > R - L - indent) k--; d.text(cx, y, w.slice(0, k), 11.5, bold); w = w.slice(k); y -= 17; room(17); tw = textWidth(w, 11.5, bold); }
      d.text(cx, y, w, 11.5, bold); cx += tw + textWidth(" ", 11.5, false); }); y -= 25; };
  for (const p of x.out) { if (p.h) { room(60); y -= 4; d.text(L, y, p.h, 13, true, "left", NAVY); y -= 21; } else para([...(p.n ? [[p.n, true]] : []), ...(p.b ? [[p.b + ":", true]] : []), [p.p, false]]); }
  room(90); y -= 56; x.signs.forEach(([n, r], i) => { const sx = i ? 330 : L; d.line(sx, y, sx + 210, y, 0.8, INK); d.text(sx + 105, y - 15, n, 11, true, "center"); d.text(sx + 105, y - 30, r, 10, false, "center", MUTED); });
  d.footer((i, n) => (n > 1 ? `${i} / ${n}` : ""));
  return new Blob([d.bytes()], { type: "application/pdf" });
}
