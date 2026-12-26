// Obreros › Exaltación: the local church asks the zone to move an obrero to the next jerarquía.
// The zone reviews the file, schedules the visit, gives and grades the test (built by the zone or the country),
// shows the QR so the church gives its opinion anonymously, then the zone Secretario and Encargado sign.
// The signed certificate (PDF with a QR to verify it) is made on this device and saved to the church's Drive.
import { t, getLang } from "../i18n.js";
import { html, raw, setHTML, $, $$, todayISO, friendlyError, fmtDateTime } from "../util.js";
import { modal, field, options, toast, empty } from "../ui.js";
import * as api from "../api.js";
import { RANKS, rankLabel, badge, scopeOf, scopePicker, dateLine, kv, sign } from "./ob-common.js";
import { askExaltacion } from "./ob-directory.js";
import { qrSvg, certificatePdf, emblemJpeg } from "../certificate.js";

const OPEN = ["requested", "review", "visit"];
export const feedbackUrl = (code) => `${location.origin}/obreros/opinion/?c=${encodeURIComponent(code)}`;
export const verifyUrl = (code) => `${location.origin}/verificar/?c=${encodeURIComponent(code)}`;

export async function render(view, app, rest = []) {
  if (rest[0]) return detail(view, app, rest[0]);
  const scope = scopeOf(app);
  const rows = await api.promotionsList(scope);
  const canAsk = app.churches().some((c) => app.isLocalOf(c.id));
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}
      ${canAsk ? html`<button type="button" class="primary" id="ex-new">${t("exNew")}</button>` : ""}</div>
    <h2 class="sub-h">${t("exList")}</h2>
    ${rows.length ? html`<ul class="list">${rows.map((r) => html`<li><a class="row between wrap" href="#/obreros/promociones/${r.id}">
      <span><strong>${r.person}</strong><br><small class="muted">${r.church} · ${rankLabel(r.from_rank)} → ${rankLabel(r.to_rank)} · ${dateLine(r.requested_at)}</small></span>
      <span class="steps-line">${badge(r.status)}${r.visit_date && OPEN.includes(r.status) ? html`<small class="badge">${t("exVisitDate")}: ${dateLine(r.visit_date)}</small>` : ""}
        ${r.can_act && OPEN.includes(r.status) ? html`<small class="badge info">${t("st_pending")}</small>` : ""}</span></a></li>`)}</ul>` : empty(t("exNone"))}
  </section>`);
  const nb = $("#ex-new", view);
  if (nb) nb.addEventListener("click", () => pickObrero(app, () => render(view, app)));
}

async function pickObrero(app, done) {
  const churches = app.churches().filter((c) => app.isLocalOf(c.id));
  const all = (await Promise.all(churches.map((c) => api.obrerosList(c.id)))).flat();
  const list = all.filter((o, i) => all.findIndex((x) => x.person_id === o.person_id) === i && o.status === "active" && o.rank !== "ministro" && !o.open_promotion);
  if (!list.length) return toast(t("exNoObreros"), "bad");
  const m = modal(t("exNew"), html`<form class="stack" id="ex-pick">${field(t("obChooseObrero"), html`<select name="p" required>${options(list.map((o) => [o.person_id, `${o.name} · ${rankLabel(o.rank)} · ${o.church}`]), "", t("obChooseObrero"))}</select>`)}
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("next")}</button></div></form>`);
  $("#ex-pick", m.el).addEventListener("submit", (e) => { e.preventDefault(); const v = e.target.p.value; if (!v) return; m.close(); askExaltacion(app, list.find((o) => o.person_id === v), done); });
}

async function detail(view, app, id) {
  const pr = await api.promotionGet(id);
  const again = () => detail(view, app, id);
  const nat = pr.step_level === "national";   // country without zone officers: one national signature
  const open = OPEN.includes(pr.status), act = pr.can_act && open;
  const g = pr.grade, sigs = pr.signatures || [], fb = pr.feedback;
  const st = (n) => { const order = { requested: 1, review: 2, visit: 3, approved: 7, rejected: 0, cancelled: 0 }[pr.status];
    if (pr.status === "approved") return "done";
    if (n === 1) return order > 1 ? "done" : order === 1 ? "now" : "later";
    if (n === 2) return order >= 3 ? "done" : order === 2 ? "now" : "later";
    if (n === 3) return g && g.passed ? "done" : order >= 2 ? "now" : "later";
    if (n === 4) return order === 3 ? "now" : "later";
    if (n === 5) return order === 3 && g && g.passed ? "now" : "later";
    return "later"; };
  const step = (n, title, body) => html`<li class="ex-step" data-state="${pr.status === "rejected" ? "later" : st(n)}"><h3><span class="ex-num">${n}</span>${title}</h3>${body}</li>`;
  const file = pr.file || {};
  setHTML(view, html`<section class="card glass stack">
    <a href="#/obreros/promociones" class="link-btn">← ${t("exBack")}</a>
    <div class="row between wrap"><h2 style="margin:0">${pr.person}</h2>${badge(pr.status)}</div>
    <dl class="kvs">${kv(t("churchWord"), `${pr.church} · ${pr.zone || ""}`)}${kv(t("exFrom"), rankLabel(pr.from_rank))}${kv(t("exTo"), rankLabel(pr.to_rank))}
      ${kv(t("exRequestedBy"), `${pr.requested_by_name || ""} · ${dateLine(pr.requested_at)}`)}${pr.reason ? kv(t("exReason"), pr.reason) : ""}
      ${pr.decision_note ? kv(t("exRejectWhy"), pr.decision_note) : ""}</dl>
    ${pr.status === "approved" ? html`<p class="note">${t("exApproved", { acta: pr.acta_number || "" })}</p>` : ""}
    <ol class="ex-steps">
      ${step(1, t("exStep1"), html`
        <p class="muted small">${t("obRanksHist")}: ${(file.ranks || []).map((r) => `${rankLabel(r.rank)} (${dateLine(r.from_date)})`).join(" · ")}</p>
        ${(file.documents || []).length ? html`<ul class="plain-list">${file.documents.map((d) => html`<li class="row between"><span>${d.name} ${d.review_status === "pending" ? badge("pending") : ""}</span><button type="button" class="ghost" data-open="${d.id}">${t("obOpen")}</button></li>`)}</ul>` : html`<p class="muted small">${t("obNoDocs")}</p>`}
        ${pr.review_notes ? html`<p class="small"><strong>${t("exReviewNotes")}:</strong> ${pr.review_notes}</p>` : ""}
        ${act && pr.status === "requested" ? html`<form class="stack" id="f-review">${field(t("exReviewNotes"), html`<textarea name="notes" rows="2" maxlength="1000"></textarea>`)}
          <div class="row end"><button class="primary">${t("exStartReview")}</button></div></form>` : ""}`)}
      ${step(2, t("exStep2"), html`
        ${pr.visit_date ? html`<p><strong>${t("exVisitDate")}:</strong> ${dateLine(pr.visit_date)}</p>` : ""}
        ${act && ["review", "visit"].includes(pr.status) ? html`<form class="row wrap" id="f-visit">${field(t("exVisitDate"), html`<input type="date" name="d" min="${todayISO()}" value="${pr.visit_date || ""}" required>`)}
          <button class="${pr.status === "visit" ? "soft" : "primary"}" style="align-self:end">${pr.status === "visit" ? t("exChangeVisit") : t("exSetVisit")}</button></form>` : ""}`)}
      ${step(3, t("exTest"), testBody(pr))}
      ${step(4, t("exQr"), pr.status === "visit" && pr.can_act && pr.feedback_code ? html`
        <p class="muted small">${t("exQrHelp")}</p>
        <div class="qr-box">${raw(qrSvg(feedbackUrl(pr.feedback_code), 240, t("exQr")))}<strong>${pr.person} · ${rankLabel(pr.to_rank)}</strong></div>
        <div class="row end wrap"><button type="button" class="soft" id="qr-copy">${t("exQrCopy")}</button><button type="button" class="primary" id="qr-full">${t("exQrFull")}</button></div>
        ${answers(fb)}` : html`${pr.status === "approved" ? answers(fb) : html`<p class="muted small">${t("exVisitFirst")}</p>`}`)}
      ${step(5, nat ? t("exStep5Nat") : t("exStep5"), html`<p class="muted small">${nat ? t("exSignHelpNat") : t("exSignHelp")}</p>
        ${sigs.length ? html`<div class="sig-row">${sigs.map((s) => html`<div class="sig-card">${s.picture ? html`<img src="${s.picture}" alt="${t("exSigned")}: ${s.name}">` : ""}<strong>${s.name}</strong><small class="muted">${s.role} · ${fmtDateTime(s.at)}</small></div>`)}</div>` : ""}
        ${act && pr.status === "visit" ? (g && g.passed ? html`<div class="row end"><button type="button" class="primary" id="f-sign">${t("exSign")}</button></div>` : html`<p class="small">${t("exNeedPass")}</p>`) : ""}`)}
      ${step(6, t("exStep6"), pr.status === "approved" ? html`<p class="small">${t("certCode")}: <strong>${pr.certificate_code || ""}</strong></p>
        <div class="row end wrap">${pr.certificate && pr.certificate.file_id ? html`<button type="button" class="primary" data-open="${pr.certificate.file_id}">${t("exCertOpen")}</button>` : ""}
          ${(pr.can_act || app.canEdit(pr.church_id)) ? html`<button type="button" class="${pr.certificate && pr.certificate.file_id ? "soft" : "primary"}" id="f-cert">${t("exCertMake")}</button>` : ""}</div>
        <p class="muted small">${t("otherDocsLater")}</p>` : "")}
    </ol>
    ${act ? html`<div class="row end"><button type="button" class="ghost danger-text" id="f-reject">${t("exReject")}</button></div>` : ""}
    ${!pr.can_act && open ? html`<p class="muted small">${nat ? t("exOnlyNat") : t("exOnlyZone")}</p>` : ""}
  </section>`);
  wire(view, app, pr, again);
}

function answers(fb) {
  if (!Array.isArray(fb)) return "";
  return html`<details><summary>${t("exAnswers", { n: fb.length })}</summary>
    ${fb.length ? html`<div>${fb.map((f) => html`<div class="answer"><small class="muted">${t("exAnon")} · ${fmtDateTime(f.at)}</small>
      ${(f.answers || []).map((a) => html`<p class="q">${a.q}</p><p>${a.a || "—"}</p>`)}</div>`)}</div>` : html`<p class="muted small">${t("exNoAnswers")}</p>`}</details>`;
}

function testBody(pr) {
  const g = pr.grade, canGrade = pr.can_grade && ["review", "visit"].includes(pr.status);
  const result = g ? html`<p>${g.passed ? badge("approved", t("exPassed")) : badge("rejected", t("exFailed"))}
      <strong> ${t("exTotal")}: ${g.total} / ${g.max} (${g.pct}%)</strong> <small class="muted">· ${t("exPassNeed", { n: g.pass_pct })}</small></p>
    <p class="muted small">${g.title} · ${t("exGradedBy", { name: g.by || "", at: fmtDateTime(g.at) })}</p>${g.notes ? html`<p class="small">${g.notes}</p>` : ""}` : "";
  if (!canGrade) return result || html`<p class="muted small">${t("exVisitFirst")}</p>`;
  const exams = pr.exams || [];
  if (!exams.length) return html`${result}<p class="small">${t("exNoTests", { rank: rankLabel(pr.to_rank) })}</p>`;
  return html`${result}<details ${g ? "" : "open"}><summary>${g ? t("exRegrade") : t("exGradeSave")}</summary>
    <form class="stack" id="f-grade">${field(t("exChooseTest"), html`<select name="exam">${options(exams.map((e) => [e.id, `${e.title} · ${e.org_name}`]), g ? g.exam_id : exams[0].id)}</select>`)}
      <div id="g-qs"></div>${field(t("obNotes"), html`<textarea name="notes" rows="2" maxlength="1000">${g ? g.notes || "" : ""}</textarea>`)}
      <p class="error-box" role="alert" hidden></p>
      <div class="row between"><strong id="g-total"></strong><button class="primary">${t("exGradeSave")}</button></div></form></details>`;
}

function wire(view, app, pr, again) {
  const run = async (fn, ok) => { try { await fn(); if (ok) toast(ok); again(); } catch (x) { toast(friendlyError(x, t), "bad"); } };
  $$("[data-open]", view).forEach((b) => b.addEventListener("click", async () => { try { window.open(await api.fileUrl(b.dataset.open), "_blank", "noopener"); } catch (x) { toast(friendlyError(x, t), "bad"); } }));
  const fr = $("#f-review", view); if (fr) fr.addEventListener("submit", (e) => { e.preventDefault(); run(() => api.promotionStep(pr.id, "review", null, fr.notes.value)); });
  const fv = $("#f-visit", view); if (fv) fv.addEventListener("submit", (e) => { e.preventDefault(); run(() => api.promotionStep(pr.id, "visit", fv.d.value, null), t("exVisitSet")); });
  const rj = $("#f-reject", view); if (rj) rj.addEventListener("click", () => {
    const m = modal(t("exReject"), html`<form class="stack" id="rj">${field(t("exRejectWhy"), html`<textarea name="why" rows="3" required maxlength="1000"></textarea>`)}
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button class="primary">${t("exReject")}</button></div></form>`);
    $("#rj", m.el).addEventListener("submit", (e) => { e.preventDefault(); m.close(); run(() => api.promotionStep(pr.id, "reject", null, e.target.why.value), t("exRejected")); });
  });
  // grading
  const fg = $("#f-grade", view);
  if (fg) {
    const qs = $("#g-qs", fg), total = $("#g-total", fg), err = $(".error-box", fg);
    const exam = () => (pr.exams || []).find((e) => e.id === fg.exam.value);
    const sum = () => { const e = exam(); let got = 0, max = 0; $$("input[data-q]", qs).forEach((i) => { got += Number(i.value || 0); max += Number(i.max); });
      total.textContent = `${t("exTotal")}: ${got} / ${max}${max ? ` (${Math.round((1000 * got) / max) / 10}%) · ${t("exPassNeed", { n: e.pass_pct })}` : ""}`; };
    const draw = () => { const e = exam(), old = pr.grade && pr.grade.exam_id === e.id ? pr.grade.scores : [];
      setHTML(qs, html`${e.instructions ? html`<p class="muted small">${e.instructions}</p>` : ""}${e.questions.map((q, i) => html`<label class="q-grade"><span>${i + 1}. ${q.text} <small class="muted">${t("exOf", { n: q.points })}</small></span>
        <input type="number" inputmode="decimal" min="0" max="${q.points}" step="0.5" data-q="${i}" value="${old[i] ?? ""}" aria-label="${t("exScore")} ${i + 1}" required></label>`)}`);
      $$("input[data-q]", qs).forEach((i) => i.addEventListener("input", sum)); sum(); };
    fg.exam.addEventListener("change", draw); draw();
    fg.addEventListener("submit", async (e) => { e.preventDefault(); err.hidden = true;
      const scores = $$("input[data-q]", qs).map((i) => Number(i.value));
      try { const r = await api.promotionGrade(pr.id, fg.exam.value, scores, fg.notes.value); toast(r.passed ? t("exPassed") : t("exFailed"), r.passed ? "ok" : "bad"); again(); }
      catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; } });
  }
  // QR on the screen
  const cp = $("#qr-copy", view); if (cp) cp.addEventListener("click", async () => { try { await navigator.clipboard.writeText(feedbackUrl(pr.feedback_code)); toast(t("exCopied")); } catch (e) { prompt(t("exQrCopy"), feedbackUrl(pr.feedback_code)); } });
  const full = $("#qr-full", view); if (full) full.addEventListener("click", () => {
    const d = document.createElement("div"); d.className = "qr-full"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", t("exQr"));
    d.innerHTML = `${qrSvg(feedbackUrl(pr.feedback_code), 560, t("exQr"))}<h2 style="margin:0">${t("exQr")}</h2><p style="margin:0;max-width:640px">${t("exQrHelp").replace(/[<>&]/g, "")}</p><button type="button" class="primary">${t("close")}</button>`;
    const close = () => { d.remove(); document.removeEventListener("keydown", esc); };
    const esc = (e) => { if (e.key === "Escape") close(); };
    d.querySelector("button").addEventListener("click", close); document.addEventListener("keydown", esc); document.body.append(d); d.querySelector("button").focus();
    try { d.requestFullscreen && d.requestFullscreen().catch(() => {}); } catch (e) { /* not supported */ }
  });
  // signing and the certificate
  const sg = $("#f-sign", view); if (sg) sg.addEventListener("click", async () => {
    const sig = await sign(app, t("exDocTitle", { name: pr.person, rank: rankLabel(pr.to_rank) })); if (!sig) return;
    try { const r = await api.promotionSign(pr.id, sig); toast(t("exSigned"));
      if (r && r.approved) { const fresh = await api.promotionGet(pr.id); await makeCertificate(fresh); }
      again(); } catch (x) { toast(friendlyError(x, t), "bad"); }
  });
  const ct = $("#f-cert", view); if (ct) ct.addEventListener("click", async () => { ct.disabled = true; ct.textContent = t("exCertWorking");
    try { await makeCertificate(pr); again(); } catch (x) { toast(friendlyError(x, t), "bad"); ct.disabled = false; ct.textContent = t("exCertMake"); } });
}

/** Makes the PDF on this device, saves it to Drive under the obrero, and links it to the certificate record. */
export async function makeCertificate(pr) {
  const code = pr.certificate_code; if (!code) return;
  const lang = getLang(), when = new Date((pr.certificate && pr.certificate.issued_at) || pr.decided_at || Date.now());
  const dfmt = (d) => d.toLocaleDateString(lang === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric" });
  const order = ["zone_secretario", "zone_encargado", "national"];
  const sigs = [...(pr.signatures || [])].filter((s) => order.includes(s.step)).sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step));
  const blob = await certificatePdf({
    heading: t("certHeading"), title: rankLabel(pr.to_rank).toUpperCase(), lead: t("certLead"), person: pr.person,
    lines: [t("certLine1", { rank: rankLabel(pr.to_rank) }), t("certLine2", { church: pr.church, zone: pr.zone || "" })],
    actaLabel: t("certActa"), acta: pr.acta_number || "", codeLabel: t("certCode"), code, issued: t("certIssued", { d: dfmt(when) }),
    signatures: sigs.map((s) => ({ name: s.name, role: s.role, at: fmtDateTime(s.at), picture: s.picture })),
    verifyUrl: verifyUrl(code), verifyText: t("certVerify"), emblem: await emblemJpeg(), footer: t("certFooter", { url: verifyUrl(code) }),
  });
  const safe = pr.person.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-");
  const fileId = await api.fileUpload("certificate", { person: pr.person_id }, new File([blob], `Exaltacion-${safe}-${code}.pdf`, { type: "application/pdf" }));
  await api.certificateAttach(code, fileId);
  toast(t("exCertMade"));
  return fileId;
}
