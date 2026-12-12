// Shared pieces for Correspondencia: who may publish, asking for a reason, opening an attachment.
import { t } from "../i18n.js";
import { html, $, friendlyError } from "../util.js";
import { field, modal, toast } from "../ui.js";
import * as api from "../api.js";

const RANK = { international: 0, national: 1, zone: 2 };
/** Zones, countries and the international office this person publishes for (highest first). */
export const publishOrgs = (app) => app.orgs.filter((o) => o.managed && o.kind in RANK).sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.name.localeCompare(b.name));
/** Churches under an organization, for choosing who receives a circular. */
export const churchesUnder = (app, id) => { const out = []; const walk = (pid) => app.orgs.filter((o) => o.parent_id === pid).forEach((o) => { if (o.kind === "church") out.push(o); else walk(o.id); }); walk(id); return out.sort((a, b) => a.name.localeCompare(b.name)); };

/** Asks for a reason, then runs action(reason). */
export function askReason(title, button, action, onDone) {
  const d = modal(title, html`<form id="rf" class="stack" novalidate>${field(t("hReason") + " *", html`<input name="reason" required minlength="3" maxlength="300">`)}
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="danger">${button}</button></div></form>`);
  $("#rf", d.el).addEventListener("submit", async (e) => { e.preventDefault(); if (!e.target.reportValidity()) return;
    try { await action(e.target.reason.value.trim()); d.close(); toast(t("saved")); onDone(); } catch (x) { toast(friendlyError(x, t), "error"); } });
}

/** Opens a Drive attachment in a new tab. */
export async function openFile(id) {
  const w = window.open("", "_blank", "noopener");
  try { const url = await api.fileUrl(id); if (w) w.location.href = url; else window.open(url, "_blank", "noopener"); }
  catch (x) { if (w) w.close(); toast(friendlyError(x, t), "error"); }
}

/** Upload limit shared with the Drive function. */
export const MAX_FILE = 25 * 1024 * 1024;
