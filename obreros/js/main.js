// Obreros IDDI — the app for the church's obreros (only obreros). Same look as Secretaría and Congregación:
// side menu on a computer, bottom bar with the round Inicio button on a phone. Reads the same database.
import { t, getLang, setLang, languages, friendly } from "./i18n.js";
import { html, raw, setHTML, $, $$, esc } from "../../js/util.js";
import { THEMES, themePref, setTheme, adopt, isDark } from "../../js/skin.js";
import { modal } from "../../js/ui.js";
import * as api from "./api.js";
import { SUPABASE_URL } from "../../js/config.js";
import { setupPush, wirePush, pushButton } from "../../js/push.js";
import { renderLogin, renderMessage } from "./views/login.js";

const root = document.getElementById("app");
setupPush({ sb: api.sb, app: "obreros", url: SUPABASE_URL, lang: getLang, practice: api.PRACTICE });
setLang(getLang());

export const app = {
  me: null,
  fullName: () => (app.me && app.me.person ? `${app.me.person.first_name} ${app.me.person.last_name}` : ""),
  reload: async () => { app.me = await api.home(); paintBadges(); },
  rerender: () => route(),
};

export const svg = (d, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICON = {
  inicio: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M10 21v-6h4v6",
  agenda: "M3 6h18v15H3zM16 3v6M8 3v6M3 11h18",
  solicitudes: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9",
  expediente: "M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6",
  mas: "M5 12h.01M12 12h.01M19 12h.01",
  out: "M9 21H5V3h4M16 17l5-5-5-5M21 12H9", move: "M4 12h13M13 7l5 5-5 5M4 5v14",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15A2.5 2.5 0 0 0 6.5 22H20v-5",
  check: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10M9 12l2 2 4-4",
  menu: "M3 6h18M3 12h18M3 18h18", pin: "M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8", bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  plus: "M12 5v14M5 12h14",
};
const ITEMS = [["inicio", "nHome"], ["agenda", "nAgenda"], ["solicitudes", "nRequests"], ["expediente", "nFile"], ["mas", "nMore"]];
const VIEWS = {
  inicio: () => import("./views/home.js"), agenda: () => import("./views/agenda.js"), solicitudes: () => import("./views/requests.js"),
  expediente: () => import("./views/file.js"), mas: () => import("./views/more.js"),
};

// ---------- boot ----------
let booting = false, lastUser;
async function boot() {
  if (booting) return;
  booting = true;
  try {
    setHTML(root, html`<div class="center-screen"><div class="spinner" aria-hidden="true"></div><p>${t("loading")}</p></div>`);
    const session = await api.auth.session();
    lastUser = session ? session.user.id : null;
    if (!session) return renderLogin(root, { onLang: boot });
    const me = await api.home();
    app.me = me;
    if (me && me.prefs) adopt(me.prefs);
    if (!me || !me.obrero) return renderMessage(root, { title: t("notObreroTitle"), text: t("notObreroText"), onLang: boot, signOut: true, practice: true });
    if (me.status === "suspended") return renderMessage(root, { title: t("suspendedTitle"), text: t("suspendedText"), onLang: boot, signOut: true, practice: true });
    renderShell();
    await route();
  } catch (err) {
    console.error(err);
    renderMessage(root, { title: t("signInError"), text: friendly(err), onLang: boot, signOut: true });
  } finally { booting = false; window.__appReady = true; }
}

const PRACTICE_ROLES = [["obrero", "prObrero"], ["laico", "prLaico"], ["suspended", "prSuspended"], ["none", "prNone"]];
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };
const countryShort = (c) => (!c ? "" : /Estados Unidos/.test(c) ? (getLang() === "es" ? "EE. UU." : "USA") : /Salvador/.test(c) ? "El Salvador" : c);

export function initials(name) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join(""); }

function renderShell() {
  const name = app.fullName();
  const mini = store.get("iddi.ob.mini", "0") === "1";
  const loc = [countryShort(app.me.country), app.me.zone, app.me.church].filter(Boolean);
  const link = ([id, key]) => html`<a class="nav-item" href="#/${id}" data-nav="${id}">${raw(svg(ICON[id]))}<span class="lab">${t(key)}</span><span class="badge" data-count="${id}" hidden></span></a>`;
  const tabs = [["agenda", "nAgenda"], ["solicitudes", "nRequests"], ["inicio", "nHome"], ["expediente", "nFile"], ["mas", "nMore"]];
  setHTML(root, html`
    <div class="shell${mini ? " mini" : ""}">
      <aside class="side" aria-label="${t("mainMenu")}">
        <button type="button" class="ham" id="ham" aria-label="${t("toggleMenu")}" aria-pressed="${mini}">${raw(svg(ICON.menu, 22))}</button>
        <a class="brand" href="#/inicio"><img data-logo alt="${t("church")}" width="42" height="44"><span class="lab"><strong>${t("church")}</strong><small>${t("appShort")}</small></span></a>
        <nav class="nav">${ITEMS.map(link)}</nav>
      </aside>
      <div class="main">
        <header class="top">
          <a class="top-brand" href="#/inicio"><img data-logo alt="" width="34" height="36"><span><strong>${t("appShort")}</strong><small>${t("church")}</small></span></a>
          ${loc.length ? html`<span class="loc"><span class="loc-pin">${raw(svg(ICON.pin, 18))}</span><span class="loc-text">${raw(loc.map((x, i) => `<span${i === 0 && loc.length > 2 ? ' class="ln"' : ""}>${esc(x)}</span>`).join('<i aria-hidden="true">›</i>'))}</span></span>` : ""}
          <span class="spacer"></span>
          <button type="button" class="icon-round" id="theme-btn" aria-label="${isDark() ? t("toDay") : t("toNight")}" title="${isDark() ? t("toDay") : t("toNight")}">${raw(svg(isDark() ? ICON.sun : ICON.moon, 19))}</button>
          <a class="icon-round" href="#/inicio" id="bell" aria-label="${t("notices")}" title="${t("notices")}">${raw(svg(ICON.bell, 19))}<span class="dot-badge" id="bell-dot" hidden></span></a>
          ${profileMenu(name)}
        </header>
        ${api.PRACTICE ? html`<div class="practice-bar" role="status"><span>${t("practiceBar")}</span>
          <label class="practice-as"><span>${t("practiceAs")}</span><select id="practice-role">${raw(PRACTICE_ROLES.map(([v, k]) => `<option value="${v}"${v === api.practiceRole() ? " selected" : ""}>${esc(t(k))}</option>`).join(""))}</select></label>
          <button type="button" class="soft" id="leave-practice">${t("practiceLeave")}</button></div>` : ""}
        <div class="page">
          <div class="page-head">
            <p class="greet">${t("greeting", { who: t("hermano"), name })}</p>
            <h1 id="page-title"></h1>
          </div>
          <main id="view" tabindex="-1"></main>
        </div>
      </div>
      <nav class="tabbar" aria-label="${t("mainMenu")}">
        ${tabs.map(([id, key]) => id === "inicio"
          ? html`<a class="tab-home" href="#/inicio" data-nav="inicio"><span class="circ">${raw(svg(ICON.inicio, 24))}</span>${t(key)}</a>`
          : html`<a class="tab" href="#/${id}" data-nav="${id}">${raw(svg(ICON[id], 22))}<span>${t(key)}</span></a>`)}
      </nav>
    </div>`);
  applyLogos();
  $("#ham").addEventListener("click", () => { const sh = $(".shell"), on = !sh.classList.contains("mini"); sh.classList.toggle("mini", on); $("#ham").setAttribute("aria-pressed", String(on)); store.set("iddi.ob.mini", on ? "1" : "0"); });
  $("#theme-btn").addEventListener("click", () => {
    setTheme(isDark() ? "light" : "dark"); savePrefs({ appearance: themePref === "dark" ? "dark" : "light" });
    const b = $("#theme-btn"); setHTML(b, raw(svg(isDark() ? ICON.sun : ICON.moon, 19))); b.setAttribute("aria-label", isDark() ? t("toDay") : t("toNight")); applyLogos();
  });
  wireProfile();
  const lp = $("#leave-practice"); if (lp) lp.addEventListener("click", () => api.leavePractice());
  const pr = $("#practice-role"); if (pr) pr.addEventListener("change", () => api.startPractice(pr.value));
  paintBadges();
}
function paintBadges() {
  if (!app.me) return;
  const unread = (app.me.notices || []).filter((n) => !n.read).length;
  const toAnswer = (app.me.preaching || []).filter((a) => a.status === "pendiente").length;
  const n = { inicio: toAnswer, solicitudes: app.me.pending_requests || 0 };
  $$("[data-count]").forEach((b) => { const v = n[b.dataset.count] || 0; b.hidden = !v; b.textContent = v; });
  const dot = $("#bell-dot"); if (dot) dot.hidden = !unread;
}

// ---------- account menu: preferences, install, sign out ----------
const ico = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const themeName = (m) => ({ auto: t("themeAuto"), light: t("themeLight"), dark: t("themeDark") }[m]);
function profileMenu(name) {
  const ini = initials(name);
  return html`<div class="profile-wrap">
    <button type="button" class="profile-btn" id="profile-btn" aria-haspopup="true" aria-expanded="false" aria-controls="profile-pop" title="${t("profileMenu")}">
      <span class="me-av" aria-hidden="true">${ini}</span><span class="pname">${app.me.person.first_name}</span>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="profile-pop glass" id="profile-pop" role="dialog" aria-label="${t("profileMenu")}" hidden>
      <div class="pp-head"><span class="me-av big" aria-hidden="true">${ini}</span><div><strong>${name}</strong><small>${app.me.person.email || ""}</small><small>${t("rank_" + app.me.rank)} · ${app.me.church}</small></div></div>
      <div class="pp-links">
        ${raw(`<a class="nav-item" href="#/expediente" id="pp-me" style="font-weight:500">${ico('<path d="M14 3H6v18h12V7zM14 3v4h4"/>')}<span class="grow">${esc(t("nFile"))}</span></a>`)}
        <div class="pp-prefs" style="margin-top:4px">
          <div class="pp-sec"><span class="pp-label">${t("language")}</span>
            <div class="seg pp-seg" role="group" aria-label="${t("language")}">${raw(languages.map((l) => `<button type="button" data-lang="${l}" aria-pressed="${l === getLang()}">${l === "es" ? "Español" : "English"}</button>`).join(""))}</div></div>
          <div class="pp-sec"><span class="pp-label">${t("appearance")}</span>
            <div class="seg pp-seg" role="group" aria-label="${t("appearance")}">${raw(THEMES.map((m) => `<button type="button" data-theme-set="${m}" aria-pressed="${m === themePref}">${esc(themeName(m))}</button>`).join(""))}</div></div>
        </div>
        ${pushButton()}
        ${raw(`<button type="button" id="pp-install">${ico('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>')}<span class="grow">${esc(t("installApp"))}</span></button>`)}
      </div>
      <button type="button" class="pp-out" data-signout>${t("signOut")}</button>
    </div></div>`;
}
const savePrefs = (p) => api.setMyPreferences(p.language || null, p.appearance || null).catch(() => { /* kept on this device anyway */ });
function wireProfile() {
  const pb = $("#profile-btn"), pop = $("#profile-pop");
  const openPop = (on) => { pop.hidden = !on; pb.setAttribute("aria-expanded", String(on)); if (on) { const f = pop.querySelector("a,button"); if (f) f.focus(); } };
  pb.addEventListener("click", () => openPop(pop.hidden));
  document.addEventListener("pointerdown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !pb.contains(e.target)) openPop(false); });
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); openPop(false); pb.focus(); } });
  $("#pp-me").addEventListener("click", () => openPop(false));
  $$("[data-theme-set]", pop).forEach((b) => b.addEventListener("click", () => {
    setTheme(b.dataset.themeSet); $$("[data-theme-set]", pop).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); applyLogos();
    savePrefs({ appearance: { auto: "automatic", light: "light", dark: "dark" }[themePref] });
  }));
  $$("[data-lang]", pop).forEach((b) => b.addEventListener("click", () => { setLang(b.dataset.lang); savePrefs({ language: b.dataset.lang }); renderShell(); route(); }));
  wirePush(pop);
  $("#pp-install").addEventListener("click", () => { openPop(false); modal(t("installTitle"), html`<p>${t("installHelp")}</p>`); });
  $$("[data-signout]").forEach((b) => b.addEventListener("click", () => api.auth.signOut()));
}

// ---------- routing ----------
let token = 0;
async function route() {
  const view = $("#view");
  if (!view) return;
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [id, key] = ITEMS.find(([x]) => x === parts[0]) || ITEMS[0];
  $$("[data-nav]").forEach((a) => { const on = a.dataset.nav === id; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#page-title").textContent = t(key);
  document.title = t(key) + " · " + t("appShort");
  document.body.dataset.view = id;
  const my = ++token;
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  try {
    const mod = await VIEWS[id]();
    if (my !== token) return;
    await mod.render(view, app, parts.slice(1));
  } catch (err) {
    console.error(err);
    if (my === token) setHTML(view, html`<p class="error-box">${friendly(err)}</p>`);
  }
}
window.addEventListener("hashchange", route);

api.auth.onChange((event, session) => {
  const uid = session ? session.user.id : null;
  if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && uid !== lastUser)) boot();
});

export function applyLogos() {
  const dark = isDark();
  $$("[data-logo]").forEach((img) => { img.src = `/assets/${img.dataset.logo === "full" ? "logo" : "emblem"}-${img.closest(".login-card") || !dark ? "navy" : "white"}.png`; });
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyLogos);

boot();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/obreros/sw.js", { scope: "/obreros/" }).catch(() => {});
