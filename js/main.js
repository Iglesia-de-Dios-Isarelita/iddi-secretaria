import { t, getLang, setLang, languages } from "./i18n.js";
import { installButton, wireInstall } from "./install.js";
import { html, raw, setHTML, $, $$, esc, friendlyError } from "./util.js";
import * as api from "./api.js";
import { SUPABASE_URL } from "./config.js";
import { setupPush, wirePush, pushButton } from "./push.js";
import { renderLogin, renderMessage } from "./views/login.js";
import { THEMES, ACCENTS, themePref, accentPref, setTheme, setAccent, adopt, isDark } from "./skin.js";
import { openFeedback } from "./feedback.js";
import { modal, field, toast } from "./ui.js";

const root = document.getElementById("app");
setupPush({ sb: api.sb, app: "secretaria", url: SUPABASE_URL, lang: getLang, practice: api.PRACTICE });
setLang(getLang());

// ---------- shared state ----------
export const app = {
  ctx: null, orgs: [], byId: new Map(), churchId: null, subs: {},
  isMaster: () => !!app.ctx.is_master,
  admin: () => new Set(app.ctx.admin_orgs || []),
  societyOrgs: () => app.ctx.society_orgs || [],
  // Churches this person manages (their own church, or every church under their zone / country).
  churches: () => app.orgs.filter((o) => o.kind === "church" && (o.managed || o.readable)),
  // May change records of this church (read-only access sees but does not change).
  canEdit: (id = app.churchId) => !!(app.byId.get(id) || {}).managed,
  // The part of the address after "?", e.g. #/personas/miembros?falta=birth
  query: () => new URLSearchParams((location.hash.split("?")[1]) || ""),
  church: () => app.byId.get(app.churchId) || null,
  // Leads above a church (zone, national, international, master): names Encargados and Suplentes, changes structure.
  leadsAbove: () => app.isMaster() || app.orgs.some((o) => app.admin().has(o.id) && ["international", "national", "zone"].includes(o.kind)),
  // Encargado or Suplente of the chosen church.
  leadsChurch: (id = app.churchId) => (app.ctx.positions || []).some((p) => p.organization_id === id && ["encargado", "suplente"].includes(p.title)),
  // Zones whose country has no zone officers (El Salvador): they only group churches; the national administration does their steps.
  noOfficers: (id) => (app.ctx.no_zone_officers || []).includes(id),
  // Secretario, Encargado or Suplente of this very church (or the Master Administrator): only they request an Exaltación.
  isLocalOf: (id) => app.isMaster() || (app.ctx.positions || []).some((p) => p.organization_id === id && ["encargado", "suplente", "secretario"].includes(p.title)),
  canAppointBoard: () => app.leadsAbove() || app.leadsChurch(),
  // Soporte IT: the places where this person is IT, and whether a place is inside one of them.
  itOrgs: () => (app.ctx.it_orgs || []).map((o) => o.organization_id),
  itCovers: (id) => app.itOrgs().some((top) => { let o = app.byId.get(id); while (o) { if (o.id === top) return true; o = app.byId.get(o.parent_id); } return false; }),
  // IT may set up this place (below its IT place, as in Finance): IT nacional zones/churches/societies, IT de zona
  // churches/societies, IT local societies of its church. Zones only where the country has a zone level.
  itMay: (id) => { const o = app.byId.get(id); if (!o) return false;
    return app.itOrgs().some((top) => {
      if (top === id) return false;
      let x = app.byId.get(o.parent_id), under = false;
      while (x) { if (x.id === top) { under = true; break; } x = app.byId.get(x.parent_id); }
      if (!under) return false;
      const tk = (app.byId.get(top) || {}).kind;
      if (tk === "national") return ["zone", "church", "society", "department"].includes(o.kind) && (o.kind !== "zone" || !app.noOfficers(id));
      if (tk === "zone") return ["church", "society", "department"].includes(o.kind);
      return ["society", "department"].includes(o.kind);
    }); },
  // What kind of work this person does here; decides the menu and the Inicio.
  roles: () => {
    const pos = app.ctx.positions || [], admin = app.admin();
    const churchAdmin = app.orgs.some((o) => o.kind === "church" && admin.has(o.id));
    const reader = (app.ctx.read_orgs || []).length > 0;
    const above = app.leadsAbove(), master = app.isMaster();
    const leader = pos.some((p) => p.kind === "church" && ["encargado", "suplente"].includes(p.title));
    const society = app.societyOrgs().length > 0;
    const staff = master || above || churchAdmin || reader;
    const it = app.itOrgs().length > 0;
    return { master, above, churchAdmin, leader, society, reader, staff, it, itOnly: it && !staff && !society, societyOnly: society && !staff };
  },
  // Encargado (or Líder) of this society: names its secretary, treasurer and helpers.
  leadsSociety: (id) => (app.ctx.positions || []).some((p) => p.organization_id === id && ["encargado", "lider"].includes(p.title)),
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
  { id: "personas", key: "gPeople", subs: [["miembros", "sMembers", 1], ["sociedades", "sSocieties", 1], ["directiva", "sBoard", 1], ["traslados", "sTransfers", 1], ["directorio", "sDirectory", 1], ["estructura", "sStructure", 1]] },
  { id: "obreros", key: "gObreros", subs: [["directorio-obreros", "sObreroDir", 1], ["promociones", "sPromotions", 1], ["examenes", "sExams", 1], ["suspensiones", "sSuspensions", 1], ["documentos", "sDocuments", 1], ["salidas", "sSalidas", 1], ["encargados", "sEncargados", 1]] },
  { id: "cultos", key: "gServices", short: "gServicesShort", subs: [["cultos", "sServices", 1], ["predicaciones", "sSermons", 1], ["seguimiento", "sFollowup", 1], ["reuniones", "sMeetings", 1], ["actas", "sMinutes", 1], ["programa", "sProgram", 1], ["calendario", "sCalendar", 1], ["ceremonias", "sCeremonies", 1], ["pedir-obrero", "sAskObrero", 1], ["fiestas", "sHolidays", 1]] },
  { id: "correspondencia", key: "gLetters", subs: [["circulares", "sCirculars", 1], ["biblioteca", "sLibrary", 1], ["literatura", "sLiterature", 1], ["cartas", "sLetters", 1]] },
  { id: "informes", key: "gReports", subs: [["historia-iglesia", "sChurchHistory", 1], ["historial", "sHistory", 1], ["estadisticas", "sStats", 1], ["tendencias", "sTrends", 1], ["portal", "sPortal", 5], ["comentarios", "sFeedback", 1]] },
  // reached from the profile menu, not the side menu
  { id: "mis-predicaciones", key: "myPreaching", hidden: true, subs: [] },
  { id: "ajustes", key: "gSettings", hidden: true, subs: [["accesos", "sAccess", 1], ["configuracion", "sConfig", 1]] },
];
const VIEWS = {
  inicio: () => import("./views/home.js"),
  "personas/miembros": () => import("./views/members.js"),
  "personas/sociedades": () => import("./views/societies.js"),
  "personas/directiva": () => import("./views/board.js"),
  "personas/directorio": () => import("./views/directory.js"),
  "personas/traslados": () => import("./views/transfers.js"),
  "personas/estructura": () => import("./views/structure.js"),
  "obreros/encargados": () => import("./views/encargados.js"),
  "obreros/directorio-obreros": () => import("./views/ob-directory.js"),
  "obreros/promociones": () => import("./views/ob-exaltacion.js"),
  "obreros/examenes": () => import("./views/ob-exams.js"),
  "obreros/suspensiones": () => import("./views/ob-suspensions.js"),
  "obreros/documentos": () => import("./views/ob-documents.js"),
  "obreros/salidas": () => import("./views/ob-salidas.js"),
  "informes/comentarios": () => import("./views/feedback-inbox.js"),
  "cultos/cultos": () => import("./views/services.js"),
  "cultos/reuniones": () => import("./views/meetings.js"),
  "cultos/ceremonias": () => import("./views/ceremonies.js"),
  "cultos/calendario": () => import("./views/preaching.js"),
  "cultos/programa": () => import("./views/schedule.js"),
  "cultos/seguimiento": () => import("./views/followups.js"),
  "cultos/predicaciones": () => import("./views/sermons.js"),
  "cultos/actas": () => import("./views/minutes.js"),
  "mis-predicaciones": () => import("./views/my-preaching.js"),
  "correspondencia/circulares": () => import("./views/circulars.js"),
  "informes/estadisticas": () => import("./views/stats.js"),
  "informes/tendencias": () => import("./views/trends.js"),
  "correspondencia/biblioteca": () => import("./views/library.js"),
  "correspondencia/literatura": () => import("./views/literature.js"),
  "correspondencia/cartas": () => import("./views/letters.js"),
  "cultos/pedir-obrero": () => import("./views/ask-obrero.js"),
  "cultos/fiestas": () => import("./views/holidays.js"),
  "informes/historia-iglesia": () => import("./views/church-history.js"),
  "informes/historial": () => import("./views/history.js"),
  "ajustes/accesos": () => import("./views/access.js"),
  "ajustes/configuracion": () => import("./views/settings.js"),
};
// Sections that work now come first; the ones still to come are grouped after them under "Próximamente".
// Who sees each section (Paso 2 of "qué ve cada nivel"): staff = church, zone and country people; society = society officers.
const SEES = {
  "personas/miembros": (r) => r.staff, "personas/sociedades": (r) => r.staff || r.society, "personas/directiva": (r) => r.staff,
  "personas/directorio": () => true, "personas/estructura": (r) => r.above || r.it, "personas/traslados": (r) => r.staff,
  "obreros/*": (r) => r.leader || r.above || r.master,
  "obreros/directorio-obreros": (r) => r.churchAdmin || r.leader || r.above || r.master, "obreros/promociones": (r) => r.churchAdmin || r.above || r.master,
  "obreros/examenes": (r) => r.above || r.master, "obreros/suspensiones": (r) => r.leader || r.above || r.master,
  "obreros/documentos": (r) => r.churchAdmin || r.above || r.master, "obreros/salidas": (r) => r.churchAdmin || r.above || r.master,
  "cultos/cultos": (r) => r.staff || r.society, "cultos/predicaciones": (r) => r.staff || r.society, "cultos/actas": (r) => r.churchAdmin || r.society || r.above || r.master, "cultos/reuniones": (r) => r.staff || r.society, "cultos/seguimiento": (r) => r.churchAdmin || r.society || r.master,
  "cultos/programa": (r) => r.staff || r.society, "cultos/ceremonias": (r) => r.churchAdmin || r.reader || r.master, "cultos/calendario": (r) => r.churchAdmin || r.above || r.master, "cultos/pedir-obrero": (r) => r.churchAdmin || r.above || r.master, "cultos/fiestas": (r) => r.churchAdmin || r.above || r.master,
  "correspondencia/*": (r) => r.staff, "informes/*": (r) => r.staff,
  "informes/comentarios": () => !!app.ctx.reads_feedback, "ajustes/accesos": () => !!app.ctx.manages_access, "ajustes/configuracion": () => app.isMaster(),
};
// Soporte IT alone sees only the access and structure screens (it never opens the records).
const IT_ONLY = new Set(["ajustes/accesos", "personas/estructura"]);
const sees = (g, id) => { const r = app.roles(); if (r.itOnly) return IT_ONLY.has(`${g.id}/${id}`);
  const f = SEES[`${g.id}/${id}`] || SEES[`${g.id}/*`]; return f ? f(r) : true; };
// A group shows when it has a section this person sees (or, without sections, when it is not hidden).
const groupShown = (g) => (g.subs.length ? visibleSubs(g).length > 0 : !g.hidden);
// a sociedad's officer sees his own structure under "Sociedades"
const visibleSubs = (g) => g.subs.filter(([id]) => sees(g, id)).map((x) => (x[0] === "sociedades" && app.roles().societyOnly ? [x[0], "sMyBoard", x[2]] : x))
  .map((x, i) => [x, i]).sort((a, b) => (a[0][2] > 1) - (b[0][2] > 1) || a[1] - b[1]).map(([x]) => x);
const soonList = (vs, item) => { const now = vs.filter((x) => x[2] <= 1), later = vs.filter((x) => x[2] > 1);
  return html`${now.map(item)}${later.length ? html`<span class="soon-head" aria-hidden="true">${t("comingSoon")}</span>${later.map(item)}` : ""}`; };

// ---------- boot ----------
let booting = false, lastUser;
async function boot() {
  if (booting) return;
  booting = true; app.solo = null;
  try {
    setHTML(root, html`<div class="center-screen"><div class="spinner" aria-hidden="true"></div><p>${t("loading")}</p></div>`);
    const session = await api.auth.session();
    lastUser = session ? session.user.id : null;
    if (!session) return renderLogin(root, { onLang: boot });
    const ctx = await api.context();
    app.ctx = ctx;
    // preferences saved in the account follow the person to every device
    if (ctx.prefs) { adopt(ctx.prefs); if (ctx.prefs.language && ctx.prefs.language !== getLang()) setLang(ctx.prefs.language); }
    const works = ctx.is_master || (ctx.admin_orgs || []).length || (ctx.society_orgs || []).length || (ctx.read_orgs || []).length || (ctx.it_orgs || []).length;
    if (!works) {
      // Treasurers and others do not use Secretaría; a preacher who was asked to preach sees only "Mis predicaciones".
      if (ctx.person && (ctx.person.preaches || ctx.my_preaching)) return renderPreacherOnly();
      return renderMessage(root, { title: t("noAccessTitle"), text: t("noAccessApp"), onLang: boot, signOut: true });
    }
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
  } finally { booting = false; window.__appReady = true; window.dispatchEvent(new Event("iddi:ready")); }
}

// A preacher without a position in Secretaría: one page to answer requests and mark days away.
async function renderPreacherOnly() {
  app.solo = null;
  setHTML(root, html`<div class="solo-page"><header class="solo-top"><span class="brand"><img data-logo="emblem" alt="" width="36" height="38"><span><strong>${t("church")}</strong><small>${t("myPreaching")}</small></span></span>
    <button type="button" class="ghost" id="solo-out">${t("signOut")}</button></header>
    <nav class="pills solo-tabs" aria-label="${t("subMenu")}"><a class="pill" href="#/mis-predicaciones" data-solo="mine">${t("myPreaching")}</a><a class="pill" href="#/cultos/predicaciones" data-solo="lib">${t("sSermons")}</a></nav>
    <main id="view" class="page"></main></div>`);
  $("#solo-out").addEventListener("click", () => api.auth.signOut());
  applyLogos();
  const show = async () => {
    const lib = location.hash.startsWith("#/cultos/predicaciones");
    $$("[data-solo]").forEach((a) => a.setAttribute("aria-current", (a.dataset.solo === "lib") === lib ? "page" : "false"));
    const mod = await import(lib ? "./views/sermons.js" : "./views/my-preaching.js"); await mod.render($("#view"), app);
  };
  app.solo = show; await show();
}

function topTitle() {
  const p = (app.ctx.positions || [])[0];
  if (app.isMaster()) return t("roleMaster");
  if (!p) return "";
  return `${p.title === "otro" ? p.custom_title : t("pos_" + p.title)} · ${p.org_name}`;
}

const PRACTICE_ROLES = [["local", "prLocal"], ["enc", "prEnc"], ["society", "prSociety"], ["zone", "prZone"], ["natsv", "prNatSv"], ["it", "prIt"], ["master", "prMaster"]];
const svg = (d, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICON = {
  inicio: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M10 21v-6h4v6",
  personas: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  obreros: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15M12 6v6M9 9h6",
  cultos: "M3 6h18v15H3zM16 3v6M8 3v6M3 11h18",
  correspondencia: "M3 5h18v14H3zM3 6l9 7 9-7",
  informes: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  ajustes: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  ajustes: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  menu: "M3 6h18M3 12h18M3 18h18", pin: "M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  down: "M6 9l6 6 6-6", bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8", more: "M5 12h.01M12 12h.01M19 12h.01",
};
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };
const subHref = (g, id) => `#/${g.id}/${id}`;
const groupHref = (g) => { const vs = visibleSubs(g); return "#/" + g.id + (vs.length ? "/" + (app.subs[g.id] || vs[0][0]) : ""); };
let openGroup = null;
function locationText() {
  const c = app.church(); if (!c) return t(app.isMaster() ? "roleMaster" : "appShort");
  const z = app.ancestor(c.id, "zone"), n = app.ancestor(c.id, "national");
  return [n && (n.country_code === "SLV" ? "El Salvador" : n.country_code === "USA" ? t("usa") : n.name), z && z.name, c.name].filter(Boolean);
}
function renderShell() {
  const person = app.ctx.person;
  const name = person ? app.fullName(person) : app.ctx.email;
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const churches = app.churches();
  const mini = store.get("iddi.sec.mini", "0") === "1";
  const loc = locationText();
  const locInner = raw(`<span class="loc-pin">${svg(ICON.pin, 18)}</span><span class="loc-text">${Array.isArray(loc) ? loc.map((x, i) => `<span${i === 0 && loc.length > 2 ? ' class="ln"' : ""}>${esc(x)}</span>`).join('<i aria-hidden="true">›</i>') : esc(loc)}</span>`);
  // Ajustes shows only to those who manage access or are Master Administrator.
  const navGroups = GROUPS.filter(groupShown).map((g) => {
    const vs = visibleSubs(g);
    if (!vs.length) return html`<a class="nav-item" href="#/${g.id}" data-group="${g.id}">${raw(svg(ICON[g.id]))}<span class="lab">${t(g.key)}</span></a>`;
    return html`<div class="nav-sec" data-sec="${g.id}">
      <button type="button" class="nav-item sec-btn" data-group="${g.id}" aria-expanded="false" aria-controls="subs-${g.id}">${raw(svg(ICON[g.id]))}<span class="lab">${t(g.key)}</span><span class="chev">${raw(svg(ICON.down, 16))}</span></button>
      <div class="nav-subs" id="subs-${g.id}" hidden>${soonList(vs, ([id, key, rel]) => html`<a class="nav-sub${rel > 1 ? " later" : ""}" href="${subHref(g, id)}" data-sub="${g.id}/${id}">${t(key)}${rel > 1 ? html`<span class="visually-hidden"> (${t("comingSoon")})</span>` : ""}</a>`)}</div></div>`;
  });
  // phone bar: two groups each side of the round Inicio, picked from what this person sees
  const tabPick = ["personas", "obreros", "cultos", "correspondencia", "informes"].filter((id) => groupShown(GROUPS.find((g) => g.id === id)));
  const tabIds = [tabPick[0], tabPick[1], "inicio", tabPick[2]].filter(Boolean);
  setHTML(root, html`
    <div class="shell${mini ? " mini" : ""}">
      <aside class="side" aria-label="${t("mainMenu")}">
        <button type="button" class="ham" id="ham" aria-label="${t("toggleMenu")}" aria-pressed="${mini}">${raw(svg(ICON.menu, 22))}</button>
        <a class="brand" href="#/inicio"><img data-logo="emblem" alt="${t("church")}" width="42" height="44"><span class="lab"><strong>${t("church")}</strong><small>${t("appShort")}</small></span></a>
        <nav class="nav">${navGroups}</nav>
      </aside>
      <div class="main">
        <header class="top">
          <a class="top-brand" href="#/inicio"><img data-logo="emblem" alt="" width="34" height="36"><span><strong>${t("appShort")}</strong><small>${t("church")}</small></span></a>
          ${churches.length > 1 ? html`<label class="loc pick" title="${t("chooseChurch")}">${locInner}${raw(svg(ICON.down, 16))}<select id="church-pick" aria-label="${t("chooseChurch")}">${raw(churches.map((c) =>
              `<option value="${c.id}"${c.id === app.churchId ? " selected" : ""}>${esc(c.name)} · ${esc((app.ancestor(c.id, "zone") || {}).name || "")}</option>`).join(""))}</select></label>`
            : html`<span class="loc">${locInner}</span>`}
          <span class="spacer"></span>
          <button type="button" class="icon-round" id="theme-btn" aria-label="${isDark() ? t("toDay") : t("toNight")}" title="${isDark() ? t("toDay") : t("toNight")}">${raw(svg(isDark() ? ICON.sun : ICON.moon, 19))}</button>
          <a class="icon-round bell" href="#/inicio" aria-label="${t("noticesWord")}" title="${t("noticesWord")}">${raw(svg(ICON.bell, 19))}<span class="dot-badge" id="bell-dot" hidden></span></a>
          ${raw(profileMenu(name, initials))}
        </header>
        ${api.PRACTICE ? html`<div class="practice-bar" role="status"><span>${t("practiceBar")}</span>
          <label class="practice-as"><span>${t("practiceAs")}</span><select id="practice-role">${raw(PRACTICE_ROLES.map(([v, k]) => `<option value="${v}"${v === api.practiceRole() ? " selected" : ""}>${esc(t(k))}</option>`).join(""))}</select></label>
          <button type="button" class="soft" id="leave-practice">${t("practiceLeave")}</button></div>` : ""}
        <div class="page">
          <div class="page-head">
            ${person ? html`<p class="greet">${t("greeting", { who: t(person.sex === "F" ? "hermana" : "hermano"), name })}</p>` : ""}
            <h1 id="page-title">${t("gHome")}</h1>
            <p class="crumb" id="crumb"></p>
          </div>
          <div id="subnav"></div>
          <main id="view" tabindex="-1"></main>
        </div>
      </div>
      <nav class="tabbar" aria-label="${t("mainMenu")}">
        ${tabIds.map((id) => { const g = GROUPS.find((x) => x.id === id);
          return id === "inicio" ? html`<a class="tab-home" href="#/inicio" data-group="inicio"><span class="circ">${raw(svg(ICON.inicio, 24))}</span>${t("gHome")}</a>`
            : html`<a class="tab" href="${groupHref(g)}" data-group="${id}">${raw(svg(ICON[id], 22))}<span>${t(g.short || g.key)}</span></a>`; })}
        <button type="button" class="tab" id="more-btn" aria-haspopup="dialog">${raw(svg(ICON.more, 22))}<span>${t("more")}</span></button>
      </nav>
    </div>`);
  applyLogos();
  wireInstall(root);
  const pick = $("#church-pick"); if (pick) pick.addEventListener("change", () => app.setChurch(pick.value));
  $("#ham").addEventListener("click", () => { const sh = $(".shell"), on = !sh.classList.contains("mini"); sh.classList.toggle("mini", on); $("#ham").setAttribute("aria-pressed", String(on)); store.set("iddi.sec.mini", on ? "1" : "0"); });
  $$(".sec-btn").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.group;
    // closed: open it and show its section; open: fold it away
    if (openGroup === id && !$(".shell").classList.contains("mini")) { openGroup = null; syncNav(); return; }
    openGroup = id; syncNav.lastG = id;
    const target = groupHref(GROUPS.find((g) => g.id === id));
    if (location.hash !== target) location.hash = target; else syncNav();
  }));
  $("#theme-btn").addEventListener("click", () => {
    setTheme(isDark() ? "light" : "dark"); savePrefs({ appearance: themePref === "dark" ? "dark" : "light" });
    const b = $("#theme-btn"); setHTML(b, raw(svg(isDark() ? ICON.sun : ICON.moon, 19))); b.setAttribute("aria-label", isDark() ? t("toDay") : t("toNight")); applyLogos();
  });
  $("#more-btn").addEventListener("click", openMore);
  wireProfile();
  const lp = $("#leave-practice"); if (lp) lp.addEventListener("click", () => api.leavePractice());
  const pr = $("#practice-role"); if (pr) pr.addEventListener("change", () => api.startPractice(pr.value));
}
// Phone: "Más" opens every group and section in a sheet.
function openMore() {
  const m = modal(t("more"), html`<nav class="more-list">${GROUPS.filter(groupShown).map((g) => { const vs = visibleSubs(g);
    return html`<div class="more-group"><a class="more-head" href="${groupHref(g)}">${raw(svg(ICON[g.id]))}${t(g.key)}</a>${vs.length ? html`<div class="more-subs">${soonList(vs, ([id, key, rel]) => html`<a href="${subHref(g, id)}" class="${rel > 1 ? "later" : ""}">${t(key)}${rel > 1 ? html`<span class="visually-hidden"> (${t("comingSoon")})</span>` : ""}</a>`)}</div>` : ""}</div>`; })}</nav>`);
  $$("a", m.el).forEach((a) => a.addEventListener("click", () => m.close()));
}
// Marks the current group and section in the side menu and the phone bar.
function syncNav(groupId, subKey) {
  if (groupId) { syncNav.g = groupId; syncNav.s = subKey; if (openGroup === null || syncNav.lastG !== groupId) openGroup = groupId; syncNav.lastG = groupId; }
  const g = syncNav.g, s = syncNav.s;
  $$("[data-group]").forEach((a) => {
    const on = a.dataset.group === g;
    a.classList.toggle("on", on && (a.matches(".nav-item:not(.sec-btn), .tab, .tab-home") || $(".shell").classList.contains("mini")));
    a.classList.toggle("here", on);
    if (a.matches("a.tab")) a.href = groupHref(GROUPS.find((x) => x.id === a.dataset.group));
    if (on && a.matches("a")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  $$(".nav-sec").forEach((sec) => { const open = sec.dataset.sec === openGroup; $(".nav-subs", sec).hidden = !open; $(".sec-btn", sec).setAttribute("aria-expanded", String(open)); });
  $$("[data-sub]").forEach((a) => { const on = a.dataset.sub === s; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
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
        ${app.ctx.manages_access || app.isMaster() ? raw(`<a class="pp-link" href="#/ajustes/${app.ctx.manages_access ? "accesos" : "configuracion"}">${ico('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/><path d="M19 3l2 2-4 4"/>')}<span class="grow">${esc(t("accSettings"))}</span>${CHEV}</a>`) : ""}
        ${(app.ctx.positions || []).some((p) => ["tesorero", "subtesorero", "encargado", "suplente"].includes(p.title)) || app.leadsAbove() ? raw(`<a class="pp-link" href="https://iddi-finance.vercel.app" target="_blank" rel="noopener">${ico('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>')}<span class="grow">${esc(t("openFinance"))}<small class="pp-sum">${esc(t("openFinanceHint"))}</small></span>${CHEV}</a>`) : ""}
        ${app.ctx.person && (app.ctx.person.preaches || app.ctx.my_preaching) ? raw(`<a class="pp-link" href="#/mis-predicaciones">${ico('<path d="M12 3v18M5 8h14"/>')}<span class="grow">${esc(t("myPreaching"))}${app.ctx.notices_unread ? `<small class="pp-sum">${esc(t("newNoticesN", { n: app.ctx.notices_unread }))}</small>` : ""}</span>${CHEV}</a>`) : ""}
        ${raw(`<a class="pp-link" href="/congregacion/" target="_blank" rel="noopener">${ico('<path d="M3 21h18M5 21V10l7-5 7 5v11M10 21v-5h4v5"/>')}<span class="grow">${esc(t("openCongregacion"))}</span>${CHEV}</a>`)}
        ${pushButton()}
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
  wirePush(pop);
  $("#pp-fb").addEventListener("click", () => { openPop(false); openFeedback({ org: app.churchId }); });
  pop.addEventListener("click", (e) => { if (e.target.closest("[data-install], .pp-link")) openPop(false); });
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
  if (app.solo) return app.solo(); // the preacher-only page has its own two tabs
  const view = $("#view");
  if (!view) return;
  const parts = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  const group = GROUPS.find((g) => g.id === parts[0]) || GROUPS[0];
  const subs = visibleSubs(group);
  const sub = subs.find(([id]) => id === parts[1]) || subs[0];
  if (sub) app.subs[group.id] = sub[0];
  syncNav(group.id, sub ? `${group.id}/${sub[0]}` : null);
  const ch = app.church();
  $("#page-title").textContent = (sub ? t(sub[1]) : t(group.key)) + (ch ? " · " + ch.name : "");
  $("#crumb").textContent = sub ? t(group.key) + " › " + t(sub[1]) : "";
  document.title = (sub ? t(sub[1]) : t(group.key)) + " · " + t("appShort");
  setHTML($("#subnav"), subs.length ? html`<nav class="pills" aria-label="${t("subMenu")}">${subs.map(([id, key, rel]) =>
    html`<a class="pill${rel > 1 ? " later" : ""}" href="#/${group.id}/${id}" aria-current="${sub && id === sub[0] ? "page" : "false"}">${t(key)}${rel > 1 ? html`<span class="soon-tag">${t("comingSoon")}</span>` : ""}</a>`)}</nav>` : "");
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
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { applyLogos(); });

boot();

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
