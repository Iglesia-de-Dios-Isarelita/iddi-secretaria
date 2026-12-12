// Correspondencia › Pedido de Literatura: a church orders from the catalogue of its zone, country or the
// international office; the supplier prepares and sends it; the church marks it received.
import { t } from "../i18n.js";
import { html, setHTML, $, $$, friendlyError, money } from "../util.js";
import { field, options, empty, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";
import { exportButtons, wireExport } from "../lists.js";
import { publishOrgs, askReason } from "./corr-common.js";

const STEPS = ["enviado", "preparando", "despachado", "recibido"];
let tab = null, supplier = null;
const when = (ts) => fmtDay(ts.slice(0, 10), { day: "numeric", month: "short", year: "numeric" });

export async function render(view, app) {
  const at = location.hash; // a re-render started before the person moved on must not replace the new screen
  const pubs = publishOrgs(app), churchId = app.churchId;
  if (!tab) tab = churchId ? "church" : "supplier";
  if (tab !== "church" && !pubs.length) tab = "church";
  if (!supplier || !pubs.some((o) => o.id === supplier)) supplier = pubs[0] ? pubs[0].id : null;
  setHTML(view, html`<div class="center-screen small"><div class="spinner" aria-hidden="true"></div></div>`);
  const tabs = pubs.length ? html`<nav class="seg" aria-label="${t("sLiterature")}">${[["church", t("myOrders")], ["supplier", t("ordersReceived")], ["catalog", t("catalogWord")]].map(([k, l]) =>
    html`<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`)}</nav>` : "";
  const after = () => render(view, app);
  if (tab === "church") {
    if (!churchId) { setHTML(view, html`<section class="card glass stack">${tabs}${empty(t("chooseChurchFirst"))}</section>`); return wire(view, app); }
    const [orders, items] = await Promise.all([api.literatureOrders(churchId, "church"), api.literatureItems(churchId)]);
    if (location.hash !== at) return;
    const canOrder = app.canEdit(churchId);
    setHTML(view, html`<section class="card glass stack">
      <div class="row between">${tabs || html`<p class="muted" style="margin:0">${t("literatureHelp")}</p>`}<span class="row">${exportButtons()}${canOrder ? html`<button type="button" class="primary" id="new">+ ${t("newOrder")}</button>` : ""}</span></div>
      ${orders.length ? orderList(orders, "church") : empty(t("noOrders"))}</section>`);
    wire(view, app);
    if (canOrder) $("#new", view).addEventListener("click", () => orderForm(app, churchId, items, after));
    wireOrders(view, orders, after);
    wireExport(view, () => exportOrders(orders, app.churchLabel(churchId)));
    return;
  }
  const supSel = pubs.length > 1 ? html`<label class="sr-only" for="sup">${t("supplierWord")}</label><select id="sup">${options(pubs.map((o) => [o.id, o.name]), supplier)}</select>` : "";
  if (tab === "supplier") {
    const orders = await api.literatureOrders(supplier, "supplier");
    if (location.hash !== at) return;
    const open = orders.filter((o) => ["enviado", "preparando"].includes(o.status)).length;
    setHTML(view, html`<section class="card glass stack">
      <div class="row between">${tabs}<span class="row">${supSel}${exportButtons()}</span></div>
      ${open ? html`<p class="note">${t("ordersOpen", { n: open })}</p>` : ""}
      ${orders.length ? orderList(orders, "supplier") : empty(t("noOrdersReceived"))}</section>`);
    wire(view, app); wireOrders(view, orders, after);
    wireExport(view, () => exportOrders(orders, app.orgName(supplier)));
    return;
  }
  const items = (await api.literatureItems(supplier)).filter((i) => i.organization_id === supplier);
  if (location.hash !== at) return;
  setHTML(view, html`<section class="card glass stack">
    <div class="row between">${tabs}<span class="row">${supSel}${exportButtons()}<button type="button" class="primary" id="new-item">+ ${t("newItem")}</button></span></div>
    <p class="muted small">${t("catalogHelp")}</p>
    ${items.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("itemName")}</th><th>${t("codeWord")}</th><th>${t("languageWord")}</th><th class="num">${t("priceWord")}</th><th>${t("statusWord")}</th></tr></thead>
      <tbody>${items.map((i) => html`<tr class="click" data-item="${i.id}" tabindex="0"><td>${i.name}</td><td>${i.code || ""}</td><td>${t("lang_" + i.lang)}</td><td class="num">${i.price != null ? money(i.price) : "—"}</td><td>${i.active ? html`<span class="badge ok">${t("offered")}</span>` : html`<span class="badge">${t("notOffered")}</span>`}</td></tr>`)}</tbody></table></div>` : empty(t("noItems"))}</section>`);
  wire(view, app);
  $("#new-item", view).addEventListener("click", () => itemForm(supplier, {}, after));
  $$("[data-item]", view).forEach((tr) => tr.addEventListener("click", () => itemForm(supplier, items.find((i) => i.id === tr.dataset.item), after)));
  wireExport(view, () => ({ title: t("catalogWord"), subtitle: app.orgName(supplier), columns: [t("itemName"), t("codeWord"), t("priceWord")], rows: items.map((i) => [i.name, i.code || "", i.price ?? ""]) }));
}

function wire(view, app) {
  $$("[data-tab]", view).forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; render(view, app); }));
  const s = $("#sup", view); if (s) s.addEventListener("change", () => { supplier = s.value; render(view, app); });
}

function orderList(orders, side) {
  return html`<ul class="list">${orders.map((o) => html`<li data-order="${o.id}">
    <span class="who grow"><strong><span class="num-tag">${o.number}</span> ${side === "church" ? o.supplier : o.church}</strong>
      <small>${when(o.created_at)}${o.created_name ? " · " + o.created_name : ""} · ${(o.lines || []).map((l) => `${l.quantity} × ${l.name}`).join(", ")}${o.total ? " · " + money(o.total) : ""}</small>
      ${o.notes ? html`<small class="muted">${t("notes")}: ${o.notes}</small>` : ""}${o.supplier_note ? html`<small class="muted">${t("supplierNote")}: ${o.supplier_note}</small>` : ""}
      ${o.status !== "cancelado" ? html`<ol class="steps" aria-label="${t("statusWord")}">${STEPS.map((s, i) => html`<li class="${STEPS.indexOf(o.status) >= i ? "done" : ""}">${t("ost_" + s)}</li>`)}</ol>` : ""}</span>
    <span class="row">${o.status === "cancelado" ? html`<span class="badge">${t("ost_cancelado")}</span>` : ""}
      ${side === "supplier" && o.can_supply && o.status === "enviado" ? html`<button type="button" class="soft" data-st="preparando">${t("markPreparing")}</button>` : ""}
      ${side === "supplier" && o.can_supply && ["enviado", "preparando"].includes(o.status) ? html`<button type="button" class="primary" data-st="despachado">${t("markSent")}</button>` : ""}
      ${side === "church" && o.can_receive && o.status === "despachado" ? html`<button type="button" class="primary" data-st="recibido">✓ ${t("markReceived")}</button>` : ""}
      ${(side === "supplier" && o.can_supply && !["recibido", "cancelado", "despachado"].includes(o.status)) || (side === "church" && o.can_receive && o.status === "enviado") ? html`<button type="button" class="ghost danger-text" data-st="cancelado">${t("cancelOrder")}</button>` : ""}</span></li>`)}</ul>`;
}

function wireOrders(view, orders, after) {
  $$("[data-st]", view).forEach((b) => b.addEventListener("click", async () => {
    const id = b.closest("[data-order]").dataset.order, st = b.dataset.st;
    if (st === "cancelado") return askReason(t("cancelOrder"), t("cancelOrder"), (why) => api.literatureOrderStatus(id, st, why), after);
    if (st === "despachado") {
      const d = modal(t("markSent"), html`<form id="sf" class="stack">${field(t("supplierNote"), html`<input name="note" maxlength="300" placeholder="${t("sentNotePh")}">`)}
        <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("markSent")}</button></div></form>`);
      return $("#sf", d.el).addEventListener("submit", async (e) => { e.preventDefault(); try { await api.literatureOrderStatus(id, st, e.target.note.value.trim()); d.close(); toast(t("saved")); after(); } catch (x) { toast(friendlyError(x, t), "error"); } });
    }
    b.disabled = true;
    try { await api.literatureOrderStatus(id, st, null); toast(t("saved")); after(); } catch (x) { b.disabled = false; toast(friendlyError(x, t), "error"); }
  }));
}

const exportOrders = (orders, subtitle) => ({ title: t("sLiterature"), subtitle, columns: [t("docNumber"), t("churchWord"), t("supplierWord"), t("date"), t("itemsWord"), t("total"), t("statusWord")],
  rows: orders.map((o) => [o.number, o.church, o.supplier, o.created_at.slice(0, 10), (o.lines || []).map((l) => `${l.quantity} × ${l.name}`).join("; "), o.total ?? "", t("ost_" + o.status)]) });

function orderForm(app, churchId, items, onDone) {
  const offered = items.filter((i) => i.active);
  const sups = [...new Map(offered.map((i) => [i.organization_id, i.org_name])).entries()];
  const ancestors = []; let o = app.byId.get(app.byId.get(churchId)?.parent_id); while (o) { ancestors.push([o.id, o.name]); o = app.byId.get(o.parent_id); }
  const choices = sups.length ? sups : ancestors;
  const m = modal(t("newOrder"), html`<form id="of" class="stack" novalidate>
    ${field(t("orderFrom") + " *", html`<select name="supplier_id" required>${options(choices, choices[0] && choices[0][0])}</select>`)}
    <div id="lines" class="stack"></div>
    <button type="button" class="soft" id="add">+ ${t("otherItem")}</button>
    ${field(t("notes"), html`<textarea name="notes" rows="2" maxlength="2000" placeholder="${t("orderNotesPh")}"></textarea>`)}
    <p class="muted small" id="tot"></p>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("sendOrder")}</button></div></form>`, { wide: true });
  const f = $("#of", m.el), box = $("#lines", m.el);
  const total = () => { let s = 0; $$("[data-price]", box).forEach((i) => { s += (+i.value || 0) * +i.dataset.price; }); $("#tot", m.el).textContent = s ? t("estimatedTotal", { v: money(s) }) : ""; };
  const draw = () => {
    const mine = offered.filter((i) => i.organization_id === f.supplier_id.value);
    box.innerHTML = mine.length ? html`<div class="table-wrap"><table><thead><tr><th>${t("itemName")}</th><th class="num">${t("priceWord")}</th><th class="num">${t("quantityWord")}</th></tr></thead><tbody>
      ${mine.map((i) => html`<tr><td>${i.name}${i.code ? html` <small class="muted">${i.code}</small>` : ""}</td><td class="num">${i.price != null ? money(i.price) : "—"}</td>
        <td class="num"><input type="number" class="qty" min="0" max="10000" step="1" inputmode="numeric" value="0" data-item="${i.id}" ${i.price != null ? html`data-price="${i.price}"` : ""} aria-label="${t("quantityWord")} · ${i.name}"></td></tr>`)}</tbody></table></div>`.s
      : html`<p class="muted small">${t("noCatalogYet")}</p>`.s;
    $$("input.qty", box).forEach((i) => i.addEventListener("input", total)); total();
  };
  draw(); f.supplier_id.addEventListener("change", draw);
  $("#add", m.el).addEventListener("click", () => { const row = document.createElement("div"); row.className = "cite-row free-line";
    row.innerHTML = html`${field(t("itemName"), html`<input name="fname" maxlength="160">`)}${field(t("quantityWord"), html`<input type="number" name="fqty" min="1" max="10000" value="1" inputmode="numeric">`)}`.s; box.append(row); row.querySelector("input").focus(); });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); const err = $("#err", m.el); err.hidden = true;
    const lines = [...$$("input.qty", box).filter((i) => +i.value > 0).map((i) => ({ item_id: i.dataset.item, quantity: +i.value })),
      ...$$(".free-line", box).map((r) => ({ name: r.querySelector("[name=fname]").value.trim(), quantity: +r.querySelector("[name=fqty]").value })).filter((l) => l.name && l.quantity > 0)];
    if (!lines.length) { err.textContent = t("errNoItems"); err.hidden = false; return; }
    const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.literatureOrderSave({ church_id: churchId, supplier_id: f.supplier_id.value, notes: f.notes.value.trim(), lines }); m.close(); toast(t("orderSent")); onDone(); }
    catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}

function itemForm(org, i, onDone) {
  const m = modal(i.id ? t("editItem") : t("newItem"), html`<form id="if" class="stack" novalidate>
    ${field(t("itemName") + " *", html`<input name="name" required maxlength="160" value="${i.name || ""}" placeholder="${t("itemNamePh")}">`)}
    <div class="grid2">${field(t("codeWord"), html`<input name="code" maxlength="40" value="${i.code || ""}">`)}${field(t("priceWord"), html`<input type="number" name="price" min="0" step="0.01" value="${i.price ?? ""}" inputmode="decimal">`, t("priceHint"))}</div>
    <div class="grid2">${field(t("languageWord"), html`<select name="lang">${options([["es", t("lang_es")], ["en", t("lang_en")], ["ambos", t("lang_ambos")]], i.lang || "es")}</select>`)}
      <label class="check-inline"><input type="checkbox" name="active" ${i.active === false ? "" : "checked"}> ${t("offered")}</label></div>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div></form>`);
  const f = $("#if", m.el);
  f.addEventListener("submit", async (e) => { e.preventDefault(); if (!f.reportValidity()) return; const btn = $("[type=submit]", f); btn.disabled = true;
    try { await api.literatureItemSave({ id: i.id || null, organization_id: org, name: f.name.value.trim(), code: f.code.value.trim(), price: f.price.value, lang: f.lang.value, active: f.active.checked }); m.close(); toast(t("saved")); onDone(); }
    catch (x) { btn.disabled = false; $("#err", m.el).textContent = friendlyError(x, t); $("#err", m.el).hidden = false; } });
}
