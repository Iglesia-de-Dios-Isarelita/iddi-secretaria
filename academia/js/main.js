// Academia IDDI: enrollment step by step for students, and the people who authorize, review and confirm it.
import { getLang, setLang } from "../../js/i18n.js";
import { html, raw, setHTML, $, $$ } from "../../js/util.js";
import { setTheme, isDark } from "../../js/skin.js";
import { L, ROLE, friendly } from "./text.js";
import * as api from "./api.js";

const root = document.getElementById("app");
setLang(getLang()); document.documentElement.lang = getLang();
export const app = { ctx: null, has: (...r) => app.ctx.jobs.some((j) => r.includes(j.role)), counts: {}, go: (h) => { if (location.hash === h) route(); else location.hash = h; }, reload: () => boot(true) };
const I = { proceso: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11", avisos: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0", resumen: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z", firmar: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z", estudiantes: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87", documentos: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15l2 2 4-4", correos: "M4 4h16v16H4zM22 6l-10 7L2 6", ajustes: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" };
export const svg = (d, s = 22) => raw(`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`);
const VIEWS = { proceso: "student", avisos: "student", resumen: "admin", firmar: "admin", estudiantes: "admin", documentos: "admin", correos: "settings", ajustes: "settings" };
const TOP = ["encargado_nacional", "encargado", "coordinador"];
function items() {
  const c = app.ctx, out = [];
  if (app.has(...TOP, "zona", "local")) out.push(["resumen", L("Resumen", "Overview")]);
  if (app.has("local", "zona", ...TOP)) out.push(["firmar", L("Por firmar", "To sign")]);
  if (app.has(...TOP, "zona", "local")) out.push(["estudiantes", L("Estudiantes", "Students")]);
  if (app.has(...TOP)) out.push(["documentos", L("Documentos", "Documents")]);
  if (app.has("it", ...TOP)) out.push(["correos", L("Correos", "Emails")]);
  if (app.has(...TOP)) out.push(["ajustes", L("Ajustes", "Settings")]);
  if (c.student || !out.length) out.push(["proceso", L("Mi inscripción", "My enrollment")], ["avisos", L("Avisos", "Notices")]);
  return out;
}
const PR = [["nuevo", "Hermano nuevo"], ["ayuda", "Obrero Ayuda"], ["encargado", "Encargado local"], ["secretario", "Secretario local"], ["zona", "Admin de zona"], ["coordinador", "Coordinador nacional"], ["nacional", "Encargado Nacional"], ["it", "IT Nacional"]];

function login(err) {
  setHTML(root, html`<div class="login-ac"><main><img src="/assets/logo-${isDark() ? "white" : "navy"}.png" alt="Iglesia de Dios (Israelita)" width="220"><h1>Academia IDDI</h1>
    <p class="muted">${L("Entre con su cuenta de Google. Puede ser su correo personal: todavía no necesita el correo de la iglesia.", "Sign in with your Google account. Your personal email is fine: you do not need a church email yet.")}</p>
    ${err ? html`<p class="error-box" role="alert">${err}</p>` : ""}
    <button type="button" class="primary big" id="g">${L("Entrar con Google", "Sign in with Google")}</button>
    <button type="button" class="soft big" id="p">${L("Ver la práctica (datos de ejemplo)", "Try practice mode (sample data)")}</button>
    <button type="button" class="link-btn" data-lang>${getLang() === "es" ? "English" : "Español"}</button></main></div>`);
  $("#g").onclick = async (e) => { e.currentTarget.disabled = true; const { error } = await api.auth.google(); if (error) login(friendly(error)); };
  $("#p").onclick = () => api.startPractice(); langBtn();
}
const langBtn = () => $$("[data-lang]").forEach((b) => (b.onclick = () => { setLang(getLang() === "es" ? "en" : "es"); document.documentElement.lang = getLang(); boot(); }));

let uid, busy = false;
async function boot(quiet) {
  if (busy) return; busy = true;
  try {
    if (!quiet) setHTML(root, html`<div class="center-screen"><div class="spinner"></div></div>`);
    const q = new URLSearchParams(location.search + "&" + (location.hash.includes("error") ? location.hash.slice(1) : "")), er = q.get("error_description");
    const s = await api.auth.session(); uid = s ? s.user.id : null;
    if (!s) return login(er ? friendly({ message: er }) : "");
    app.ctx = await api.rpc("context"); shell(); await route();
  } catch (e) { console.error(e); setHTML(root, html`<div class="login-ac"><main><h1>Academia IDDI</h1><p class="error-box">${friendly(e)}</p><button class="primary" id="out">${L("Salir", "Sign out")}</button></main></div>`); $("#out").onclick = () => api.auth.signOut(); } finally { busy = false; }
}
function shell() {
  const c = app.ctx, name = c.student ? c.student.name : c.name, job = c.jobs[0];
  setHTML(root, html`${api.PRACTICE ? html`<div class="practice" role="status"><strong>${L("Modo práctica", "Practice mode")}</strong><label>${L("Ver como", "View as")} <select id="pr">${raw(PR.map(([v, l]) => `<option value="${v}"${v === api.practiceRole() ? " selected" : ""}>${l}</option>`).join(""))}</select></label><button type="button" class="soft" id="lp">${L("Salir de práctica", "Leave practice")}</button></div>` : ""}
    <header class="ac-top"><a class="t" href="#/"><img src="/assets/emblem-${isDark() ? "white" : "navy"}.png" alt="" width="32" height="34">Academia IDDI</a><span class="grow"></span>
      <span class="who small"><strong>${name}</strong><br><span class="muted">${job ? ROLE(job.role) + " · " + job.name : c.email}</span></span><span class="av" aria-hidden="true">${(name || "?")[0].toUpperCase()}</span>
      <button type="button" class="icon-btn" id="th" aria-label="${L("Día o noche", "Day or night")}">${svg("M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z", 20)}</button><button type="button" class="ghost" data-lang>${getLang() === "es" ? "EN" : "ES"}</button><button type="button" class="ghost" id="out">${L("Salir", "Sign out")}</button></header>
    <div class="ac-shell"><nav class="ac-nav" aria-label="${L("Menú", "Menu")}">${items().map(([id, l]) => html`<a href="#/${id}" data-n="${id}">${svg(I[id])}<span>${l}</span><span class="badge n" data-c="${id}" hidden></span></a>`)}</nav><main class="ac-main" id="view" tabindex="-1"></main></div>`);
  $("#out").onclick = () => api.auth.signOut(); $("#th").onclick = () => { setTheme(isDark() ? "light" : "dark"); shell(); route(); }; langBtn();
  if (api.PRACTICE) { $("#pr").onchange = (e) => api.startPractice(e.target.value); $("#lp").onclick = api.leavePractice; }
}
export function count(id, n) { const b = $(`[data-c="${id}"]`); if (b) { b.hidden = !n; b.textContent = n; } }
let tk = 0;
async function route() {
  const v = $("#view"); if (!v) return; const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean), its = items(), id = its.some(([x]) => x === p[0]) ? p[0] : its[0][0], me = ++tk;
  $$("[data-n]").forEach((a) => (a.dataset.n === id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  document.title = its.find(([x]) => x === id)[1] + " · Academia IDDI";
  try { const m = await import(`./views/${VIEWS[id]}.js`); const box = document.createElement("div"); box.style.display = "contents"; await m[id](box, app, p.slice(1)); if (me === tk) v.replaceChildren(box); }
  catch (e) { console.error(e); if (me === tk) setHTML(v, html`<p class="error-box">${friendly(e)}</p>`); }
}
app.route = route;
addEventListener("hashchange", () => { if (app.ctx) { route(); scrollTo(0, 0); } });
api.auth.onChange((ev, s) => { const n = s ? s.user.id : null; if (ev === "SIGNED_OUT" || (ev === "SIGNED_IN" && n !== uid)) { app.ctx = null; setTimeout(boot, 0); } });
boot();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/academia/sw.js", { scope: "/academia/" }).catch(() => {});
