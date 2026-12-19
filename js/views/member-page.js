// A member's own page: everything the church knows about one person, their family, societies, positions,
// documents (in the church's Google Drive) and the history of changes.
import { t, getLang } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { empty, toast, modal, field } from "../ui.js";
import * as api from "../api.js";
import { personForm, age, initials } from "./person-form.js";
import { historyList } from "./history.js";
import { printList } from "../lists.js";
import { transferForm } from "./transfers.js";

const locale = () => (getLang() === "es" ? "es-US" : "en-US");
const fdate = (d) => (d ? new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(new Date(d + "T12:00:00")) : "");
const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

export async function renderPerson(view, app, id) {
  let p;
  try { p = await api.person(id); } catch (e) { return setHTML(view, html`<p class="error-box">${t("personNotFound")}</p><a class="btn soft" href="#/personas/miembros">← ${t("sMembers")}</a>`); }
  const canEdit = app.canEdit(p.church_id);
  const [mem, poss, fam, files, hist, mars] = await Promise.all([
    api.memberships([p.id]), api.personPositions(p.id).catch(() => []),
    p.family_id ? api.people(p.church_id).then((r) => r.filter((x) => x.family_id === p.family_id && x.id !== p.id)).catch(() => []) : [],
    api.filesList(p.id, null).catch(() => []), api.history(p.church_id, p.id, null, 100).catch(() => []), api.personMarriages(p.id).catch(() => [])]);
  const photo = p.photo_path && canEdit ? await api.photoUrl(p.photo_path).catch(() => "") : "";
  const title = document.getElementById("page-title"); if (title) title.textContent = app.fullName(p);
  const crumb = document.getElementById("crumb"); if (crumb) crumb.textContent = `${t("gPeople")} › ${t("sMembers")} › ${app.fullName(p)}`;
  const a = age(p.birth_date);
  const rows = (list) => list.filter(([, v]) => v).map(([k, v]) => html`<div class="kv"><dt>${k}</dt><dd>${v}</dd></div>`);
  const active = poss.filter((x) => !x.end_date), past = poss.filter((x) => x.end_date);
  const posName = (x) => (x.title === "otro" ? x.custom_title : t("pos_" + x.title)) + " · " + app.orgName(x.organization_id);
  const personal = [[t("sex"), p.sex ? t(p.sex === "F" ? "female" : "male") : ""], [t("birthDate"), p.birth_date ? `${fdate(p.birth_date)}${a ? ` (${t("yearsOld", { n: a })})` : ""}` : ""],
    [t("phone"), p.phone], [t("email"), p.email], [t("address"), p.address], [t("language"), p.preferred_language === "en" ? "English" : "Español"]];
  const church = [[t("baptism"), [fdate(p.baptism_date), p.baptism_place].filter(Boolean).join(" · ")], [t("presentation"), fdate(p.presentation_date)],
    ...mars.map((m) => [t("marriage"), [fdate(m.marriage_date), t("marriedTo", { name: m.spouse }), m.place].filter(Boolean).join(" · ")]),
    [t("joinedDate"), fdate(p.joined_date)], [t("cameFrom"), p.came_from], [t("abilities"), p.abilities]];
  setHTML(view, html`
    <div class="row between"><a class="btn ghost" href="#/personas/miembros">← ${t("sMembers")}</a>
      <span class="row">${canEdit ? html`<label class="check-inline preach-toggle"><input type="checkbox" id="preaches" ${p.preaches ? "checked" : ""}> ${t("preachesLabel")}</label>${p.status === "active" ? html`<button type="button" class="ghost" id="move">${t("transferMember")}</button>` : ""}<button type="button" class="primary" id="edit">${t("edit")}</button>` : ""}<button type="button" class="ghost" id="print">${t("printRecord")}</button></span></div>
    <section class="card glass person-head">
      ${photo ? html`<img class="ph-photo" src="${photo}" alt="${t("currentPhoto")}" width="96" height="96">` : html`<span class="ph-av" aria-hidden="true">${initials(p)}</span>`}
      <div class="grow"><h2>${app.fullName(p)}</h2>
        <p class="muted">${[app.churchLabel(p.church_id), a ? t("yearsOld", { n: a }) : ""].filter(Boolean).join(" · ")}</p>
        <div class="chips"><span class="badge ${p.status === "active" ? "ok" : "muted"}">${t("st_" + p.status)}</span>
          ${mem.map((m) => html`<span class="chip">${app.orgName(m.organization_id)}</span>`)}${active.map((x) => html`<span class="chip soft-chip">${posName(x)}</span>`)}</div></div></section>
    <section class="two">
      <div class="card glass"><h2>${t("personalData")}</h2><dl class="kvs">${rows(personal)}</dl></div>
      <div class="card glass"><h2>${t("churchLife")}</h2>${church.some(([, v]) => v) ? html`<dl class="kvs">${rows(church)}</dl>` : empty(t("noData"))}</div>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("family")}</h2>
        ${fam.length ? html`<ul class="list">${fam.map((f) => html`<li><a class="person" href="#/personas/miembros/${f.id}"><span class="av" aria-hidden="true">${initials(f)}</span><span>${app.fullName(f)}</span></a><span class="muted small">${[f.family_role ? t("fr_" + f.family_role) : "", age(f.birth_date) ? t("yearsOld", { n: age(f.birth_date) }) : ""].filter(Boolean).join(" · ")}</span></li>`)}</ul>` : empty(t("noFamily"))}
        ${p.emergency_name || p.emergency_phone ? html`<h3 class="sub-h">${t("emergency")}</h3><p>${[p.emergency_name, p.emergency_phone].filter(Boolean).join(" · ")}</p>` : ""}</div>
      <div class="card glass"><h2>${t("positionsHistory")}</h2>
        ${poss.length ? html`<ul class="list">${[...active, ...past].map((x) => html`<li><span class="who"><strong>${posName(x)}</strong><small>${x.end_date ? t("posEnded", { d: fdate(x.end_date) }) + (x.end_reason ? " · " + x.end_reason : "") : t("posCurrent")}</small></span></li>`)}</ul>` : empty(t("noPositions"))}</div>
    </section>
    ${canEdit && p.admin_notes ? html`<section class="card glass"><h2>${t("adminNotes")}</h2><p class="pre">${p.admin_notes}</p></section>` : ""}
    <section class="card glass"><div class="row between"><h2>${t("documents")}</h2>${canEdit ? html`<label class="btn soft file-btn">+ ${t("uploadDoc")}<input type="file" id="doc" hidden></label>` : ""}</div>
      <p class="muted small">${t("docsDrive")}</p>
      ${files.length ? html`<ul class="list">${files.map((f) => html`<li><span class="who"><strong>${f.name}</strong><small>${kb(f.size_bytes)} · ${new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(new Date(f.created_at))}</small></span>
        <span class="row"><button type="button" class="ghost" data-open="${f.id}">${t("open")}</button>${canEdit ? html`<button type="button" class="ghost" data-rm="${f.id}">${t("remove")}</button>` : ""}</span></li>`)}</ul>` : empty(t("noDocs"))}</section>
    <section class="card glass"><h2>${t("sHistory")}</h2>${historyList(hist)}</section>`);
  const reload = () => renderPerson(view, app, id);
  const e = $("#edit", view); if (e) e.addEventListener("click", () => personForm(app, p.church_id, p, reload));
  const mv = $("#move", view); if (mv) mv.addEventListener("click", () => transferForm(app, p.church_id, p, () => { location.hash = "#/personas/traslados"; }));
  const pr = $("#preaches", view); if (pr) pr.addEventListener("change", async () => { try { await api.personSetPreaches(p.id, pr.checked); toast(pr.checked ? t("nowPreaches") : t("saved")); } catch (x) { pr.checked = !pr.checked; toast(friendlyError(x, t), "error"); } });
  $("#print", view).addEventListener("click", () => printList(app.fullName(p), app.churchLabel(p.church_id), [t("field"), t("value")],
    [...personal, ...church, [t("societies"), mem.map((m) => app.orgName(m.organization_id)).join(", ")], [t("family"), fam.map((f) => app.fullName(f)).join(", ")],
      [t("positionsHistory"), active.map(posName).join(", ")], [t("emergency"), [p.emergency_name, p.emergency_phone].filter(Boolean).join(" · ")]].filter(([, v]) => v)));
  const doc = $("#doc", view);
  if (doc) doc.addEventListener("change", async () => {
    const f = doc.files[0]; if (!f) return;
    if (f.size > 25 * 1024 * 1024) return toast(t("docTooBig"), "error");
    toast(t("uploading"));
    try { await api.fileUpload("person_document", { person: p.id }, f); toast(t("saved")); reload(); } catch (x) { toast(friendlyError(x, t), "error"); }
  });
  $$("[data-open]", view).forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true; try { window.open(await api.fileUrl(b.dataset.open), "_blank", "noopener"); } catch (x) { toast(friendlyError(x, t), "error"); } b.disabled = false; }));
  $$("[data-rm]", view).forEach((b) => b.addEventListener("click", () => {
    const m = modal(t("remove"), html`<p>${t("docRemoveQ")}</p><div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="button" class="danger" id="ok">${t("remove")}</button></div>`);
    $("#ok", m.el).addEventListener("click", async () => { m.close(); try { await api.fileRemove(b.dataset.rm); toast(t("saved")); reload(); } catch (x) { toast(friendlyError(x, t), "error"); } });
  }));
}
