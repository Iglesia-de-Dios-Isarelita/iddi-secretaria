import { html, raw, setHTML, $, esc } from "./util.js";
import { t } from "./i18n.js";

/** A short message at the bottom of the screen, read out by screen readers. */
export function toast(message, kind = "ok") {
  let host = $("#toasts");
  if (!host) { host = document.createElement("div"); host.id = "toasts"; host.setAttribute("aria-live", "polite"); document.body.append(host); }
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = message;
  host.append(el);
  setTimeout(() => el.remove(), 4000);
}

let dlgSeq = 0;
/**
 * Opens a native modal <dialog> (focus, Esc and focus return are handled by the browser).
 * Click outside closes it (closedby="any", with a fallback where unsupported). Returns {el, close}.
 */
export function modal(title, body, { wide = false, keep = false } = {}) {
  const id = "dlg-title-" + ++dlgSeq;
  const dlg = document.createElement("dialog");
  dlg.className = "dlg" + (wide ? " wide" : "");
  dlg.setAttribute("closedby", keep ? "closerequest" : "any");   // keep: a long form is not lost by touching outside
  dlg.setAttribute("aria-labelledby", id);
  dlg.innerHTML = `<div class="dlg-head"><h1 id="${id}">${esc(title)}</h1><button type="button" class="icon-btn" data-close aria-label="${esc(t("close"))}">×</button></div><div class="dlg-body"></div>`;
  document.body.append(dlg);
  setHTML($(".dlg-body", dlg), body);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) dlg.close(); });
  if (!keep && !("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    let pressedOutside = false;
    dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
    dlg.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) dlg.close(); });
  }
  dlg.showModal();
  const first = dlg.querySelector(".dlg-body [autofocus], .dlg-body input:not([type=hidden]), .dlg-body select, .dlg-body textarea");
  if (first) first.focus();
  return { el: dlg, close: () => dlg.close() };
}

/** A labelled form field. `control` is html`` markup. */
export function field(label, control, hint) {
  return html`<label class="field"><span class="field-label">${label}</span>${control}${hint ? html`<span class="field-hint">${hint}</span>` : ""}</label>`;
}

/** <option> list from [value, label] pairs. */
export function options(items, selected, placeholder) {
  const ph = placeholder ? `<option value="">${esc(placeholder)}</option>` : "";
  return raw(ph + items.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(selected ?? "") ? " selected" : ""}>${esc(l)}</option>`).join(""));
}

/** Sub-menu pills shown at the top of a section. */
export function pills(items, current, attr = "sub") {
  return html`<nav class="pills" aria-label="${t("subMenu")}">${items.map(([id, label]) =>
    html`<a class="pill" href="${id.startsWith("#") ? id : "#"}" data-${raw(attr)}="${id}" aria-current="${id === current ? "page" : "false"}">${label}</a>`)}</nav>`;
}

export const empty = (text) => html`<p class="empty">${text}</p>`;
export const soon = (release) => html`<section class="card glass soon"><p>${t("soonText", { n: release })}</p></section>`;
