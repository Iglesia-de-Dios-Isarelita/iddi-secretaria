import { t, getLang, setLang, languages } from "./i18n.js";
import { installButton, wireInstall } from "./install.js";
import { html, raw, setHTML, $, $$, esc, friendlyError } from "./util.js";
import * as api from "./api.js";
import { renderLogin, renderMessage } from "./views/login.js";
import { THEMES, ACCENTS, themePref, accentPref, setTheme, setAccent, adopt, isDark } from "./skin.js";
import { openFeedback } from "./feedback.js";
import { modal, field, toast } from "./ui.js";

const root = document.getElementById("app");
setLang(getLang());

// ---------- shared state ----------
export const app = {
  ctx: null, orgs: [], byId: new Map(), churchId: null, subs: {},
  isMaster: () => !!app.ctx.is_master,
  admin: () => new Set(app.ctx.admin_orgs || []),
  societyOrgs: () => app.ctx.society_orgs || [],
  // Churches this person manages (their own church, or every church under their zone / country).
  churches: () => app.orgs.filter((o) => o.kind === "church" && o.managed),
  church: () => app.byId.get(app.churchId) || null,
  // Leads above a church (zone, national, international, master): names Encargados and Suplentes, changes structure.
  leadsAbove: () => app.isMaster() || app.orgs.some((o) => app.admin().has(o.id) && ["international", "national", "zone"].includes(o.kind)),
  // Encargado or Suplente of the chosen church.
  leadsChurch: (id = app.churchId) => (app.ctx.positions || []).some((p) => p.organization_id === id && ["encargado", "suplente"].includes(p.title)),
  canAppointBoard: () => app.leadsAbove() || app.leadsChurch(),
  orgName: (id) => { const o = app.byId.get(id); return o ? o.name : ""; },
  churchLabel: (id) => { const o = app.byId.get(id); return o ? t("churchOf", { name: o.name }) : ""; },
  ancestor: (id, kind) => { let o = app.byId.get(id); while (o && o.kind !== kind) o = app.byId.get(o.parent_id); return o || null; },
  childrenOf: (id, kinds) => app.orgs.filter((o) => o.parent_id === id && (!kinds || kinds.includes(o.kind))),
  societiesOf: (churchId) => app.orgs.filter((o) => o.parent_id === churchId && (o.kind === "society" || o.kind === "department")),
  fullName: (p) => [p.first_name, p.last_name].filter(Boolean).join(" "),
  rerender: () => route(),
  setChurch: (id) => { app.churchId = id; try { localStorage.setItem("iddi.sec.church", id); } catch (e) { /* ignore */ } renderShell(); route(); },
  reloadOrgs: async () => { app.orgs = await api.orgTree(); app.byId = new Map(app.orgs.map((o) => [o.id, o])); },
};

// Release plan: what each menu group holds, and in which release its sub-sections arrive.
const GROUPS = [
  { id: "inicio", key: "gHome", subs: [] },
  { id: "personas", key: "gPeople", subs: [["miembros", "sMembers", 1], ["sociedades", "sSocieties", 1], ["directiva", "sBoard", 1], ["directorio", "sDirectory", 1], ["estructura", "sStructure", 1]] },
  { id: "obreros", key: "gObreros", subs: [["encargados", "sEncargados", 1], ["directorio-obreros", "sObreroDir", 2], ["promociones", "sPromotions", 2], ["suspensiones", "sSuspensions", 2], ["documentos", "sDocuments", 2], ["salidas", "sSalidas", 2]] },
  { id: "cultos", key: "gServices", subs: [["cultos", "sServices", 3], ["calendario", "sCalendar", 3], ["pedir-obrero", "sAskObrero", 3], ["reuniones", "sMeetings", 3], ["ceremonias", "sCeremonies", 3]] },
  { id: "correspondencia", key: "gLetters", subs: [["cartas", "sLetters", 4], ["circulares", "sCirculars", 4], ["biblioteca", "sLibrary", 4], ["literatura", "sLiterature", 4]] },
  { id: "informes", key: "gReports", subs: [["tendencias", "sTrends", 6], ["estadisticas", "sStats", 6], ["portal", "sPortal", 5], ["comentarios", "sFeedback", 1]] },
];
const VIEWS = {
  inicio: () => import("./views/home.js"),
  "personas/miembros": () => import("./views/members.js"),
  "personas/sociedades": () => import("./views/societies.js"),
  "personas/directiva": () => import("./views/board.js"),
  "personas/directorio": () => import("./views/directory.js"),
  "personas/estructura": () => import("./views/structure.js"),
  "obreros/encargados": () => import("./views/encargados.js"),
  "informes/comentarios": () => import("./views/feedback-inbox.js"),
};
const visibleSubs = (g) => g.subs.filter(([id]) => (id !== "estructura" || app.leadsAbove()) && (id !== "comentarios" || app.ctx.reads_feedback));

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
    // preferences saved in the account follow the person to every device
    if (ctx.prefs) { adopt(ctx.prefs); if (ctx.prefs.language && ctx.prefs.language !== getLang()) setLang(ctx.prefs.language); }
    if (!ctx.is_master && !(ctx.positions || []).length) return renderMessage(root, { title: t("noAccessTitle"), text: t("noAccessApp"), onLang: boot, signOut: true });
    await app.reloadOrgs();
    const churches = app.churches();
    let saved = null;
    try { saved = localStorage.getItem("iddi.sec.church"); } catch (e) { /* ignore */ }
    const own = ctx.person && churches.find((c) => c.id === ctx.person.church_id);
    app.churchId = (churches.find((c) => c.id === saved) || own || churches[0] || {}).id || null;
    renderShell();
    await route();
  } catch (err) {
    console.error(err);
    renderMessage(root, { title: t("signInError"), text: friendlyError(err, t), onLang: boot, signOut: true });
  } finally { booting = false; window.__appReady = true; }
}

function topTitle() {
  const p = (app.ctx.positions || [])[0];
  if (app.isMaster()) return t("roleMaster");
  if (!p) return "";
  return `${p.title === "otro" ? p.custom_title : t("pos_" + p.title)} · ${p.org_name}`;
}

const PRACTICE_ROLES = [["local", "prLocal"], ["enc", "prEnc"], ["society", "prSociety"], ["zone", "prZone"], ["master", "prMaster"]];
function renderShell() {
  const person = app.ctx.person;
  const name = person ? app.fullName(person) : app.ctx.email;
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const churches = app.churches();
  const groupLinks = GROUPS.map((g) => html`<a class="nav-group" href="#/${g.id}${visibleSubs(g).length ? "/" + (app.subs[g.id] || visibleSubs(g)[0][0]) : ""}" data-group="${g.id}">${t(g.key)}</a>`);
  setHTML(root, html`
    <div class="shell">
      <aside class="sidebar glass" aria-label="${t("mainMenu")}">
        <a class="brand" href="#/inicio"><span class="brand-mark" aria-hidden="true">S</span><span><strong>${t("appShort")}</strong><small>${t("church")}</small></span></a>
        <nav class="nav">${groupLinks}</nav>
      </aside>
      <div class="content">
        ${api.PRACTICE ? html`<div class="practice-bar" role="status"><span>${t("practiceBar")}</span>
          <label class="practice-as"><span>${t("practiceAs")}</span><select id="practice-role">${raw(PRACTICE_ROLES.map(([v, k]) => `<option value="${v}"${v === api.practiceRole() ? " selected" : ""}>${esc(t(k))}</option>`).join(""))}</select></label>
          <button type="button" class="soft" id="leave-practice">${t("practiceLeave")}</button></div>` : ""}
        <header class="topbar">
          <div>${person ? html`<p class="greet">${t("greeting", { who: t(person.sex === "F" ? "hermana" : "hermano"), name })}</p>` : ""}<h1 id="page-title">${t("gHome")}</h1></div>
          <div class="tools">
            ${churches.length > 1 ? html`<label class="scope"><span class="visually-hidden">${t("chooseChurch")}</span><select id="church-pick">${raw(churches.map((c) =>
              `<option value="${c.id}"${c.id === app.churchId ? " selected" : ""}>${esc(c.name)} · ${esc((app.ancestor(c.id, "zone") || {}).name || "")}</option>`).join(""))}</select></label>`
              : app.church() ? html`<span class="badge">${app.churchLabel(app.churchId)}</span>` : ""}
            ${raw(profileMenu(name, initials))}
          </div>
        </header>
        <div id="subnav"></div>
        <main id="view" tabindex="-1"></main>
      </div>
    </div>`);
  wireInstall(root);
  const pick = $("#church-pick"); if (pick) pick.addEventListener("change", () => app.setChurch(pick.value));
  wireProfile();
  const lp = $("#leave-practice"); if (lp) lp.addEventListener("click", () => api.leavePractice());
  const pr = $("#practice-role"); if (pr) pr.addEventListener("change", () => api.startPractice(pr.value));
}

// ---------- profile menu (same as Finance): my name, preferences, install, feedback, sign out ----------
const ico = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CHEV = '<svg class="pp-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const themeName = (m) => ({ auto: t("themeAuto"), light: t("themeLight"), dark: t("themeDark") }[m]);
const prefSummary = () => [getLang() === "es" ? "Español" : "English", themeName(themePref), t("accent_" + accentPref)].join(" · ");
function profileMenu(name, initials) {
  const person = app.ctx.person, first = person ? person.first_name : name;
  return html`<div class="profile-wrap">
    <button type="button" class="profile-btn" id="profile-btn" aria-haspopup="true" aria-expanded="false" aria-controls="profile-pop" title="${t("profileMenu")}">
      <span class="me-av" aria-hidden="true">${initials}</span><span class="pname">${first}</span>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="profile-pop glass" id="profile-pop" role="dialog" aria-label="${t("profileMenu")}" hidden>
      <div class="pp-head"><span class="me-av big" aria-hidden="true">${initials}</span><div><strong>${name}</strong><small>${app.ctx.email}</small><small>${topTitle()}</small></div></div>
      <div class="pp-links">
        ${person ? raw(`<button type="button" id="pp-name">${ico('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')}<span class="grow">${esc(t("myProfile"))}</span>${CHEV}</button>`) : ""}
        ${raw(`<button type="button" id="pp-prefs" aria-expanded="false" aria-controls="pp-prefs-box">${ico('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>')}<span class="grow">${esc(t("preferences"))}<small class="pp-sum" id="pp-sum">${esc(prefSummary())}</small></span>${CHEV}</button>`)}
        <div class="pp-prefs" id="pp-prefs-box" hidden>
          <div class="pp-sec"><span class="pp-label">${t("language")}</span>
            <div class="seg pp-seg" role="group" aria-label="${t("language")}">${raw(languages.map((l) => `<button type="button" data-lang="${l}" aria-pressed="${l === getLang()}">${l === "es" ? "Español" : "English"}</button>`).join(""))}</div></div>
          <div class="pp-sec"><span class="pp-label">${t("appearance")}</span>
            <div class="seg pp-seg" role="group" aria-label="${t("appearance")}">${raw(THEMES.map((m) => `<button type="button" data-theme-set="${m}" aria-pressed="${m === themePref}">${esc(themeName(m))}</button>`).join(""))}</div></div>
          <div class="pp-sec"><span class="pp-label">${t("screenColor")}</span>
            <div class="pp-colors" role="radiogroup" aria-label="${t("screenColor")}">${raw(ACCENTS.map((a) => `<button type="button" role="radio" class="pp-color" data-accent-set="${a}" aria-checked="${a === accentPref}"><span class="sw sw-${a}" aria-hidden="true"></span><span>${esc(t("accent_" + a))}</span></button>`).join(""))}</div></div>
        </div>
        ${installButton("pp-install")}
        ${raw(`<button type="button" id="pp-fb">${ico('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>')}<span class="grow">${esc(t("fbOpen"))}</span></button>`)}
      </div>
      <button type="button" class="pp-out" data-signout>${t("signOut")}</button>
    </div></div>`;
}
const savePrefs = (p) => api.setMyPreferences(p.language || null, p.appearance || null, p.accent || null).catch(() => { /* kept on this device anyway */ });
function wireProfile() {
  const pb = $("#profile-btn"), pop = $("#profile-pop");
  const openPop = (on) => { pop.hidden = !on; pb.setAttribute("aria-expanded", String(on)); if (on) { const f = pop.querySelector("button"); if (f) f.focus(); } };
  pb.addEventListener("click", () => openPop(pop.hidden));
  document.addEventListener("pointerdown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !pb.contains(e.target)) openPop(false); });
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); openPop(false); pb.focus(); } });
  const sum = () => { $("#pp-sum").textContent = prefSummary(); };
  $("#pp-prefs").addEventListener("click", () => { const b = $("#pp-prefs"), box = $("#pp-prefs-box"), on = box.hidden; box.hidden = !on; b.setAttribute("aria-expanded", String(on)); });
  $$("[data-theme-set]", pop).forEach((b) => b.addEventListener("click", () => {
    setTheme(b.dataset.themeSet); $$("[data-theme-set]", pop).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); sum(); applyLogos();
    savePrefs({ appearance: { auto: "automatic", light: "light", dark: "dark" }[themePref] });
  }));
  $$("[data-accent-set]", pop).forEach((b) => b.addEventListener("click", () => {
    setAccent(b.dataset.accentSet); $$("[data-accent-set]", pop).forEach((x) => x.setAttribute("aria-checked", String(x === b))); sum();
    savePrefs({ accent: accentPref });
  }));
  $$("[data-lang]", pop).forEach((b) => b.addEventListener("click", () => {
    setLang(b.dataset.lang); savePrefs({ language: b.dataset.lang }); renderShell(); route();
    $("#profile-btn").click(); $("#pp-prefs").click();
  }));
  const nb = $("#pp-name"); if (nb) nb.addEventListener("click", () => { openPop(false); editName(); });
  $("#pp-fb").addEventListener("click", () => { openPop(false); openFeedback({ org: app.churchId }); });
  pop.addEventListener("click", (e) => { if (e.target.closest("[data-install]")) openPop(false); });
  $$("[data-signout]").forEach((b) => b.addEventListener("click", () => api.auth.signOut()));
}
function editName() {
  const p = app.ctx.person;
  const m = modal(t("myProfile"), html`<form id="nf" novalidate class="stack">
    <fieldset class="seg treat" aria-label="${t("treatment")}">
      <label><input type="radio" name="sex" value="M"${p.sex !== "F" ? " checked" : ""}> ${t("hermanoCap")}</label>
      <label><input type="radio" name="sex" value="F"${p.sex === "F" ? " checked" : ""}> ${t("hermanaCap")}</label></fieldset>
    ${field(t("firstName"), html`<input name="first" required minlength="2" maxlength="60" autocomplete="given-name" value="${p.first_name || ""}">`)}
    ${field(t("lastName"), html`<input name="last" required minlength="2" maxlength="60" autocomplete="family-name" value="${p.last_name || ""}">`)}
    <p class="muted small">${app.ctx.email}</p>
    <p class="error-box" id="nerr" role="alert" hidden></p>
    <div class="row end"><button type="button" data-close>${t("cancel")}</button><button class="primary" type="submit">${t("save")}</button></div></form>`);
  const f = $("#nf", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const err = $("#nerr", m.el), btn = $("[type=submit]", f), first = f.first.value.trim(), last = f.last.value.trim();
    btn.disabled = true;
    try { await api.setMyName(first, last, f.sex.value); Object.assign(p, { first_name: first, last_name: last, sex: f.sex.value }); m.close(); toast(t("saved")); renderShell(); route(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

let token = 0;
async function route() {
  const view = $("#view");
  if (!view) return;
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const group = GROUPS.find((g) => g.id === parts[0]) || GROUPS[0];
  const subs = visibleSubs(group);
  const sub = subs.find(([id]) => id === parts[1]) || subs[0];
  if (sub) app.subs[group.id] = sub[0];
  $$("[data-group]").forEach((a) => {
    a.setAttribute("aria-current", a.dataset.group === group.id ? "page" : "false");
    const g = GROUPS.find((x) => x.id === a.dataset.group), vs = visibleSubs(g);
    a.href = "#/" + g.id + (vs.length ? "/" + (app.subs[g.id] || vs[0][0]) : "");
  });
  $("#page-title").textContent = sub ? t(sub[1]) : t(group.key);
  setHTML($("#subnav"), subs.length ? html`<nav class="pills" aria-label="${t("subMenu")}">${subs.map(([id, key, rel]) =>
    html`<a class="pill" href="#/${group.id}/${id}" aria-current="${sub && id === sub[0] ? "page" : "false"}">${t(key)}${rel > 1 ? html`<span class="muted small">· ${t("releaseShort", { n: rel })}</span>` : ""}</a>`)}</nav>` : "");
  const key = sub ? `${group.id}/${sub[0]}` : group.id;
  const my = ++token;
  if (!VIEWS[key]) {
    const { soon } = await import("./ui.js");
    return setHTML(view, soon(sub ? sub[2] : 1));
  }
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  try {
    const mod = await VIEWS[key]();
    if (my !== token) return;
    await mod.render(view, app, parts.slice(2));
  } catch (err) {
    console.error(err);
    if (my === token) setHTML(view, html`<p class="error-box">${friendlyError(err, t)}</p>`);
  }
}
window.addEventListener("hashchange", route);

api.auth.onChange((event, session) => {
  const uid = session ? session.user.id : null;
  if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && uid !== lastUser)) boot();
});

export function applyLogos() {
  const dark = isDark();
  $$("[data-logo]").forEach((img) => { img.src = `assets/${img.dataset.logo === "full" ? "logo" : "emblem"}-${img.closest(".login-card") || !dark ? "navy" : "white"}.png`; });
}

boot();

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
