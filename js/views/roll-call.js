// Pase de lista at the end of a service: the group's people (a society's members, or the whole church) with the most
// regular first, plus visitors — a returning visitor is found by name, a new one is added in a few fields. Saving
// creates the follow-ups: each new visitor goes to the society that fits their age and sex, and members who missed
// the last three roll calls of their group go to their society and the Encargado local.
import { t } from "../i18n.js";
import { html, $, $$, friendlyError } from "../util.js";
import { field, options, modal, toast } from "../ui.js";
import * as api from "../api.js";
import { fmtDay } from "../dates.js";

export async function openRoll(app, svc, onDone) {
  let data;
  try { data = await api.serviceRollGet(svc.id); } catch (x) { return toast(friendlyError(x, t), "error"); }
  const ro = !data.can_edit;
  const visitors = data.visitors.map((v) => ({ id: v.id, name: v.name, age: v.age, visits: v.visits }));
  const m = modal(t("rollOf", { d: fmtDay(svc.service_date, { weekday: "long", day: "numeric", month: "long" }) }) + (svc.society ? " · " + svc.society : ""), html`<form id="rf" class="stack" novalidate>
    <div class="row between wrap"><input type="search" id="rq" class="grow" placeholder="${t("searchName")}" aria-label="${t("searchName")}">
      ${ro ? "" : html`<span class="row"><button type="button" class="ghost" id="all">${t("markAll")}</button><button type="button" class="ghost" id="none">${t("markNone")}</button></span>`}</div>
    <p class="muted small" id="cnt"></p>
    <div class="check-list" id="plist">${data.people.map((p) => html`<label class="check-row" data-name="${p.name.toLowerCase()}"><input type="checkbox" name="pp" value="${p.id}" ${p.present ? "checked" : ""} ${ro ? "disabled" : ""}><span>${p.name}</span><small class="muted">${p.times ? t("timesIn90", { n: p.times }) : ""}</small></label>`)}</div>
    <fieldset class="plain stack"><legend class="field-label">${t("visitorsWord")}</legend>
      <ul class="list" id="vlist"></ul>
      ${ro ? "" : html`<div class="row wrap"><input type="search" id="vq" class="grow" placeholder="${t("findVisitor")}" aria-label="${t("findVisitor")}"><button type="button" class="soft" id="vnew">+ ${t("newVisitor")}</button></div>
      <ul class="list" id="vfound"></ul>
      <div id="vform" class="card-inset stack" hidden>
        <div class="grid2">${field(t("firstName") + " *", html`<input name="v_first" maxlength="80" autocomplete="off">`)}${field(t("lastName"), html`<input name="v_last" maxlength="80" autocomplete="off">`)}</div>
        <div class="grid2">${field(t("ageApprox"), html`<input type="number" name="v_age" min="0" max="120" inputmode="numeric">`, t("ageApproxHint"))}
          ${field(t("sex"), html`<select name="v_sex">${options([["F", t("female")], ["M", t("male")]], "", t("choose"))}</select>`)}</div>
        <div class="grid2">${field(t("phone"), html`<input type="tel" name="v_phone" maxlength="40" autocomplete="off">`)}${field(t("invitedBy"), html`<input name="v_inv" maxlength="120">`)}</div>
        <div class="row end"><button type="button" class="ghost" id="vcancel">${t("cancel")}</button><button type="button" class="primary" id="vadd">${t("addVisitor")}</button></div>
      </div>`}
    </fieldset>
    <p class="error-box" id="err" role="alert" hidden></p>
    <div class="row end"><button type="button" class="ghost" data-close>${ro ? t("close") : t("cancel")}</button>${ro ? "" : html`<button type="submit" class="primary">${t("saveRoll")}</button>`}</div></form>`, { wide: true });
  const f = $("#rf", m.el);
  const count = () => { $("#cnt", m.el).textContent = t("presentOf", { n: $$("[name=pp]:checked", f).length, of: data.people.length }) + " · " + t("visitorsN", { n: visitors.length }); };
  const drawV = () => { const ul = $("#vlist", m.el); ul.innerHTML = visitors.length ? visitors.map((v, i) => html`<li><span class="who"><strong>${v.name}</strong><small>${[v.age != null ? t("yearsN", { n: v.age }) : "", v.id ? t("visitN", { n: (v.visits || 1) }) : t("firstVisit")].filter(Boolean).join(" · ")}</small></span>${ro ? "" : html`<button type="button" class="ghost" data-vrm="${i}" aria-label="${t("remove")}">×</button>`}</li>`).join("") : html`<li class="muted small">${t("noVisitorsYet")}</li>`.s;
    $$("[data-vrm]", m.el).forEach((b) => b.addEventListener("click", () => { visitors.splice(+b.dataset.vrm, 1); drawV(); count(); })); };
  drawV(); count();
  f.addEventListener("change", count);
  $("#rq", m.el).addEventListener("input", (e) => { const q = e.target.value.trim().toLowerCase(); $$("[data-name]", m.el).forEach((l) => { l.hidden = !!q && !l.dataset.name.includes(q); }); });
  if (!ro) {
    $("#all", m.el).addEventListener("click", () => { $$("[name=pp]", f).forEach((c) => { if (!c.closest("label").hidden) c.checked = true; }); count(); });
    $("#none", m.el).addEventListener("click", () => { $$("[name=pp]", f).forEach((c) => { c.checked = false; }); count(); });
    let timer;
    $("#vq", m.el).addEventListener("input", (e) => { clearTimeout(timer); const q = e.target.value.trim(); timer = setTimeout(async () => {
      const found = q.length >= 2 ? await api.visitorsSearch(svc.church_id, q).catch(() => []) : [];
      const ul = $("#vfound", m.el);
      ul.innerHTML = found.filter((v) => !visitors.some((x) => x.id === v.id)).map((v) => html`<li><span class="who"><strong>${v.name}</strong><small>${t("visitN", { n: v.visits })} · ${fmtDay(v.last_seen)}</small></span><button type="button" class="soft" data-vadd="${v.id}">${t("addWord")}</button></li>`).join("");
      $$("[data-vadd]", ul).forEach((b) => b.addEventListener("click", () => { const v = found.find((x) => x.id === b.dataset.vadd); visitors.push({ id: v.id, name: v.name, age: v.age, visits: v.visits + 1 }); ul.innerHTML = ""; $("#vq", m.el).value = ""; drawV(); count(); }));
    }, 300); });
    const vf = $("#vform", m.el);
    $("#vnew", m.el).addEventListener("click", () => { vf.hidden = false; f.v_first.focus(); });
    $("#vcancel", m.el).addEventListener("click", () => { vf.hidden = true; });
    $("#vadd", m.el).addEventListener("click", () => {
      if (!f.v_first.value.trim()) { f.v_first.focus(); return; }
      visitors.push({ first_name: f.v_first.value.trim(), last_name: f.v_last.value.trim(), age: f.v_age.value, sex: f.v_sex.value, phone: f.v_phone.value.trim(), invited_by: f.v_inv.value.trim(),
        name: [f.v_first.value.trim(), f.v_last.value.trim()].filter(Boolean).join(" "), age_n: f.v_age.value });
      ["v_first", "v_last", "v_age", "v_phone", "v_inv"].forEach((k) => { f[k].value = ""; }); f.v_sex.value = ""; vf.hidden = true; drawV(); count();
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); const btn = $("[type=submit]", f); btn.disabled = true;
      try {
        const res = await api.serviceRollSave(svc.id, $$("[name=pp]:checked", f).map((c) => c.value),
          visitors.map((v) => v.id ? { id: v.id } : { first_name: v.first_name, last_name: v.last_name, age: v.age, sex: v.sex, phone: v.phone, invited_by: v.invited_by }));
        m.close(); toast(t("rollSaved", { n: res.present, v: res.new_visitors, f: res.followups })); onDone();
      } catch (x) { btn.disabled = false; $("#err", m.el).textContent = friendlyError(x, t); $("#err", m.el).hidden = false; }
    });
  }
}
