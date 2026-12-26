// Congregación IDDI — for the members of the church. Same look and layout as Secretaría.
// Two levels: every member (own profile and family, announcements, prayer) and administrators, the people in
// charge by level (directory, member data for their level, announcements to approve, requests to answer).
import { t, getLang, setLang, languages, friendly } from "./i18n.js";
import { html, raw, setHTML, $, $$, esc } from "../../js/util.js";
import { THEMES, themePref, setTheme, adopt, isDark } from "../../js/skin.js";
import { modal } from "../../js/ui.js";
import * as api from "./api.js";
import { SUPABASE_URL } from "../../js/config.js";
import { setupPush, wirePush, pushButton } from "../../js/push.js";
import { renderLogin, renderMessage } from "./views/login.js";

const root = document.getElementById("app");
setupPush({ sb: api.sb, app: "congregacion", url: SUPABASE_URL, lang: getLang, practice: api.PRACTICE });
setLang(getLang());

export const app = {
  ctx: null, counts: {},
  isAdmin: () => !!(app.ctx && app.ctx.is_admin),
  fullName: (p) => [p.first_name, p.last_name].filter(Boolean).join(" "),
  rerender: () => route(),
  refreshCounts: async () => { if (!app.isAdmin()) return; try { app.counts = await api.adminCounts(); } catch (e) { app.counts = {}; } paintBadges(); },
};

const svg = (d, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  inicio: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M10 21v-6h4v6",
  perfil: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  anuncios: "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  oracion: "M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.6 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21",
  directorio: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14M8 7h8M8 11h6",
  miembros: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  publicar: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  peticiones: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  menu: "M3 6h18M3 12h18M3 18h18", pin: "M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8", more: "M5 12h.01M12 12h.01M19 12h.01",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
};
const MEMBER = [["inicio", "nHome"], ["perfil", "nProfile"], ["anuncios", "nNews"], ["oracion", "nPrayer"]];
const ADMIN = [["directorio", "nDirectory"], ["miembros", "nMembers"], ["publicar", "nPublish"], ["peticiones", "nRequests"]];
const VIEWS = {
  inicio: () => import("./views/home.js"), perfil: () => import("./views/profile.js"), anuncios: () => import("./views/news.js"), oracion: () => import("./views/prayer.js"),
  directorio: () => import("./views/directory.js"), miembros: () => import("./views/members.js"), publicar: () => import("./views/publish.js"), peticiones: () => import("./views/requests.js"),
};
const items = () => [...MEMBER, ...(app.isAdmin() ? ADMIN : [])];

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
    const ctx = await api.context();
    app.ctx = ctx;
    if (ctx.prefs) { adopt(ctx.prefs); if (ctx.prefs.language && ctx.prefs.language !== getLang()) setLang(ctx.prefs.language); }
    if (!ctx.person && !ctx.is_master) return renderMessage(root, { title: t("noRecordTitle"), text: t("noRecordText"), onLang: boot, signOut: true });
    renderShell();
    await route();
    app.refreshCounts();
  } catch (err) {
    console.error(err);
    renderMessage(root, { title: t("signInError"), text: friendly(err), onLang: boot, signOut: true });
  } finally { booting = false; window.__appReady = true; }
}

const PRACTICE_ROLES = [["member", "prMember"], ["secretario", "prSecretario"], ["encargado", "prEncargado"], ["society", "prSociety"], ["zone", "prZone"]];
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };

function renderShell() {
  const p = app.ctx.person || { first_name: app.ctx.email, last_name: "" };
  const name = app.fullName(p);
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const mini = store.get("iddi.cg.mini", "0") === "1";
  const loc = [p.country && (/Estados Unidos/.test(p.country) ? (getLang() === "es" ? "Estados Unidos" : "United States") : /Salvador/.test(p.country) ? "El Salvador" : p.country), p.zone, p.church].filter(Boolean);
  const link = ([id, key]) => html`<a class="nav-item" href="#/${id}" data-nav="${id}">${raw(svg(ICON[id]))}<span class="lab">${t(key)}</span><span class="badge" data-count="${id}" hidden></span></a>`;
  const tabs = [["perfil", "nProfile"], ["anuncios", "nNews"], ["inicio", "nHome"], ["oracion", "nPrayer"]];
  setHTML(root, html`
    <div class="shell${mini ? " mini" : ""}">
      <aside class="side" aria-label="${t("mainMenu")}">
        <button type="button" class="ham" id="ham" aria-label="${t("toggleMenu")}" aria-pressed="${mini}">${raw(svg(ICON.menu, 22))}</button>
        <a class="brand" href="#/inicio"><img data-logo alt="${t("church")}" width="42" height="44"><span class="lab"><strong>${t("church")}</strong><small>${t("appShort")}</small></span></a>
        <nav class="nav">${MEMBER.map(link)}${app.isAdmin() ? html`<div class="tag-admin">${t("nAdmin")}</div>${ADMIN.map(link)}` : ""}</nav>
      </aside>
      <div class="main">
        <header class="top">
          <a class="top-brand" href="#/inicio"><img data-logo alt="" width="34" height="36"><span><strong>${t("appShort")}</strong><small>${t("church")}</small></span></a>
          ${loc.length ? html`<span class="loc"><span class="loc-pin">${raw(svg(ICON.pin, 18))}</span><span class="loc-text">${raw(loc.map((x, i) => `<span${i === 0 && loc.length > 2 ? ' class="ln"' : ""}>${esc(x)}</span>`).join('<i aria-hidden="true">›</i>'))}</span></span>` : ""}
          <span class="spacer"></span>
          <button type="button" class="icon-round" id="theme-btn" aria-label="${isDark() ? t("toDay") : t("toNight")}" title="${isDark() ? t("toDay") : t("toNight")}">${raw(svg(isDark() ? ICON.sun : ICON.moon, 19))}</button>
          ${app.isAdmin() ? html`<a class="icon-round" href="#/inicio" aria-label="${t("adminTitle")}" title="${t("adminTitle")}">${raw(svg(ICON.bell, 19))}<span class="dot-badge" id="bell-dot" hidden></span></a>` : ""}
          ${profileMenu(name, initials)}
        </header>
        ${api.PRACTICE ? html`<div class="practice-bar" role="status"><span>${t("practiceBar")}</span>
          <label class="practice-as"><span>${t("practiceAs")}</span><select id="practice-role">${raw(PRACTICE_ROLES.map(([v, k]) => `<option value="${v}"${v === api.practiceRole() ? " selected" : ""}>${esc(t(k))}</option>`).join(""))}</select></label>
          <button type="button" class="soft" id="leave-practice">${t("practiceLeave")}</button></div>` : ""}
        <div class="page">
          <div class="page-head">
            ${app.ctx.person ? html`<p class="greet">${t("greeting", { who: t(p.sex === "F" ? "hermana" : "hermano"), name })}</p>` : ""}
            <h1 id="page-title"></h1>
          </div>
          <main id="view" tabindex="-1"></main>
        </div>
      </div>
      <nav class="tabbar" aria-label="${t("mainMenu")}">
        ${tabs.map(([id, key]) => id === "inicio"
          ? html`<a class="tab-home" href="#/inicio" data-nav="inicio"><span class="circ">${raw(svg(ICON.inicio, 24))}</span>${t(key)}</a>`
          : html`<a class="tab" href="#/${id}" data-nav="${id}">${raw(svg(ICON[id], 22))}<span>${t(key)}</span></a>`)}
        ${app.isAdmin() ? html`<button type="button" class="tab" id="more-btn" aria-haspopup="dialog">${raw(svg(ICON.more, 22))}<span>${t("more")}</span></button>` : ""}
      </nav>
    </div>`);
  applyLogos();
  $("#ham").addEventListener("click", () => { const sh = $(".shell"), on = !sh.classList.contains("mini"); sh.classList.toggle("mini", on); $("#ham").setAttribute("aria-pressed", String(on)); store.set("iddi.cg.mini", on ? "1" : "0"); });
  $("#theme-btn").addEventListener("click", () => {
    setTheme(isDark() ? "light" : "dark"); savePrefs({ appearance: themePref === "dark" ? "dark" : "light" });
    const b = $("#theme-btn"); setHTML(b, raw(svg(isDark() ? ICON.sun : ICON.moon, 19))); b.setAttribute("aria-label", isDark() ? t("toDay") : t("toNight")); applyLogos();
  });
  const mb = $("#more-btn"); if (mb) mb.addEventListener("click", openMore);
  wireProfile();
  const lp = $("#leave-practice"); if (lp) lp.addEventListener("click", () => api.leavePractice());
  const pr = $("#practice-role"); if (pr) pr.addEventListener("change", () => api.startPractice(pr.value));
  paintBadges();
}
function openMore() {
  const m = modal(t("more"), html`<nav class="more-list">${items().map(([id, key]) => html`<a class="more-head" href="#/${id}">${raw(svg(ICON[id]))}${t(key)}</a>`)}</nav>`);
  $$("a", m.el).forEach((a) => a.addEventListener("click", () => m.close()));
}
function paintBadges() {
  const c = app.counts || {};
  const n = { publicar: c.to_approve || 0, peticiones: (c.prayers || 0) + (c.corrections || 0) };
  $$("[data-count]").forEach((b) => { const v = n[b.dataset.count] || 0; b.hidden = !v; b.textContent = v; });
  const dot = $("#bell-dot"); if (dot) dot.hidden = !(n.publicar + n.peticiones);
}

// ---------- account menu: preferences, install, sign out ----------
const ico = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const themeName = (m) => ({ auto: t("themeAuto"), light: t("themeLight"), dark: t("themeDark") }[m]);
function profileMenu(name, initials) {
  const first = app.ctx.person ? app.ctx.person.first_name : name;
  const pos = (app.ctx.positions || [])[0];
  return html`<div class="profile-wrap">
    <button type="button" class="profile-btn" id="profile-btn" aria-haspopup="true" aria-expanded="false" aria-controls="profile-pop" title="${t("profileMenu")}">
      <span class="me-av" aria-hidden="true">${initials}</span><span class="pname">${first}</span>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="profile-pop glass" id="profile-pop" role="dialog" aria-label="${t("profileMenu")}" hidden>
      <div class="pp-head"><span class="me-av big" aria-hidden="true">${initials}</span><div><strong>${name}</strong><small>${app.ctx.email || ""}</small>${pos ? html`<small>${t("pos_" + pos.title)} · ${pos.org_name}</small>` : ""}</div></div>
      <div class="pp-links">
        ${raw(`<a class="nav-item" href="#/perfil" id="pp-me" style="font-weight:500">${ico('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')}<span class="grow">${esc(t("nProfile"))}</span></a>`)}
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
const savePrefs = (p) => api.setMyPreferences(p.language || null, p.appearance || null, null).catch(() => { /* kept on this device anyway */ });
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
  const item = items().find(([id]) => id === parts[0]) || items()[0];
  const [id, key] = item;
  $$("[data-nav]").forEach((a) => { const on = a.dataset.nav === id; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#page-title").textContent = t(key);
  document.title = t(key) + " · " + t("appShort");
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
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/congregacion/sw.js", { scope: "/congregacion/" }).catch(() => {});
