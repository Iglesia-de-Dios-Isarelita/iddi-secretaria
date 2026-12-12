// Dates shown in the person's language, and ISO helpers (local day, not UTC).
import { getLang } from "./i18n.js";
export const locale = () => (getLang() === "es" ? "es-US" : "en-US");
export const iso = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const today = () => iso(new Date());
export const addDays = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
export const monthStart = (s) => s.slice(0, 8) + "01";
export const monthEnd = (s) => { const d = new Date(s.slice(0, 8) + "01T12:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return iso(d); };
export const addMonths = (s, n) => { const d = new Date(s.slice(0, 8) + "01T12:00:00"); d.setMonth(d.getMonth() + n); return iso(d); };
export const fmtDay = (s, opts = { weekday: "short", day: "numeric", month: "short" }) => (s ? new Intl.DateTimeFormat(locale(), opts).format(new Date(s + "T12:00:00")) : "");
export const fmtLong = (s) => fmtDay(s, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const fmtMonth = (s) => new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" }).format(new Date(s.slice(0, 8) + "01T12:00:00"));
export const fmtTime = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return new Intl.DateTimeFormat(locale(), { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, h, m)); };
