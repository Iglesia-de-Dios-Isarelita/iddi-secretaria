// "Avisos en el teléfono": notices that pop up on the phone or computer even with the app closed (Web Push, free).
// Shared by Secretaría, Obreros and Congregación; Finanzas keeps a copy of this same file.
// The person turns them on; each device is separate. iPhone and iPad allow them only when the app is on the home screen.
import { html, raw, $, $$ } from "./util.js";
import { modal, toast } from "./ui.js";

const TXT = {
  es: { label: "Avisos en el teléfono", on: "Activados en este aparato", off: "Desactivados · toque para activar", turnedOn: "Listo: los avisos llegarán a este aparato", turnedOff: "Avisos desactivados en este aparato",
    ask: "¿Quiere recibir avisos en este aparato?", askWhy: "Le avisamos cuando algo le espera, aunque la app esté cerrada. En la pantalla solo se ve el título, sin detalles.", yes: "Activar avisos", no: "Ahora no", ok: "Entendido",
    iosTitle: "Primero instale la app", ios: "En iPhone y iPad los avisos solo llegan con la app en la pantalla de inicio: en Safari toque Compartir, luego «Agregar a inicio». Ábrala desde ese icono y active los avisos aquí.",
    noTitle: "Los avisos están bloqueados", no2: "Este aparato tiene bloqueados los avisos de la app. Abra los ajustes del teléfono o del navegador, busque esta app en Notificaciones, permítalas y vuelva aquí.",
    never: "Este navegador no puede recibir avisos. Pruebe con Chrome, Edge o Safari al día.", fail: "No se pudieron activar los avisos. Revise su internet e intente otra vez." },
  en: { label: "Phone notices", on: "On for this device", off: "Off · tap to turn on", turnedOn: "Done: notices will reach this device", turnedOff: "Notices are off on this device",
    ask: "Do you want notices on this device?", askWhy: "We tell you when something is waiting for you, even with the app closed. The screen shows only the title, no details.", yes: "Turn on notices", no: "Not now", ok: "Got it",
    iosTitle: "Install the app first", ios: "On iPhone and iPad, notices only arrive when the app is on the home screen: in Safari tap Share, then “Add to Home Screen”. Open it from that icon and turn notices on here.",
    noTitle: "Notices are blocked", no2: "This device is blocking the app's notices. Open the phone's or browser's settings, find this app under Notifications, allow them and come back here.",
    never: "This browser cannot receive notices. Try an up-to-date Chrome, Edge or Safari.", fail: "Notices could not be turned on. Check your internet and try again." },
};
const tx = (k) => (TXT[cfg.lang()] || TXT.es)[k];
const BELL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const able = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let cfg = null, practiceOn = false;   // { sb, app, url, lang, practice }
const prefKey = () => "iddi.push." + cfg.app;
export const isOn = () => !!cfg && (cfg.practice ? practiceOn : able() && Notification.permission === "granted" && store.get(prefKey()) === "1");

const registration = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("no service worker")), 10000))]);
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function register() {
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const r = await fetch(cfg.url + "/functions/v1/push"); if (!r.ok) throw new Error("no key");
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes((await r.json()).key) });
  }
  const j = sub.toJSON();
  const { error } = await cfg.sb.rpc("push_subscribe", { p: { app: cfg.app, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, language: cfg.lang() } });
  if (error) throw error;
}
async function forget(drop) {
  if (cfg.practice || !able()) return;
  const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
  if (!sub) return;
  await cfg.sb.rpc("push_unsubscribe", { p_endpoint: sub.endpoint });
  if (drop) await sub.unsubscribe();
}
const say = (title, text) => { const m = modal(title, html`<p>${text}</p><div class="row end"><button type="button" class="primary" data-ok>${tx("ok")}</button></div>`); $("[data-ok]", m.el).addEventListener("click", () => m.close()); };

export async function turnOn() {
  if (cfg.practice) { practiceOn = true; paint(); return toast(tx("turnedOn")); }
  if (iOS() && !standalone()) return say(tx("iosTitle"), tx("ios"));
  if (!able()) return say(tx("label"), tx("never"));
  if (await Notification.requestPermission() !== "granted") return say(tx("noTitle"), tx("no2"));
  try { await register(); store.set(prefKey(), "1"); paint(); toast(tx("turnedOn")); }
  catch (e) { console.error(e); toast(tx("fail"), "error"); }
}
export async function turnOff() {
  if (cfg.practice) practiceOn = false;
  else { store.set(prefKey(), "0"); try { await forget(true); } catch (e) { console.error(e); } }
  paint(); toast(tx("turnedOff"));
}
const paint = () => $$("[data-push]").forEach((b) => { b.setAttribute("aria-pressed", String(isOn())); $(".pp-sum", b).textContent = tx(isOn() ? "on" : "off"); });

/** The row in the account menu. */
export const pushButton = () => html`<button type="button" class="pp-push" data-push aria-pressed="${isOn()}">${raw(BELL)}<span class="grow">${tx("label")}<small class="pp-sum">${tx(isOn() ? "on" : "off")}</small></span></button>`;

/** Once, in the installed app: offer to turn them on (the browser's own question comes only after "Activar"). */
function offer() {
  if (cfg.practice || !able() || !standalone() || Notification.permission !== "default" || store.get(prefKey() + ".asked") || $(".push-offer")) return;
  const box = document.createElement("section");
  box.className = "push-offer"; box.setAttribute("aria-label", tx("label"));
  box.innerHTML = html`<strong>${tx("ask")}</strong><p>${tx("askWhy")}</p><div class="row end"><button type="button" class="ghost" data-no>${tx("no")}</button><button type="button" class="primary" data-yes>${tx("yes")}</button></div>`.s;
  const done = () => { store.set(prefKey() + ".asked", "1"); box.remove(); };
  $("[data-no]", box).addEventListener("click", done);
  $("[data-yes]", box).addEventListener("click", () => { done(); turnOn(); });
  document.body.appendChild(box);
}

/** Call once per page load, before the menu is drawn. Signing out stops this person's notices on this device. */
export function setupPush(c) {
  cfg = c;
  if (cfg.practice) return;
  const out = cfg.sb.auth.signOut.bind(cfg.sb.auth);
  cfg.sb.auth.signOut = async (...a) => {
    try { await Promise.race([forget(false), new Promise((ok) => setTimeout(ok, 2500))]); } catch (e) { /* sign out anyway */ }
    return out(...a);
  };
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data && e.data.type === "iddi-open" && /^#\//.test(e.data.link)) location.hash = e.data.link;
  });
}
/** After the menu is drawn, with the person signed in. */
export function wirePush(root = document) {
  $$("[data-push]", root).forEach((b) => b.addEventListener("click", () => (isOn() ? turnOff() : turnOn())));
  if (isOn() && !cfg.practice && !cfg.synced) { cfg.synced = true; register().catch((e) => console.warn("notices", e)); }
  setTimeout(offer, 6000);
}
