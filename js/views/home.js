// Inicio: what needs attention for the chosen church (or the person's society).
import { t } from "../i18n.js";
import { html, setHTML, fmtDateTime } from "../util.js";
import { empty } from "../ui.js";
import * as api from "../api.js";

export async function render(view, app) {
  const churchId = app.churchId;
  if (!churchId) {
    const soc = app.societyOrgs()[0];
    const rows = soc ? await api.peopleIn(soc) : [];
    return setHTML(view, html`<section class="grid kpis"><div class="kpi glass"><span>${app.orgName(soc)}</span><strong>${rows.length}</strong><small>${t("membersWord")}</small></div></section>
      <p class="note">${t("societyHomeNote")}</p>`);
  }
  const [people, held, sugg, notes] = await Promise.all([api.people(churchId), api.directory(null, churchId), api.suggestions(), api.notifications()]);
  const active = people.filter((p) => p.status === "active");
  const youth = app.societiesOf(churchId).find((s) => s.subtype === "juvenil");
  const mem = youth ? await api.memberships(active.map((p) => p.id)) : [];
  const youthN = youth ? mem.filter((m) => m.organization_id === youth.id).length : 0;
  const needed = [["encargado", churchId], ["suplente", churchId], ["secretario", churchId], ["tesorero", churchId],
    ...app.societiesOf(churchId).flatMap((s) => [["lider", s.id], ["secretario", s.id]])];
  const vacant = needed.filter(([title, org]) => !held.some((h) => h.organization_id === org && h.title === title));
  const mySugg = sugg.filter((s) => s.church_id === churchId);
  setHTML(view, html`
    <section class="grid kpis">
      <a class="kpi glass" href="#/personas/miembros" style="text-decoration:none;color:inherit"><span>${t("membersWord")}</span><strong>${active.length}</strong><small>${t("activeWord")}</small></a>
      <a class="kpi glass" href="#/personas/sociedades" style="text-decoration:none;color:inherit"><span>${t("youthWord")}</span><strong>${youthN}</strong><small>Sociedad Juvenil</small></a>
      <a class="kpi glass" href="#/personas/directiva" style="text-decoration:none;color:inherit"><span>${t("positionsFilled")}</span><strong>${needed.length - vacant.length}/${needed.length}</strong><small>${vacant.length ? t("vacantN", { n: vacant.length }) : t("allFilled")}</small></a>
      <div class="kpi glass"><span>${t("noticesWord")}</span><strong>${notes.length}</strong><small>${t("recent")}</small></div>
    </section>
    <section class="two">
      <div class="card glass"><h2>${t("needsAttention")}</h2>
        ${vacant.length || mySugg.length ? html`<ul class="list">
          ${vacant.slice(0, 6).map(([title, org]) => html`<li><span class="who"><strong>${t("vacantPos", { pos: t("pos_" + title) })}</strong><small>${app.orgName(org)}</small></span><a class="btn soft" href="#/personas/directiva">${t("assign")}</a></li>`)}
          ${mySugg.map((s) => html`<li><span class="who"><strong>${s.person_name} · ${s.age}</strong><small>${s.reason}</small></span><a class="btn soft" href="#/personas/miembros">${t("review")}</a></li>`)}
        </ul>` : empty(t("allGood"))}</div>
      <div class="card glass"><h2>${t("noticesWord")}</h2>
        ${notes.length ? html`<ul class="list">${notes.map((n) => html`<li><span class="who"><strong>${n.title}</strong><small>${n.body || ""}</small></span><span class="muted small">${fmtDateTime(n.created_at)}</span></li>`)}</ul>` : empty(t("noNotices"))}</div>
    </section>`);
}
