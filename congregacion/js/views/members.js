// Miembros: member data for the administrator's level, read-only. Above a church it starts with a summary per church.
import { t } from "../i18n.js";
import { html, raw, setHTML, $, $$, esc, fmtDate } from "../../../js/util.js";
import { field, options, empty, modal } from "../../../js/ui.js";
import * as api from "../api.js";
import { kindLabel, socLabel, posLabel, dateVal, val } from "./common.js";

let state = { org: "", society: "", q: "" };
const ORDER = { international: 0, national: 1, zone: 2, church: 3, society: 4, department: 5 };

export async function render(view, app) {
  // levels this person may read: their own and everything under them (a zone secretary can pick the zone or one church)
  const scopes = (app.ctx.scopes || []).filter((o) => o.kind !== "society" || !(app.ctx.scopes || []).some((x) => x.id === o.parent_id))
    .filter((o) => ["international", "national", "zone", "church", "society", "department"].includes(o.kind))
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.name.localeCompare(b.name));
  if (!scopes.length) return setHTML(view, html`<section class="card glass">${empty(t("errNotAllowed"))}</section>`);
  if (!scopes.some((s) => s.id === state.org)) state.org = scopes[0].id;
  setHTML(view, html`<p class="note">${t("membersHelp")}</p>
    <section class="card glass">
      <form class="filters" id="f">
        ${field(t("level"), html`<select name="org">${raw(scopes.map((o) => `<option value="${o.id}"${o.id === state.org ? " selected" : ""}>${esc(kindLabel(o.kind))} · ${esc(o.name)}</option>`).join(""))}</select>`)}
        ${field(t("society"), html`<select name="society">${options(["femenil", "varonil", "juvenil", "infantil"].map((s) => [s, socLabel(s)]), state.society, t("allSocieties"))}</select>`)}
        ${field(t("search"), html`<input name="q" type="search" placeholder="${t("searchPh")}" value="${state.q}">`)}
      </form></section>
    <section class="card glass" id="sum" hidden></section>
    <section class="card glass"><p class="muted small" id="count" style="margin-top:0"></p><div class="table-wrap" id="tbl"></div></section>`);
  const fm = $("#f", view);
  fm.addEventListener("submit", (e) => e.preventDefault());
  let rows = [];
  const kind = () => (scopes.find((s) => s.id === state.org) || {}).kind;
  const paint = () => {
    const q = state.q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const list = rows.filter((r) => !q || (r.first_name + " " + r.last_name).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q));
    $("#count", view).textContent = t("nPeople", { n: list.length });
    const many = new Set(list.map((r) => r.church_id)).size > 1;
    setHTML($("#tbl", view), list.length ? html`<table><thead><tr><th>${t("name")}</th>${many ? html`<th>${t("church")}</th>` : ""}<th>${t("ageCol")}</th><th>${t("society")}</th><th>${t("position")}</th><th>${t("baptism")}</th><th>${t("phone")}</th></tr></thead>
      <tbody>${list.map((r) => html`<tr class="clickable" data-id="${r.id}" tabindex="0"><td><strong>${r.first_name} ${r.last_name}</strong>${r.status !== "active" ? html` <span class="badge muted">${t("st_" + r.status)}</span>` : ""}</td>
        ${many ? html`<td>${r.church_name}</td>` : ""}<td>${r.age ?? "—"}</td><td>${r.societies.map((s) => s.subtype ? socLabel(s.subtype) : s.name).join(", ") || "—"}</td>
        <td>${r.positions.map(posLabel).join(", ") || "—"}</td><td>${r.baptism_date ? fmtDate(r.baptism_date) : "—"}</td><td>${r.phone || "—"}</td></tr>`)}</tbody></table>` : empty(t("noMatches")));
    $$("tr[data-id]", view).forEach((tr) => { const open = () => openHistory(tr.dataset.id); tr.addEventListener("click", open); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); }); });
  };
  const load = async () => {
    const k = kind();
    const [list, sum] = await Promise.all([api.members(state.org, state.society), ["zone", "national", "international"].includes(k) ? api.levelSummary(state.org) : null]);
    rows = list;
    const box = $("#sum", view);
    box.hidden = !sum;
    if (sum) {
      const tot = (f) => sum.reduce((a, r) => a + (r[f] || 0), 0);
      setHTML(box, html`<h2>${t("summaryTitle")}</h2><div class="table-wrap"><table class="sum-table"><thead><tr><th>${t("church")}</th><th>${t("membersW")}</th><th>${socLabel("femenil")}</th><th>${socLabel("varonil")}</th><th>${socLabel("juvenil")}</th><th>${socLabel("infantil")}</th><th>${t("baptized")}</th><th>${t("presented")}</th></tr></thead>
        <tbody>${sum.map((r) => html`<tr><td>${r.church_name}${k !== "zone" ? html` <span class="muted small">· ${r.zone_name || ""}</span>` : ""}</td><td><strong>${r.members}</strong></td><td>${r.femenil}</td><td>${r.varonil}</td><td>${r.juvenil}</td><td>${r.infantil}</td><td>${r.baptized}</td><td>${r.presented}</td></tr>`)}
        <tr><td><strong>Total</strong></td><td><strong>${tot("members")}</strong></td><td>${tot("femenil")}</td><td>${tot("varonil")}</td><td>${tot("juvenil")}</td><td>${tot("infantil")}</td><td>${tot("baptized")}</td><td>${tot("presented")}</td></tr></tbody></table></div>`);
    }
    paint();
  };
  fm.addEventListener("change", (e) => { if (e.target.name === "q") return; state = { ...state, org: fm.org.value, society: fm.society.value }; load(); });
  fm.q.addEventListener("input", () => { state.q = fm.q.value; paint(); });
  await load();
}

async function openHistory(id) {
  const h = await api.personHistory(id);
  const row = (l, v) => html`<dt>${l}</dt><dd>${v}</dd>`;
  modal(h.name, html`<div class="stack">
    <dl class="dl">${row(t("church"), h.church)}${row(t("status"), t("st_" + h.status))}${row(t("birth"), dateVal(h.birth_date))}${row(t("joined"), dateVal(h.joined_date))}
      ${h.came_from ? row(t("cameFrom"), h.came_from) : ""}${row(t("baptism"), h.baptism_date ? fmtDate(h.baptism_date) + (h.baptism_place ? " · " + h.baptism_place : "") : t("notBaptized"))}
      ${h.presentation_date ? row(t("presentation"), fmtDate(h.presentation_date)) : ""}</dl>
    <h2 style="font-size:16px">${t("societiesHist")}</h2>
    ${h.societies.length ? html`<ul class="list">${h.societies.map((s) => html`<li><span>${s.name}</span><span class="muted small">${t("since", { d: fmtDate(s.since) })}</span></li>`)}</ul>` : html`<p class="muted">${t("noSocieties")}</p>`}
    <h2 style="font-size:16px">${t("positionsHist")}</h2>
    ${h.positions.length ? html`<ul class="list">${h.positions.map((p) => html`<li><span class="who"><strong>${posLabel(p)}</strong><small>${p.org}${p.end_reason ? " · " + p.end_reason : ""}</small></span>
      <span class="badge ${p.end ? "muted" : "ok"}">${fmtDate(p.start)} – ${p.end ? fmtDate(p.end) : t("current")}</span></li>`)}</ul>` : html`<p class="muted">${val(null)}</p>`}
  </div>`, { wide: true });
}
