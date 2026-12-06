import { t, getLang, setLang, languages } from "./i18n.js";
import { installButton, wireInstall } from "./install.js";
import { html, raw, setHTML, $, $$, esc, friendlyError } from "./util.js";
import * as api from "./api.js";
import { renderLogin, renderMessage } from "./views/login.js";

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
  { id: "informes", key: "gReports", subs: [["tendencias", "sTrends", 6], ["estadisticas", "sStats", 6], ["portal", "sPortal", 5]] },
];
const VIEWS = {
  inicio: () => import("./views/home.js"),
  "personas/miembros": () => import("./views/members.js"),
  "personas/sociedades": () => import("./views/societies.js"),
  "personas/directiva": () => import("./views/board.js"),
  "personas/directorio": () => import("./views/directory.js"),
  "personas/estructura": () => import("./views/structure.js"),
  "obreros/encargados": () => import("./views/encargados.js"),
};
const visibleSubs = (g) => g.subs.filter(([id]) => id !== "estructura" || app.leadsAbove());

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
        <div class="side-foot">
          <div class="me"><span class="av" aria-hidden="true">${initials}</span><span><strong>${name}</strong><small>${topTitle()}</small></span></div>
          <button type="button" class="ghost" data-signout>${t("signOut")}</button>
        </div>
      </aside>
      <div class="content">
        <header class="topbar">
          <div>${person ? html`<p class="greet">${t("greeting", { who: t(person.sex === "F" ? "hermana" : "hermano"), name })}</p>` : ""}<h1 id="page-title">${t("gHome")}</h1></div>
          <div class="tools">
            ${churches.length > 1 ? html`<label class="scope"><span class="visually-hidden">${t("chooseChurch")}</span><select id="church-pick">${raw(churches.map((c) =>
              `<option value="${c.id}"${c.id === app.churchId ? " selected" : ""}>${esc(c.name)} · ${esc((app.ancestor(c.id, "zone") || {}).name || "")}</option>`).join(""))}</select></label>`
              : app.church() ? html`<span class="badge">${app.churchLabel(app.churchId)}</span>` : ""}
            <div class="seg" role="group" aria-label="${t("language")}">${raw(languages.map((l) => `<button type="button" data-lang="${l}" aria-pressed="${l === getLang()}">${l.toUpperCase()}</button>`).join(""))}</div>
            ${installButton("soft")}
            <button type="button" class="ghost mobile-only" data-signout>${t("signOut")}</button>
          </div>
        </header>
        <div id="subnav"></div>
        <main id="view" tabindex="-1"></main>
      </div>
    </div>`);
  wireInstall(root);
  const pick = $("#church-pick"); if (pick) pick.addEventListener("change", () => app.setChurch(pick.value));
  $$("[data-lang]").forEach((b) => b.addEventListener("click", () => { setLang(b.dataset.lang); renderShell(); route(); }));
  $$("[data-signout]").forEach((b) => b.addEventListener("click", () => api.auth.signOut()));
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
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  $$("[data-logo]").forEach((img) => { img.src = `assets/${img.dataset.logo === "full" ? "logo" : "emblem"}-${img.closest(".login-card") || !dark ? "navy" : "white"}.png`; });
}

boot();

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
