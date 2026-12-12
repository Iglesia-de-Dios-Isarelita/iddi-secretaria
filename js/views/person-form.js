// The member form: everything the Secretario local keeps about a person, in one dialog.
import { t } from "../i18n.js";
import { html, $, $$, friendlyError } from "../util.js";
import { modal, field, options, toast } from "../ui.js";
import { MAX_PHOTO_BYTES } from "../config.js";
import * as api from "../api.js";

const v = (x) => x ?? "";
export const age = (dob) => {
  if (!dob) return "";
  const d = new Date(dob + "T00:00:00"), n = new Date();
  return String(n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0));
};
export const initials = (p) => ((p.first_name || " ")[0] + (p.last_name || " ")[0]).toUpperCase();

export async function personForm(app, churchId, row, onDone) {
  const r = row ? await api.person(row.id) : { church_id: churchId, status: "active", preferred_language: "es" };
  const [families, mine] = await Promise.all([api.families(churchId), row ? api.memberships([row.id]) : []]);
  const inOrg = new Set(mine.map((m) => m.organization_id));
  const societies = app.societiesOf(churchId);
  const photoUrl = r.photo_path ? await api.photoUrl(r.photo_path).catch(() => "") : "";
  const sel = (name, items, cur, ph) => html`<select name="${name}">${options(items, cur, ph)}</select>`;
  const m = modal(row ? app.fullName(r) : t("newMember"), html`
    <form id="pf" novalidate>
      <p class="muted small">${t("requiredNote")}</p>
      <fieldset><legend>${t("fsPerson")}</legend><div class="form-grid">
        ${field(html`${t("firstName")} <span aria-hidden="true">*</span>`, html`<input name="first_name" required maxlength="60" autocomplete="off" value="${v(r.first_name)}">`)}
        ${field(html`${t("lastName")} <span aria-hidden="true">*</span>`, html`<input name="last_name" required maxlength="60" autocomplete="off" value="${v(r.last_name)}">`)}
        ${field(t("sex"), sel("sex", [["M", t("male")], ["F", t("female")]], r.sex, t("choose")))}
        ${field(t("birthDate"), html`<input type="date" name="birth_date" value="${v(r.birth_date)}">`, t("birthHint"))}
        ${field(t("phone"), html`<input type="tel" name="phone" autocomplete="off" value="${v(r.phone)}">`)}
        ${field(t("email"), html`<input type="email" name="email" autocomplete="off" value="${v(r.email)}">`, t("emailHint"))}
        ${field(t("address"), html`<input name="address" autocomplete="off" value="${v(r.address)}">`)}
        ${field(t("language"), sel("preferred_language", [["es", "Español"], ["en", "English"]], r.preferred_language))}
      </div></fieldset>
      <fieldset><legend>${t("fsFamily")}</legend><div class="form-grid">
        ${field(t("family"), sel("family_id", [...families.map((f) => [f.id, f.name]), ["__new", t("newFamily")]], r.family_id, t("noFamily")))}
        ${field(t("newFamilyName"), html`<input name="new_family" placeholder="${t("newFamilyPh")}" disabled>`)}
        ${field(t("familyRole"), sel("family_role", ["cabeza", "conyuge", "hijo", "hija", "padre", "madre", "otro"].map((k) => [k, t("fr_" + k)]), r.family_role, t("choose")))}
      </div></fieldset>
      <fieldset><legend>${t("fsSocieties")}</legend><div class="chips">
        ${societies.map((s) => html`<label class="chip"><input type="checkbox" name="soc" value="${s.id}"${inOrg.has(s.id) ? " checked" : ""}> ${s.name}</label>`)}
      </div></fieldset>
      <fieldset><legend>${t("fsChurch")}</legend><div class="form-grid">
        ${field(t("baptismDate"), html`<input type="date" name="baptism_date" value="${v(r.baptism_date)}">`)}
        ${field(t("baptismPlace"), html`<input name="baptism_place" value="${v(r.baptism_place)}">`)}
        ${field(t("presentationDate"), html`<input type="date" name="presentation_date" value="${v(r.presentation_date)}">`)}
        ${field(t("joinedDate"), html`<input type="date" name="joined_date" value="${v(r.joined_date)}">`)}
        ${field(t("cameFrom"), html`<input name="came_from" value="${v(r.came_from)}">`)}
        ${field(t("status"), sel("status", ["active", "inactive", "moved", "deceased"].map((k) => [k, t("st_" + k)]), r.status))}
      </div></fieldset>
      <fieldset><legend>${t("fsOther")}</legend><div class="form-grid">
        ${field(t("emergencyName"), html`<input name="emergency_name" value="${v(r.emergency_name)}">`)}
        ${field(t("emergencyPhone"), html`<input type="tel" name="emergency_phone" value="${v(r.emergency_phone)}">`)}
        ${field(t("abilities"), html`<input name="abilities" placeholder="${t("abilitiesPh")}" value="${v(r.abilities)}">`)}
      </div>
      ${field(t("adminNotes"), html`<textarea name="admin_notes" rows="2">${v(r.admin_notes)}</textarea>`, t("adminNotesHint"))}</fieldset>
      <fieldset><legend>${t("photo")}</legend>
        <p class="muted small fs-note">${t("photoAdminsOnly")}</p>
        <div class="photo-pick">
          <div class="photo-prev" id="ph-prev" aria-hidden="true">${photoUrl ? html`<img src="${photoUrl}" alt="">` : [r.first_name, r.last_name].map((x) => (x || "").trim()[0] || "").join("").toUpperCase() || "+"}</div>
          <div class="stack"><label class="field-label" for="ph-file">${photoUrl ? t("changePhoto") : t("choosePhoto")}</label>
            <input type="file" id="ph-file" name="photo" accept="image/jpeg,image/png,image/webp" aria-describedby="ph-hint">
            <small class="muted" id="ph-hint">${t("photoHint")}</small></div>
        </div>
        <label class="check consent-card"><input type="checkbox" name="consent"> <span>${t("photoConsent")}</span></label>
      </fieldset>
      ${row ? field(t("changeReason"), html`<input name="reason" maxlength="200" placeholder="${t("changeReasonPh")}">`, t("changeReasonHint")) : ""}
      <p class="error-box" id="err" role="alert" hidden></p>
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="submit" class="primary">${t("save")}</button></div>
    </form>`, { wide: true });
  const fm = $("#pf", m.el);
  // show the chosen photo right away in the circle
  fm.photo.addEventListener("change", () => { const file = fm.photo.files[0], box = $("#ph-prev", m.el); if (!file || !file.type.startsWith("image/")) return;
    const img = document.createElement("img"); img.alt = ""; img.src = URL.createObjectURL(file); img.onload = () => URL.revokeObjectURL(img.src); box.replaceChildren(img); });
  fm.family_id.addEventListener("change", () => { fm.new_family.disabled = fm.family_id.value !== "__new"; if (!fm.new_family.disabled) fm.new_family.focus(); });
  fm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#err", m.el), btn = $("[type=submit]", fm);
    err.hidden = true;
    if (!fm.reportValidity()) return;
    const file = fm.photo.files[0];
    if (file && !fm.consent.checked) { err.textContent = t("errConsent"); err.hidden = false; fm.consent.focus(); return; }
    if (file && file.size > MAX_PHOTO_BYTES) { err.textContent = t("errPhotoSize"); err.hidden = false; return; }
    if (fm.family_id.value === "__new" && fm.new_family.value.trim().length < 2) { err.textContent = t("errFamilyName"); err.hidden = false; fm.new_family.focus(); return; }
    btn.disabled = true;
    try {
      let familyId = fm.family_id.value;
      if (familyId === "__new") familyId = await api.familySave(null, churchId, fm.new_family.value.trim());
      const p = Object.fromEntries(["first_name", "last_name", "sex", "birth_date", "phone", "email", "address", "preferred_language", "family_role",
        "baptism_date", "baptism_place", "presentation_date", "joined_date", "came_from", "status", "emergency_name", "emergency_phone", "abilities", "admin_notes", "reason"]
        .map((k) => [k, fm[k] ? fm[k].value.trim() : ""]));
      const id = await api.personSave({ ...p, id: row ? row.id : null, church_id: churchId, family_id: familyId || null });
      const want = new Set($$("[name=soc]:checked", fm).map((x) => x.value));
      for (const s of societies) if (want.has(s.id) !== inOrg.has(s.id)) await api.membershipSet(id, s.id, want.has(s.id));
      if (file) { const path = await api.photoUpload(churchId, id, file); await api.photoSet(id, path, true); }
      m.close(); toast(t("saved")); onDone();
    } catch (x) { btn.disabled = false; err.textContent = friendlyError(x, t); err.hidden = false; }
  });
}
