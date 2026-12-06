// Comentarios: messages sent from "Enviar comentario", for the Master Administrator and international leaders.
import { t } from "../i18n.js";
import { html, setHTML, $$, friendlyError } from "../util.js";
import { toast, empty } from "../ui.js";
import * as api from "../api.js";

const ICON = { issue: "⚠️", idea: "💡", question: "❓", other: "💬" };
export async function render(view) {
  let rows;
  try { rows = await api.feedbackInbox(); } catch (e) { return setHTML(view, html`<p class="error-box">${friendlyError(e, t)}</p>`); }
  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  setHTML(view, html`<section class="card glass stack">
    <p class="muted">${t("fbInboxIntro")}</p>
    ${rows.length ? html`<ul class="list fb-list">${rows.map((r) => html`<li class="fb-item" data-status="${r.status}">
      <div class="grow"><strong><span aria-hidden="true">${ICON[r.kind] || "💬"}</span> ${r.subject}</strong>
        <p class="pre">${r.message}</p>
        <small class="muted">${r.person_name || r.email} · ${r.org_name || ""} · ${fmt.format(new Date(r.created_at))}${r.page ? " · " + r.page : ""}</small></div>
      <div class="row"><span class="badge ${r.status === "new" ? "warn" : r.status === "done" ? "ok" : "muted"}">${t("fb_" + r.status)}</span>
        ${r.status !== "seen" ? html`<button type="button" class="soft" data-set="${r.id}|seen">${t("fbMarkSeen")}</button>` : ""}
        ${r.status !== "done" ? html`<button type="button" class="soft" data-set="${r.id}|done">${t("fbMarkDone")}</button>` : ""}</div></li>`)}</ul>`
      : empty(t("fbInboxEmpty"))}</section>`);
  $$("[data-set]", view).forEach((b) => b.addEventListener("click", async () => {
    const [id, s] = b.dataset.set.split("|"); b.disabled = true;
    try { await api.setFeedbackStatus(id, s); toast(t("saved")); render(view); } catch (e) { toast(friendlyError(e, t)); b.disabled = false; }
  }));
}
