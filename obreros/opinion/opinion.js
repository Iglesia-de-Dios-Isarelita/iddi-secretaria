// Public page reached by the QR code the zone shows on the day of a promotion visit. Church members answer the
// questions anonymously: no sign-in, no name. The form only opens on the visit day; the obrero never sees the answers.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "../../js/config.js";
import { html, setHTML, $, $$ } from "../../js/util.js";
import "../../js/skin.js";

const qs = new URLSearchParams(location.search);
const code = (qs.get("c") || "").trim();
const es = qs.get("lang") !== "en";   // Spanish first; ?lang=en for English
const T = es ? {
  title: "Opinión de la iglesia", sub: "Promoción de {name} a {rank}", help: "Sus respuestas son anónimas: no se guarda su nombre. Solo las lee la zona; el hermano no las ve.",
  answer: "Su respuesta", send: "Enviar", thanks: "¡Gracias! Su opinión fue enviada.", closed: "Este formulario está cerrado. Solo se abre el día de la visita de la zona.",
  missing: "El código no es válido. Escanee otra vez el código de la zona.", fill: "Conteste al menos una pregunta.", error: "No se pudo enviar. Intente de nuevo.", church: "Iglesia de Dios (Israelita)",
} : {
  title: "Church feedback", sub: "Promotion of {name} to {rank}", help: "Your answers are anonymous: your name isn't saved. Only the zone reads them; the brother doesn't see them.",
  answer: "Your answer", send: "Send", thanks: "Thank you! Your feedback was sent.", closed: "This form is closed. It only opens on the day of the zone's visit.",
  missing: "This code isn't valid. Scan the zone's code again.", fill: "Answer at least one question.", error: "Couldn't send. Try again.", church: "Iglesia de Dios (Israelita)",
};
document.documentElement.lang = es ? "es" : "en";
const practice = qs.has("practica");
const { createClient } = await import(practice ? "../js/practice-db.js" : SUPABASE_JS);
const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const root = $("#app");
const other = new URLSearchParams(qs); other.set("lang", es ? "en" : "es");
const page = (inner) => setHTML(root, html`<main class="fb-page"><header><img src="/assets/emblem-navy.png" alt="" width="40" height="42"><div><strong>${T.church}</strong><small>${T.title}</small></div><a class="btn soft" style="margin-left:auto" href="?${other.toString()}" lang="${es ? "en" : "es"}">${es ? "English" : "Español"}</a></header>${inner}</main>`);
const box = (text, cls = "note") => page(html`<section class="card glass"><p class="${cls}">${text}</p></section>`);

const { data: form, error } = code ? await sb.rpc("feedback_form", { p_code: code }) : { data: { missing: true } };
if (error || !form || form.missing) box(T.missing, "error-box");
else if (!form.open) box(T.closed);
else {
  const qsList = Array.isArray(form.questions) ? form.questions : [];
  page(html`<section class="card glass"><h1>${T.title}</h1><p class="muted">${T.sub.replace("{name}", form.obrero).replace("{rank}", form.to_rank)} · ${form.church}</p><p class="note">${T.help}</p></section>
    <form class="card glass stack" id="fb">${qsList.map((q, i) => html`<label class="field fb-q"><span class="field-label">${i + 1}. ${q}</span><textarea name="a${i}" maxlength="1000" placeholder="${T.answer}"></textarea></label>`)}
      <p class="error-box" id="err" role="alert" hidden></p>
      <button type="submit" class="primary big">${T.send}</button></form>`);
  $("#fb").addEventListener("submit", async (e) => {
    e.preventDefault();
    const answers = qsList.map((q, i) => ({ q, a: e.target["a" + i].value.trim() }));
    const err = $("#err");
    if (!answers.some((x) => x.a)) { err.textContent = T.fill; err.hidden = false; return; }
    e.submitter.disabled = true;
    const r = await sb.rpc("feedback_submit", { p_code: code, p_answers: answers, p_name: null });
    if (r.error) { e.submitter.disabled = false; err.textContent = /closed/i.test(r.error.message) ? T.closed : T.error; err.hidden = false; return; }
    box(T.thanks);
  });
}
window.__appReady = true;
