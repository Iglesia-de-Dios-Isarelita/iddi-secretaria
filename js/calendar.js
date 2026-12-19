// Calendar reminders. First choice: the person's own church Google Calendar, with reminders one week and three days
// before (the "calendar" Edge Function; the Workspace administrator allows it once). When that is not possible yet, an
// .ics file is downloaded instead, which Google Calendar, Apple Calendar and Outlook can all open.
import { t } from "./i18n.js";
import { download } from "./util.js";
import { toast } from "./ui.js";
import * as api from "./api.js";

const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line) => { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = " " + s.slice(74); } out.push(s); return out.join("\r\n"); };

/** An .ics calendar file for one event (or a repeating meeting), with reminders a week and three days before. */
export function icsFile({ uid, title, date, time, minutes = 90, place, notes, repeat, until }) {
  const d = date.replace(/-/g, ""), hm = (time || "").slice(0, 5).replace(":", "");
  let start, end;
  if (hm) {
    const total = +hm.slice(0, 2) * 60 + +hm.slice(2) + minutes, eh = Math.min(23, Math.floor(total / 60)), em = total >= 1440 ? 59 : total % 60;
    start = `DTSTART:${d}T${hm}00`; end = `DTEND:${d}T${String(eh).padStart(2, "0")}${String(em).padStart(2, "0")}00`;
  } else {
    const n = new Date(date + "T12:00:00"); n.setDate(n.getDate() + 1);
    start = `DTSTART;VALUE=DATE:${d}`; end = `DTEND;VALUE=DATE:${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, "0")}${String(n.getDate()).padStart(2, "0")}`;
  }
  const freq = { weekly: "WEEKLY", biweekly: "WEEKLY;INTERVAL=2", monthly: "MONTHLY" }[repeat];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const alarm = (trigger) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, `TRIGGER:${trigger}`, "END:VALARM"];
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//IDDI//Secretaria//ES", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${uid}@iddi-secretaria`, `DTSTAMP:${stamp}`, start, end, `SUMMARY:${esc(title)}`,
    place ? `LOCATION:${esc(place)}` : "", notes ? `DESCRIPTION:${esc(notes)}` : "",
    freq ? `RRULE:FREQ=${freq}${until ? ";UNTIL=" + until.replace(/-/g, "") + "T235959Z" : ""}` : "",
    ...alarm("-P7D"), ...alarm("-P3D"), "END:VEVENT", "END:VCALENDAR"].filter(Boolean).map(fold).join("\r\n") + "\r\n";
}

/** Put one preaching or meeting on the person's calendar; falls back to downloading an .ics file. */
export async function addToCalendar(kind, id, ev, { auto = false } = {}) {
  const out = await api.calendarAdd(kind, id).catch(() => ({ status: "error" }));
  if (out.status === "ok") { toast(t("calAdded")); return out; }
  if (auto) return out; // right after accepting: no surprise download; the Calendar button stays there
  download(`${(ev.title || "evento").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "evento"}.ics`, new Blob([icsFile({ uid: `${kind}-${id}`, ...ev })], { type: "text/calendar" }));
  toast(out.note === "not_authorized" ? t("calFileNotLinked") : t("calFile"));
  return out;
}
