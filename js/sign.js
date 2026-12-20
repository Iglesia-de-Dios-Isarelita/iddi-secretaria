// Signing in Secretaría: the same way as Finance. The person draws the signature with the finger (or mouse), or types
// their name, which is shown in a signature-style font. Returns { method, typed_name, picture } for the database
// (which checks that a typed name matches the person's profile and keeps the date and time), or null when cancelled.
import { t } from "./i18n.js";
import { html, $, $$ } from "./util.js";
import { modal } from "./ui.js";

const SIG_FONT = '"Snell Roundhand", "Segoe Script", "Brush Script MT", "Apple Chancery", "Dancing Script", cursive';

// the signature picture: a small JPEG on white, wide and short (fits a signature line), under the database's size limit
function toJpeg(canvas) {
  const out = document.createElement("canvas"); out.width = 600; out.height = 200;
  const g = out.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, out.width, out.height);
  g.drawImage(canvas, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.8);
}
function typedCanvas(name) {
  const c = document.createElement("canvas"); c.width = 600; c.height = 200;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  let size = 84; g.font = `italic ${size}px ${SIG_FONT}`;
  while (size > 30 && g.measureText(name).width > c.width - 50) { size -= 4; g.font = `italic ${size}px ${SIG_FONT}`; }
  g.fillStyle = "#14215a"; g.textBaseline = "middle"; g.fillText(name, 25, c.height / 2 + 6);
  return c;
}

/** Ask for a signature for one document. `name` is the signer's name as in their profile; `doc` names the document. */
export function askSignature({ name, doc }) {
  return new Promise((resolve) => {
    let mode = "drawn", inked = false, done = false;
    const m = modal(t("sigTitle"), html`<div class="sig-dlg">
      <p class="muted small">${t("sigIntro", { doc })}</p>
      <div class="seg" role="group" aria-label="${t("sigHow")}">
        <button type="button" data-mode="drawn" aria-pressed="true">${t("sigDraw")}</button>
        <button type="button" data-mode="typed" aria-pressed="false">${t("sigType")}</button></div>
      <div id="sig-draw"><div class="sig-pad"><canvas id="sig-canvas" role="img" aria-label="${t("sigPad")}"></canvas><span class="sig-hint" id="sig-hint">${t("sigPadHint")}</span></div>
        <div class="row end"><button type="button" class="link-btn" id="sig-clear">${t("sigClear")}</button></div></div>
      <div id="sig-type" hidden><label class="field"><span class="field-label">${t("sigTypeLabel")}</span><input id="sig-name" autocomplete="name" maxlength="80" placeholder="${name}"></label>
        <div class="sig-preview" id="sig-preview" aria-live="polite" style="font-family:${SIG_FONT}"></div>
        <p class="muted small">${t("sigTypeHelp", { name })}</p></div>
      <label class="check"><input type="checkbox" id="sig-ok"><span>${t("sigConfirm")}</span></label>
      <p class="error-box" id="sig-err" role="alert" hidden></p>
      <div class="row end"><button type="button" data-close>${t("cancel")}</button><button type="button" class="primary" id="sig-go">${t("sigSign")}</button></div></div>`);
    const el = m.el, err = $("#sig-err", el);
    const fail = (s) => { err.textContent = s; err.hidden = false; };
    const finish = (v) => { if (done) return; done = true; m.close(); resolve(v); };
    new MutationObserver((_, o) => { if (!document.body.contains(el)) { o.disconnect(); if (!done) { done = true; resolve(null); } } }).observe(document.body, { childList: true });

    const cv = $("#sig-canvas", el), pad = cv.parentElement;
    const size = () => { const r = pad.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
      const g = cv.getContext("2d"); g.scale(dpr, dpr); g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#14215a"; g.lineWidth = 2.6; inked = false; $("#sig-hint", el).hidden = false; };
    requestAnimationFrame(size);
    let last = null;
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener("pointerdown", (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); last = pt(e); });
    cv.addEventListener("pointermove", (e) => { if (!last) return; e.preventDefault(); const p = pt(e), g = cv.getContext("2d"); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p;
      if (!inked) { inked = true; $("#sig-hint", el).hidden = true; } });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => cv.addEventListener(ev, () => { last = null; }));
    $("#sig-clear", el).addEventListener("click", size);
    const nameIn = $("#sig-name", el), prev = $("#sig-preview", el);
    nameIn.addEventListener("input", () => { prev.textContent = nameIn.value; });
    $$("[data-mode]", el).forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.mode; $$("[data-mode]", el).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      $("#sig-draw", el).hidden = mode !== "drawn"; $("#sig-type", el).hidden = mode !== "typed";
      if (mode === "drawn") requestAnimationFrame(size); else nameIn.focus();
    }));
    $("#sig-go", el).addEventListener("click", () => {
      err.hidden = true;
      if (mode === "drawn" && !inked) return fail(t("sigNeedDrawing"));
      if (mode === "typed" && nameIn.value.trim().toLowerCase() !== name.trim().toLowerCase()) return fail(t("sigNeedTyped", { name }));
      if (!$("#sig-ok", el).checked) return fail(t("sigNeedConfirm"));
      const typed = nameIn.value.trim();
      finish({ method: mode, typed_name: mode === "typed" ? typed : null, picture: toJpeg(mode === "drawn" ? cv : typedCanvas(typed)) });
    });
  });
}
