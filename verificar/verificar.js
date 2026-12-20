// Public page opened by the QR code on a signed certificate. It only says whether the certificate is real,
// for whom, what it is and when it was issued: no other personal data. Spanish first; ?lang=en for English.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS } from "../js/config.js";
import { html, setHTML, $ } from "../js/util.js";
import "../js/skin.js";

const qs = new URLSearchParams(location.search);
const code = (qs.get("c") || "").trim();
const es = qs.get("lang") !== "en";
const T = es ? {
  title: "Verificar certificado", church: "Iglesia de Dios (Israelita)", valid: "Certificado válido", invalid: "Este certificado fue anulado.", missing: "No encontramos un certificado con este código.",
  person: "Nombre", what: "Certificado", place: "Lugar", issued: "Emitido", code: "Código", ask: "Escriba el código del certificado", check: "Verificar", error: "No se pudo verificar. Intente de nuevo.",
} : {
  title: "Verify a certificate", church: "Iglesia de Dios (Israelita)", valid: "Valid certificate", invalid: "This certificate was cancelled.", missing: "We couldn't find a certificate with this code.",
  person: "Name", what: "Certificate", place: "Place", issued: "Issued", code: "Code", ask: "Type the certificate code", check: "Verify", error: "Couldn't verify. Try again.",
};
document.documentElement.lang = es ? "es" : "en";
document.title = T.title + " — " + T.church;
const { createClient } = await import(SUPABASE_JS);
const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const root = $("#app");
const other = new URLSearchParams(qs); other.set("lang", es ? "en" : "es");
const page = (inner) => setHTML(root, html`<main class="fb-page"><header><img src="/assets/emblem-navy.png" alt="" width="40" height="42"><div><strong>${T.church}</strong><small>${T.title}</small></div><a class="btn soft" style="margin-left:auto" href="?${other.toString()}" lang="${es ? "en" : "es"}">${es ? "English" : "Español"}</a></header>${inner}</main>`);
const form = html`<form class="card glass stack" method="get"><label class="field"><span class="field-label">${T.ask}</span><input name="c" value="${code}" autocomplete="off" autocapitalize="characters" required></label>${es ? "" : html`<input type="hidden" name="lang" value="en">`}<button class="primary">${T.check}</button></form>`;
const date = (d) => new Date(d).toLocaleDateString(es ? "es" : "en-US", { day: "numeric", month: "long", year: "numeric" });

if (!code) page(form);
else {
  const { data, error } = await sb.rpc("certificate_verify", { p_code: code });
  if (error) page(html`<section class="card glass"><p class="error-box">${T.error}</p></section>${form}`);
  else if (!data || data.missing) page(html`<section class="card glass"><p class="error-box">${T.missing}</p></section>${form}`);
  else page(html`<section class="card glass stack" aria-live="polite">
    <p class="${data.valid ? "note" : "error-box"}" style="font-size:1.1rem"><strong>${data.valid ? "✓ " + T.valid : T.invalid}</strong></p>
    <dl class="kvs"><div class="kv"><dt>${T.person}</dt><dd>${data.person}</dd></div><div class="kv"><dt>${T.what}</dt><dd>${data.title}</dd></div>
      ${data.place ? html`<div class="kv"><dt>${T.place}</dt><dd>${data.place}</dd></div>` : ""}<div class="kv"><dt>${T.issued}</dt><dd>${date(data.issued_at)}</dd></div>
      <div class="kv"><dt>${T.code}</dt><dd>${code.toUpperCase()}</dd></div></dl></section>`);
}
