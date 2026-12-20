// Agenda: a week strip (tap a day), the coming preaching dates and the days he can't preach.
import { t, friendly, getLang } from "../i18n.js";
import { html, setHTML, $, $$, todayISO } from "../../../js/util.js";
import { modal, toast, empty } from "../../../js/ui.js";
import * as api from "../api.js";
import { preachCard, wirePreach, calSet } from "./home.js";
import { longDate, dateRange, iso } from "./common.js";

let picked = null;

export async function render(view, app) {
  await app.reload();
  const me = app.me, list = me.preaching || [], away = me.unavailable || [];
  const cal = await calSet();
  const start = new Date(); start.setDate(start.getDate() - start.getDay());
  const days = [...Array(7)].map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return iso(d); });
  if (!picked || !days.includes(picked)) picked = todayISO();
  const wd = new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { weekday: "short" });
  const onDay = list.filter((a) => a.service_date === picked);
  const isAway = (d) => away.some((u) => d >= u.from_date && d <= u.to_date);
  setHTML(view, html`
    <section class="card glass"><h2>${t("week")}</h2>
      <div class="week" role="group" aria-label="${t("week")}">${days.map((d) => html`<button type="button" class="day${d === picked ? " on" : ""}${isAway(d) ? " away" : ""}" data-day="${d}" aria-pressed="${d === picked}" aria-label="${longDate(d)}">
        <span>${(([w]) => w.toUpperCase())(wd.format(new Date(d + "T00:00:00")))}${wd.format(new Date(d + "T00:00:00")).slice(1)}</span><span class="n">${Number(d.slice(8))}</span><span class="dt${list.some((a) => a.service_date === d) ? "" : " none"}" aria-hidden="true"></span></button>`)}</div>
      <p class="lbl day-lbl">${longDate(picked)}</p>
      ${onDay.length ? html`<div class="stack">${onDay.map((a) => preachCard(a, { cal }))}</div>` : html`<p class="muted">${isAway(picked) ? t("addUnavailable") : t("nothingDay")}</p>`}
    </section>
    <section class="card glass"><h2>${t("upcoming")}</h2>
      ${list.length ? html`<div class="stack">${list.map((a) => preachCard(a, { cal }))}</div>` : empty(t("noPreaching"))}
      <p class="note">${t("calNote")}</p></section>
    <section class="card glass"><div class="row between"><h2>${t("unavailableDays")}</h2><button type="button" class="soft" id="add-away">${t("addUnavailable")}</button></div>
      ${away.length ? html`<ul class="list">${away.map((u) => html`<li><div><strong>${dateRange(u.from_date, u.to_date)}</strong>${u.note ? html`<small>${u.note}</small>` : ""}</div><button type="button" class="link-btn" data-rm="${u.id}">${t("remove")}</button></li>`)}</ul>` : empty(t("noUnavailable"))}
    </section>`);
  $$("[data-day]", view).forEach((b) => b.addEventListener("click", () => { picked = b.dataset.day; render(view, app); }));
  wirePreach(view, app, () => render(view, app));
  $$("[data-rm]", view).forEach((b) => b.addEventListener("click", async () => { try { await api.unavailableRemove(b.dataset.rm); toast(t("removedOk")); render(view, app); } catch (e) { toast(friendly(e), "bad"); } }));
  $("#add-away").addEventListener("click", () => {
    const m = modal(t("addUnavailable"), html`<form class="stack" id="away-form"><p class="muted">${t("unavailableHelp")}</p>
      <div class="two"><label class="field"><span class="field-label">${t("from")}</span><input type="date" name="from" required min="${todayISO()}" value="${picked >= todayISO() ? picked : todayISO()}"></label>
      <label class="field"><span class="field-label">${t("to")}</span><input type="date" name="to" required min="${todayISO()}" value="${picked >= todayISO() ? picked : todayISO()}"></label></div>
      <label class="field"><span class="field-label">${t("note")}</span><input name="note" maxlength="200"></label>
      <div class="row end"><button type="submit" class="primary">${t("save")}</button></div></form>`);
    $("#away-form", m.el).addEventListener("submit", async (e) => {
      e.preventDefault(); const f = e.target;
      try { await api.unavailableAdd(f.from.value, f.to.value, f.note.value); m.close(); toast(t("savedOk")); render(view, app); } catch (x) { toast(friendly(x), "bad"); }
    });
  });
}
