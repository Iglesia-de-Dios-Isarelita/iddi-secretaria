// "Enviar comentario": report a problem, suggest an idea or ask a question. It goes to the international inbox.
import { t } from "./i18n.js";
import { html, $, friendlyError } from "./util.js";
import { modal, toast } from "./ui.js";
import * as api from "./api.js";

const KINDS = [["issue", "fbIssue", "⚠️"], ["idea", "fbIdea", "💡"], ["question", "fbQuestion", "❓"], ["other", "fbOther", "💬"]];
export function openFeedback({ kind = "issue", subject = "", org = null } = {}) {
  const m = modal(t("fbTitle"), html`<form id="fb" novalidate class="stack">
    <p class="muted">${t("fbIntro")}</p>
    <div class="fb-kinds" role="radiogroup" aria-label="${t("fbKind")}">${KINDS.map(([k, key, ico]) => html`<label class="fb-kind"><input type="radio" name="kind" value="${k}" ${k === kind ? "checked" : ""}><span aria-hidden="true">${ico}</span><b>${t(key)}</b></label>`)}</div>
    <label class="field"><span class="field-label">${t("fbSubject")}</span><input name="subject" maxlength="120" required value="${subject}" placeholder="${t("fbSubjectPh")}"></label>
    <label class="field"><span class="field-label">${t("fbMessage")}</span><textarea name="message" rows="5" maxlength="4000" required placeholder="${t("fbMessagePh")}"></textarea></label>
    <label class="check"><input type="checkbox" name="tech" checked><span>${t("fbTech")}</span></label>
    <p class="error-box" id="fb-err" role="alert" hidden></p>
    <div class="row end"><button type="button" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("fbSend")}</button></div></form>`);
  const f = $("#fb", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); const err = $("#fb-err", m.el), btn = $("[type=submit]", f);
    const v = { kind: f.kind.value, subject: f.subject.value.trim(), message: f.message.value.trim(), org };
    if (v.subject.length < 3) { err.textContent = t("fbNeedSubject"); err.hidden = false; f.subject.focus(); return; }
    if (v.message.length < 5) { err.textContent = t("fbNeedMessage"); err.hidden = false; f.message.focus(); return; }
    if (f.tech.checked) { v.page = (location.hash || "#/").slice(0, 200); v.device = `${navigator.userAgent.slice(0, 220)} · ${innerWidth}×${innerHeight}`; }
    btn.disabled = true; err.hidden = true;
    try { await api.submitFeedback(v); m.close(); toast(t("fbThanks")); }
    catch (x) { err.textContent = friendlyError(x, t); err.hidden = false; btn.disabled = false; }
  });
  setTimeout(() => (subject ? f.message : f.subject).focus(), 50);
  return m;
}
