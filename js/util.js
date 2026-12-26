import { OB_ERRORS } from "./i18n-obreros.js";
import { CURRENCY } from "./config.js";
import { getLang } from "./i18n.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Tagged template that escapes every interpolated value unless it is wrapped with raw(). */
export class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
export function html(strings, ...vals) {
  let out = "";
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) {
      const v = vals[i];
      if (v instanceof Raw) out += v.s;
      else if (Array.isArray(v)) out += v.map((x) => (x instanceof Raw ? x.s : esc(x))).join("");
      else out += esc(v);
    }
  });
  return new Raw(out);
}

export function money(n) {
  const v = Number(n || 0);
  return new Intl.NumberFormat(getLang() === "es" ? "es-US" : "en-US", { style: "currency", currency: CURRENCY }).format(v);
}
export function fmtDate(d) {
  if (!d) return "";
  const dt = typeof d === "string" && d.length === 10 ? new Date(d + "T00:00:00") : new Date(d);
  return new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { year: "numeric", month: "short", day: "numeric" }).format(dt);
}
export function fmtDateTime(d) {
  if (!d) return "";
  return new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));
}
export function monthLabel(isoMonth) {
  return new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { month: "short" }).format(new Date(isoMonth + "T00:00:00"));
}
export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export function monthStart(offset = 0) {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-01`;
}

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const PERIOD_KEYS = ["month", "lastMonth", "quarter", "lastQuarter", "half", "year", "lastYear"];
export const periodKey = (p) => "p" + p[0].toUpperCase() + p.slice(1);
/** Start and end dates of a named period, or null when the name is not a preset. */
export function periodRange(p) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), q = Math.floor(m / 3);
  switch (p) {
    case "month": return [monthStart(0), todayISO()];
    case "lastMonth": return [monthStart(-1), isoDay(new Date(y, m, 0))];
    case "quarter": return [isoDay(new Date(y, q * 3, 1)), todayISO()];
    case "lastQuarter": return [isoDay(new Date(y, q * 3 - 3, 1)), isoDay(new Date(y, q * 3, 0))];
    case "half": return [monthStart(-5), todayISO()];
    case "year": return [`${y}-01-01`, todayISO()];
    case "lastYear": return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    default: return null;
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function setHTML(el, content) { el.innerHTML = content instanceof Raw ? content.s : String(content); }

export function uuid() { return crypto.randomUUID(); }
export const safeFileName = (n) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-80);

/** Maps a database error into text a person can act on. */
export function friendlyError(err, tr) {
  const m = (err && (err.message || err.error_description)) || "";
  for (const [needle, key] of OB_ERRORS) if (m.includes(needle)) return tr(key);
  const known = [
    ["This email domain is not approved", "errDomain"],
    ["Your record is not set up yet", "errNoRecord"], ["Enter at least the first Bible citation", "errCitation"], ["Record a service after it happens", "errServiceFuture"],
    ["Choose who preached", "errPreacher2"], ["Enter the visitor's name", "errVisitorName"], ["The highest age is below the lowest", "errAges"], ["Choose a date from today on", "errDateFrom"],
    ["Choose who will preach", "errNotPreacher"], ["This preacher already has a preaching that day", "errBusy"], ["This preacher is not available that day", "errAway"],
    ["That service already has a preacher", "errSlotTaken"], ["This request was already answered", "errAnswered"], ["Check the dates", "errDates"], ["Choose a period of up to ten years", "errPeriod"], ["Enter the title and the text", "errTitleText"], ["The link must start with https://", "errHttps"],
    ["The answer date is in the past", "errAnswerPast"], ["Choose the kind of document", "errChooseKind"], ["Say why it was repealed", "errRepealWhy"], ["That number is already used", "errNumberUsed"],
    ["This circular was withdrawn", "errWithdrawn"], ["Already acknowledged", "errAlreadyAck"], ["Choose who you order from", "errOrderFrom"], ["An item is no longer offered", "errItemGone"],
    ["This order is closed", "errOrderClosed"], ["The file was not found", "errFileMissing"], ["Add at least one item", "errNoItems"], ["Choose at least one church", "errChooseChurch"], ["The end date is before the first date", "errUntil"], ["Take attendance on the day or after", "errAfterDay"], ["Send at most 500 rows", "impTooMany"], ["You cannot block yourself", "errBlockSelf"], ["Only the zone or a higher level can block", "errBlockLevel"],
    ["needs a church email first", "errNeedsEmail"], ["already has that access", "errHasAccess"], ["Choose the app and the kind of access", "errAppRole"], ["Choose the kind of access", "errAppRole"],
    ["This account has been blocked", "errBlocked"], ["Enter a domain like", "errDomain2"], ["Enter a valid email", "errEmail"], ["You cannot remove yourself", "errRemoveSelf"], ["Too many messages", "errTooMany"],
    ["has not been invited", "signInNotApproved"],
    ["Database error saving new user", "signInNotApproved"],
    ["That email already belongs", "errEmailTaken"],
    ["That family belongs to another church", "errFamilyOther"],
    ["already holds this position", "errAlreadyHolds"],
    ["Enter the reason", "errReason"],
    ["Enter first and last name", "errNames"],
    ["Enter a valid email", "errValidEmail"],
    ["must give consent", "errConsent"],
    ["Record it after it happens", "errAfterHappens"], ["Enter both spouses", "errSpouses"], ["Choose two different people", "errTwoPeople"], ["Choose the date", "errChooseDate"],
    ["Only active members can be transferred", "errOnlyActive"], ["Choose the church that receives the member", "errChooseDest"], ["already has a transfer waiting", "errTransferOpen"],
    ["agreements already fulfilled or repealed", "errMinuteAgreements"],
    ["This country has no zone officers", "errNoZoneLevel"], ["holiday_seasons_once", "errFeastTwice"], ["Use a church email", "errChurchEmail"],
    ["A holiday lasts at most three weeks", "errHolidayLong"], ["The board opens later", "errBoardLater"], ["Choose a day of the holiday", "errHolidayDay"],
    ["Choose the holiday", "errHolidayDay"], ["Enter the title", "errTitle"],
    ["Say why", "errReason"],
    ["Not allowed", "errNotAllowed"],
  ];
  for (const [needle, key] of known) if (m.includes(needle)) return tr(key);
  return m || tr("errorGeneric");
}

export const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export function download(filename, blob) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
