// Sign-in with a code sent by email: members use the email their Secretario local wrote on their record (Gmail is fine).
// People with a church email can also use Google, as in Secretaría.
import { t, getLang, setLang, languages, friendly } from "../i18n.js";
import { html, raw, setHTML, $, $$ } from "../../../js/util.js";
import { HERO_IMAGE, CHURCH_SITE } from "../../../js/config.js";
import * as api from "../api.js";
import { applyLogos } from "../main.js";

const GOOGLE = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
const langSwitch = () => raw(`<div class="seg on-image" role="group" aria-label="${t("language")}">${languages.map((l) => `<button type="button" data-lang="${l}" aria-pressed="${l === getLang()}">${l.toUpperCase()}</button>`).join("")}</div>`);
const bindLang = (root, onLang) => $$("[data-lang]", root).forEach((b) => b.addEventListener("click", () => { setLang(b.dataset.lang); onLang(); }));
const stage = (inner) => html`<div class="login-stage" style="--hero:url('${HERO_IMAGE}')"><div class="login-veil"></div>${inner}</div>`;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

let pending = { email: "", sentAt: 0 };
let timer = null;

export function renderLogin(root, { onLang }) {
  const params = new URLSearchParams(location.search + (location.hash.includes("error") ? "&" + location.hash.slice(1) : ""));
  const rawError = params.get("error_description") || params.get("error");
  setHTML(root, stage(html`
    <div class="login-tools">${langSwitch()}</div>
    <main class="login-card frost">
      <img class="login-logo" data-logo="full" alt="${t("church")}" width="240">
      <h1>${t("appName")}</h1>
      <p class="muted" id="help">${pending.email ? t("codeSent", { email: pending.email }) : t("signInHelp")}</p>
      <p class="error-box" id="err" role="alert"${rawError ? "" : " hidden"}>${rawError ? friendly({ message: rawError.replace(/\+/g, " ") }) : ""}</p>
      <form id="email-form" novalidate${pending.email ? " hidden" : ""}>
        <label class="field"><span class="field-label">${t("emailLabel")}</span>
          <input type="email" name="email" inputmode="email" autocomplete="email" required placeholder="${t("emailPh")}" value="${pending.email}"></label>
        <button type="submit" class="primary big">${t("sendCode")}</button>
      </form>
      <form id="code-form" novalidate${pending.email ? "" : " hidden"}>
        <label class="field"><span class="field-label">${t("codeLabel")}</span>
          <input class="code-input" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required placeholder="${t("codePh")}"></label>
        <button type="submit" class="primary big">${t("enterBtn")}</button>
        <div class="row between"><button type="button" class="link-btn" id="other">${t("otherEmail")}</button><button type="button" class="link-btn" id="resend"></button></div>
      </form>
      <div class="or">${t("orChurch")}</div>
      <button type="button" id="google-btn" class="ghost">${raw(GOOGLE)}<span>${t("googleBtn")}</span></button>
      <div class="practice-cta"><p class="small">${t("practiceHelp")}</p><button type="button" id="practice-btn" class="ghost">${t("practiceStart")}</button></div>
      <p class="small"><a href="${CHURCH_SITE}" rel="noopener">${CHURCH_SITE.replace("https://", "").replace(/\/$/, "")}</a></p>
    </main>`));
  applyLogos();
  bindLang(root, onLang);
  const err = $("#err"), ef = $("#email-form"), cf = $("#code-form");
  const showErr = (m) => { err.textContent = m; err.hidden = !m; };
  const tick = () => {
    const b = $("#resend"); if (!b) { clearInterval(timer); return; }
    const left = Math.max(0, 60 - Math.round((Date.now() - pending.sentAt) / 1000));
    b.disabled = left > 0; b.textContent = left > 0 ? t("resendIn", { s: left }) : t("resend");
  };
  const send = async (email, btn) => {
    showErr(""); btn.disabled = true;
    try {
      await api.auth.sendCode(email);
      pending = { email, sentAt: Date.now() };
      $("#help").textContent = t("codeSent", { email }); ef.hidden = true; cf.hidden = false;
      clearInterval(timer); timer = setInterval(tick, 1000); tick();
      cf.code.value = ""; cf.code.focus();
    } catch (x) { showErr(friendly(x)); } finally { btn.disabled = false; tick(); }
  };
  ef.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = ef.email.value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return showErr(t("errEmail"));
    send(email, $("[type=submit]", ef));
  });
  cf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = cf.code.value.replace(/\D/g, "");
    if (code.length < 6) return showErr(t("errCode"));
    const btn = $("[type=submit]", cf); btn.disabled = true; showErr("");
    try { await api.auth.verifyCode(pending.email, code); pending = { email: "", sentAt: 0 }; clearInterval(timer); }
    catch (x) { btn.disabled = false; showErr(friendly(x)); }
  });
  $("#resend").addEventListener("click", (e) => send(pending.email, e.currentTarget));
  $("#other").addEventListener("click", () => { pending = { email: "", sentAt: 0 }; clearInterval(timer); renderLogin(root, { onLang }); $("input[name=email]").focus(); });
  if (pending.email) { clearInterval(timer); timer = setInterval(tick, 1000); tick(); }
  $("#practice-btn").addEventListener("click", () => api.startPractice("member"));
  $("#google-btn").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    const { error } = await api.auth.google();
    if (error) { e.currentTarget.disabled = false; showErr(friendly(error)); }
  });
}

export function renderMessage(root, { title, text, onLang, signOut }) {
  setHTML(root, stage(html`
    <div class="login-tools">${langSwitch()}</div>
    <main class="login-card frost">
      <img class="login-logo" data-logo="full" alt="${t("church")}" width="200">
      <h1>${title}</h1>
      <p class="muted">${text}</p>
      ${signOut ? html`<button type="button" id="out-btn" class="primary">${t("signOut")}</button>` : ""}
    </main>`));
  applyLogos();
  bindLang(root, onLang);
  const out = $("#out-btn"); if (out) out.addEventListener("click", () => api.auth.signOut());
}
