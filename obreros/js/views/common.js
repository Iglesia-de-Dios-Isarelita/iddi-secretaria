// Small pieces shared by the Obreros screens.
import { t, getLang } from "../i18n.js";
import { html, raw, fmtDate } from "../../../js/util.js";

export const rankLabel = (r) => t("rank_" + r);
export const svcLabel = (s) => t("st2_" + s);
export const timeLabel = (tm) => {
  if (!tm) return "";
  const [h, m] = tm.split(":").map(Number);
  return new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, h, m));
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const longDate = (d) => cap(new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { weekday: "long", day: "numeric", month: "long" }).format(new Date(d + "T00:00:00")));
export const dateRange = (a, b) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`);
export const iso = (dt) => new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const statusBadge = (s) => {
  const cls = { pending: "warn", approved: "ok", rejected: "bad", cancelled: "muted", pendiente: "warn", confirmado: "ok" }[s] || "";
  const key = { pendiente: "pendingAnswer", confirmado: "accepted" }[s] || "st_" + s;
  return html`<span class="badge ${cls}">${t(key)}</span>`;
};

// A short code printed on the credential, made from the person's record id, so a Secretario can confirm he found the
// right person in "¿Puede predicar?". (A scannable QR comes with the certificates.)
export const credentialId = (seed) => "OB-" + String(seed).replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase().padEnd(6, "0");
