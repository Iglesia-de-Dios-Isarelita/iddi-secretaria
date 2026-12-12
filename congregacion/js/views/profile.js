// Mi perfil: the member's own record, family, societies and church leaders. Read-only: corrections go to the Secretario local.
import { t, friendly } from "../i18n.js";
import { html, setHTML, $, fmtDate } from "../../../js/util.js";
import { modal, toast, empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { val, dateVal, ageText, posLabel } from "./common.js";

export async function render(view, app) {
  const [me, fixes] = await Promise.all([api.me(), api.myCorrections()]);
  const p = me.person, fam = me.family;
  const row = (label, v) => html`<dt>${label}</dt><dd>${v}</dd>`;
  setHTML(view, html`
    <p class="note">${t("readOnlyNote")}</p>
    <section class="two">
      <div class="card glass"><h2>${t("pData")}</h2><dl class="dl">
        ${row(t("name"), app.fullName(p))}
        ${row(t("birth"), p.birth_date ? html`${fmtDate(p.birth_date)} · ${ageText(p.birth_date)}` : t("none"))}
        ${row(t("phone"), val(p.phone))}${row(t("email"), val(p.email))}${row(t("addressW"), val(p.address))}
        ${row(t("language"), p.preferred_language === "en" ? "English" : "Español")}</dl></div>
      <div class="card glass"><h2>${t("pChurchLife")}</h2><dl class="dl">
        ${row(t("baptism"), p.baptism_date ? html`${fmtDate(p.baptism_date)}${p.baptism_place ? " · " + p.baptism_place : ""}` : t("notBaptized"))}
        ${p.presentation_date ? row(t("presentation"), fmtDate(p.presentation_date)) : ""}
        ${row(t("joined"), dateVal(p.joined_date))}${p.came_from ? row(t("cameFrom"), p.came_from) : ""}${p.abilities ? row(t("abilities"), p.abilities) : ""}</dl>
        <h2 style="margin-top:16px">${t("pSocieties")}</h2>
        ${me.societies.length ? html`<div class="chips">${me.societies.map((s) => html`<span class="badge">${s.name}</span>`)}</div>` : html`<p class="muted">${t("noSocieties")}</p>`}
        ${me.positions.length ? html`<h2 style="margin-top:16px">${t("pPositions")}</h2><ul class="list">${me.positions.map((x) => html`<li><span class="who"><strong>${posLabel(x)}</strong><small>${x.org_name}</small></span><span class="muted small">${t("since", { d: fmtDate(x.since) })}</span></li>`)}</ul>` : ""}
      </div>
    </section>
    <section class="card glass"><h2>${t("pFamily")}${fam ? html` · <span class="muted">${fam.name}</span>` : ""}</h2>
      ${fam && fam.members.length ? html`<div class="fam">${fam.members.map((f) => html`<div class="person"><span class="av" aria-hidden="true">${(f.first_name[0] + (f.last_name[0] || "")).toUpperCase()}</span>
        <div><strong>${app.fullName(f)}</strong><small>${[f.family_role ? t("fr_" + f.family_role) : "", ageText(f.birth_date)].filter(Boolean).join(" · ")}</small>
          <small>${f.baptism_date ? t("baptism") + ": " + fmtDate(f.baptism_date) : f.presentation_date ? t("presentation") + ": " + fmtDate(f.presentation_date) : ""}</small>
          ${f.societies.length ? html`<small>${f.societies.join(", ")}</small>` : ""}</div></div>`)}</div>` : html`<p class="muted">${t("noFamily")}</p>`}
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("pEmergency")}</h2><dl class="dl">${row(t("name"), val(p.emergency_name))}${row(t("phone"), val(p.emergency_phone))}</dl></div>
      <div class="card glass"><h2>${t("pLeaders")}</h2>
        ${me.leaders.length ? html`<ul class="list">${me.leaders.map((l) => html`<li><span class="who"><strong>${l.name}</strong><small>${t("pos_" + l.title)}</small></span>${l.email ? html`<a href="mailto:${l.email}">${l.email}</a>` : ""}</li>`)}</ul>` : empty(t("none"))}</div>
    </section>
    <section class="card glass">
      <div class="row between"><h2>${t("myFixes")}</h2><button type="button" class="soft" id="fix">${t("fixData")}</button></div>
      ${fixes.length ? html`<div>${fixes.map((f) => html`<div class="req"><div class="status-row"><span class="muted small">${fmtDate(f.created_at)}</span>
        <span class="badge ${f.status === "done" ? "ok" : f.status === "declined" ? "muted" : "warn"}">${t("fx_" + f.status)}</span></div><p>${f.message}</p>
        ${f.note ? html`<p class="reply">${f.note}</p>` : ""}</div>`)}</div>` : ""}
    </section>`);
  $("#fix", view).addEventListener("click", () => openFix(app));
}

function openFix(app) {
  const m = modal(t("fixTitle"), html`<form id="ff" class="stack" novalidate>
    <p class="muted">${t("fixHelp")}</p>
    <label class="field"><span class="field-label">${t("fixTitle")}</span><textarea name="msg" rows="4" maxlength="2000" required placeholder="${t("fixPh")}"></textarea></label>
    <p class="error-box" id="ferr" role="alert" hidden></p>
    <div class="row end"><button type="button" data-close>${t("cancel")}</button><button class="primary" type="submit">${t("send")}</button></div></form>`);
  const f = $("#ff", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#ferr", m.el), btn = $("[type=submit]", f), msg = f.msg.value.trim();
    if (msg.length < 3) { err.textContent = t("errWriteFix"); err.hidden = false; return; }
    btn.disabled = true;
    try { await api.correctionSubmit(msg); m.close(); toast(t("fixSent")); app.rerender(); }
    catch (x) { btn.disabled = false; err.textContent = friendly(x); err.hidden = false; }
  });
}
