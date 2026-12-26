import { html, raw, setHTML, $, fmtDate, fmtDateTime } from "../../../js/util.js";
import { modal, toast } from "../../../js/ui.js";
import { L, STEPS, JER, friendly } from "../text.js";
import * as api from "../api.js";
export const badge = ([l, c]) => html`<span class="badge ${c}">${l}</span>`;
export const mini = (s) => html`<span class="mini-steps" role="img" aria-label="${s.done} / 7">${STEPS().map(([k]) => html`<i class="${s[k]}"></i>`)}</span>`;
/** Runs an action from a button: no double taps, and a clear message if it fails. */
export async function act(btn, fn, ok) { if (btn) btn.disabled = true; try { const r = await fn(); if (ok) toast(ok); return r == null ? true : r; } catch (e) { toast(friendly(e), "error"); return false; } finally { if (btn) btn.disabled = false; } }
export const askText = (title, label, go) => new Promise((ok) => { const m = modal(title, html`<form class="stack"><label class="field"><span class="field-label">${label}</span><textarea name="x" required maxlength="1000"></textarea></label><div class="row end"><button type="button" class="ghost" data-close>${L("Cancelar", "Cancel")}</button><button class="primary">${go}</button></div></form>`); let v = null; $("form", m.el).onsubmit = (e) => { e.preventDefault(); v = e.target.x.value.trim(); if (v) m.close(); }; m.el.addEventListener("close", () => ok(v)); });
/** The signed document, as it was that day; it can be printed or saved as PDF. */
export async function showRecord(id) {
  const r = await act(null, () => api.rpc("record", { p_id: id })); if (!r) return; const s = r.student;
  const m = modal(r.title, html`<div class="paper"><div class="hd"><img src="/assets/logo-navy.png" alt="Iglesia de Dios (Israelita)" height="46"><br>DEPARTAMENTO EDUCATIVO NACIONAL<br>${(s.country || "").toUpperCase()}</div><h2>${r.title}</h2>
    <table><thead><tr><th>Nombre y apellido</th><th>Jerarquía</th><th>Localidad</th><th>País de origen</th></tr></thead><tbody><tr><td>${s.name}</td><td>${JER(s.jerarquia)}</td><td>${s.church}${s.state ? ", " + s.state : ""}</td><td>${s.country_origin}</td></tr></tbody></table>
    <div class="tx">${r.body}</div><div class="sg"><div><b>${r.signer_name}</b><span>${r.signer_role}</span></div><div><b><img src="${r.picture}" alt="Firma de ${r.signer_name}"></b><span>Firma</span></div></div>
    <p style="font-size:12px;margin-top:18px">Folio <strong>${r.folio}</strong> · Firmado el ${fmtDateTime(r.signed_at)} por ${r.signer_name} (${r.signer_email}) en Academia IDDI.</p></div>
    <div class="row end noprint"><button type="button" class="ghost" data-close>${L("Cerrar", "Close")}</button><button type="button" class="primary" id="pr-doc">${L("Imprimir o guardar PDF", "Print or save PDF")}</button></div>`, { wide: true });
  $("#pr-doc", m.el).onclick = () => { document.body.classList.add("printing"); print(); document.body.classList.remove("printing"); };
}
export async function showDoc(d, title) {
  const blob = await act(null, () => api.openDoc(d.id)); if (!blob) return; const url = URL.createObjectURL(blob), img = /^image\//.test(blob.type);
  const m = modal(title, html`${img ? html`<img src="${url}" alt="${title}" style="max-width:100%;border-radius:12px">` : html`<p>${d.name}</p><a class="btn primary" href="${url}" target="_blank" rel="noopener">${L("Abrir el documento", "Open the document")}</a>`}`, { wide: true });
  m.el.addEventListener("close", () => setTimeout(() => URL.revokeObjectURL(url), 60000));
}
export { html, raw, setHTML, $, fmtDate, fmtDateTime, modal, toast };
export { $$ } from "../../../js/util.js"; export { field, options, empty } from "../../../js/ui.js";
