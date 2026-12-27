// Cultos › Pedir a Obrero: a church asks its zone for a preacher (in a country without zone officers, the national
// administration). The zone picks a free obrero; he accepts or declines in the Obreros app. If he declines, the
// request opens again for another one.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { today, fmtDay, fmtTime } from "../dates.js";
import { TYPES } from "./services.js";
import { askReason } from "./corr-common.js";
import { RANKS, rankLabel, scopeOf, scopePicker } from "./ob-common.js";

const TONE = { open: "warn", declined: "bad", waiting: "info", confirmed: "ok", rejected: "bad", cancelled: "" };

export async function render(view, app) {
  const at = location.hash;
  const [rows, roles] = await Promise.all([api.preacherRequests(scopeOf(app)), api.requestRoles(scopeOf(app)).catch(() => [])]);
  rows.forEach((r) => { r.role = (roles.find((x) => x.id === r.id) || {}).role || "predicador"; });
  if (location.hash !== at) return;
  const editable = app.churches().filter((c) => app.canEdit(c.id));
  const live = rows.filter((r) => ["open", "declined", "waiting", "confirmed"].includes(r.status) && r.service_date >= today()), past = rows.filter((r) => !live.includes(r));
  const item = (r) => html`<li data-id="${r.id}"><span class="mt-date" aria-hidden="true"><strong>${Number(r.service_date.slice(8, 10))}</strong><small>${fmtDay(r.service_date, { month: "short" })}</small></span>
    <span class="who grow"><strong>${r.church}</strong><small>${fmtDay(r.service_date, { weekday: "long", day: "numeric", month: "long" })}${r.service_time ? " · " + fmtTime(r.service_time) : ""} · ${t("st2_" + r.service_type)}</small><small>${t("askedPart")} <strong>${t("role_" + r.role)}</strong></small>
      ${r.min_rank ? html`<small class="muted">${t("aoMinShort", { rank: rankLabel(r.min_rank) })}</small>` : ""}${r.note ? html`<small class="muted">${r.note}</small>` : ""}
      ${r.preacher && ["waiting", "confirmed"].includes(r.status) ? html`<small>${t("role_" + r.role)}: <strong>${r.preacher}</strong> · ${r.preacher_church}</small>` : ""}
      ${r.status === "declined" ? html`<small>${t("aoCouldNot", { name: r.preacher })}${r.answer_note ? ": " + r.answer_note : ""}</small>` : ""}
      ${["rejected", "cancelled"].includes(r.status) && r.decision_note ? html`<small>${r.decision_note}</small>` : ""}
      ${["open", "declined"].includes(r.status) && !r.can_decide ? html`<small class="muted">${t("aoWaitingFor", { org: r.approver || "" })}</small>` : ""}</span>
    <span class="row wrap"><span class="badge ${TONE[r.status]}">${t("ao_" + r.status)}</span>
      ${r.can_cancel ? html`<button type="button" class="ghost" data-cancel>${t("cancelWord")}</button>` : ""}
      ${r.can_decide ? html`<button type="button" class="ghost danger-text" data-no>${t("aoCannot")}</button><button type="button" class="primary" data-pick>${t("aoPick")}</button>` : ""}</span></li>`;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between wrap">${scopePicker(app, () => render(view, app))}${editable.length ? html`<button type="button" class="primary" id="ao-new">+ ${t("sAskObrero")}</button>` : ""}</div>
    <p class="muted small">${t("aoHelp")}</p>
    ${live.length ? html`<ul class="list">${live.map(item)}</ul>` : empty(t("aoNone"))}
    ${past.length ? html`<details><summary>${t("aoPast", { n: past.length })}</summary><ul class="list">${past.map(item)}</ul></details>` : ""}</section>`);
  const again = () => render(view, app), find = (b) => rows.find((r) => r.id === b.closest("li").dataset.id);
  const nb = $("#ao-new", view); if (nb) nb.addEventListener("click", () => askForm(app, editable, again));
  $$("[data-cancel]", view).forEach((b) => b.addEventListener("click", () => askReason(t("aoCancel"), t("aoCancel"), (why) => api.preacherRequestCancel(find(b).id, why), again)));
  $$("[data-no]", view).forEach((b) => b.addEventListener("click", () => askReason(t("aoCannot"), t("aoCannot"), (why) => api.preacherRequestReject(find(b).id, why), again)));
  $$("[data-pick]", view).forEach((b) => b.addEventListener("click", () => pick(find(b), again)));
}

function askForm(app, editable, done) {
  const church = editable.some((c) => c.id === app.churchId) ? app.churchId : editable[0].id;
  const m = modal(t("sAskObrero"), html`<form id="ao-f" class="stack" novalidate>
    ${editable.length > 1 ? field(t("churchWord"), html`<select name="church">${options(editable.map((c) => [c.id, c.name]), church)}</select>`) : ""}
    <div class="grid2">${field(t("date") + " *", html`<input type="date" name="date" required min="${today()}">`)}${field(t("time"), html`<input type="time" name="time">`)}</div>
    <div class="grid2">${field(t("serviceType"), html`<select name="type">${options(TYPES.map((k) => [k, t("st2_" + k)]), "sabado")}</select>`)}${field(t("roleWord"), html`<select name="role">${options(["predicador", "superintendente"].map((k) => [k, t("role_" + k)]), "predicador")}</select>`)}</div>
    ${field(t("aoMin"), html`<select name="rank">${options(RANKS.map((r) => [r, rankLabel(r)]), "", t("aoAny"))}</select>`)}
    ${field(t("notes"), html`<textarea name="note" rows="2" maxlength="500" placeholder="${t("preachNotePh")}"></textarea>`)}
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("sendRequest")}</button></div></form>`);
  const f = $("#ao-f", m.el), err = $("#err", m.el);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true; if (!f.reportValidity()) return;
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.preacherRequestCreate({ church_id: f.church ? f.church.value : church, service_date: f.date.value, service_time: f.time.value, service_type: f.type.value, role: f.role.value, min_rank: f.rank.value, note: f.note.value.trim() });
      m.close(); toast(t("aoAsked")); done(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

async function pick(r, done) {
  let list; try { list = await api.preacherRequestCandidates(r.id); } catch (x) { return toast(friendlyError(x, t), "bad"); }
  const m = modal(t("aoPick"), html`<div class="stack"><p><strong>${r.church}</strong> · ${fmtDay(r.service_date, { weekday: "long", day: "numeric", month: "long" })}${r.service_time ? " · " + fmtTime(r.service_time) : ""}</p>
    <div class="grid2">${field(t("search"), html`<input type="search" id="ao-q" placeholder="${t("name")}">`)}
      ${field(t("obScope"), html`<select id="ao-near">${options([[0, t("aoZone")], [1, t("aoCountry")], [2, t("allCountries")]], list.some((c) => c.near === 0) ? 0 : list.some((c) => c.near === 1) ? 1 : 2)}</select>`)}</div>
    <p class="error-box" id="err" role="alert" hidden></p><ul class="list" id="ao-list"></ul></div>`, { wide: true });
  const box = $("#ao-list", m.el), err = $("#err", m.el), plainText = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const draw = () => {
    const q = plainText($("#ao-q", m.el).value), near = Number($("#ao-near", m.el).value);
    const show = list.filter((c) => c.near <= near && plainText(`${c.name} ${c.church}`).includes(q)).sort((a, b) => (!!a.busy || a.away) - (!!b.busy || b.away) || a.near - b.near || a.name.localeCompare(b.name));
    setHTML(box, show.length ? html`${show.map((c) => html`<li><span class="who grow"><strong>${c.name}</strong><small>${rankLabel(c.rank)} · ${c.church}${c.near ? " · " + (c.zone || "") : ""}${c.near > 1 ? " · " + (c.country || "") : ""}</small>
      <small class="muted">${c.busy ? t("busyAt", { c: c.busy }) : c.away ? t("awayThatDay") : t("aoUpcoming", { n: c.upcoming })}</small></span>
      <button type="button" class="primary" data-p="${c.person_id}" ${c.busy || c.away ? "disabled" : ""}>${t("aoAsk")}</button></li>`)}` : html`<li>${t("aoNobody")}</li>`);
    $$("[data-p]", box).forEach((b) => b.addEventListener("click", async () => { b.disabled = true; err.hidden = true;
      try { await api.preacherRequestAssign(r.id, b.dataset.p); m.close(); toast(t("aoSent")); done(); } catch (x) { b.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; } }));
  };
  $("#ao-q", m.el).addEventListener("input", draw); $("#ao-near", m.el).addEventListener("change", draw); draw();
}
