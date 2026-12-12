// Download (CSV that opens in Excel or Google Sheets) and print any list on screen.
import { t, getLang } from "./i18n.js";
import { html, raw, esc } from "./util.js";

const DL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';
const PR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/></svg>';
export const exportButtons = () => html`<span class="row export-btns"><button type="button" class="ghost" data-dl>${raw(DL)}<span>${t("download")}</span></button><button type="button" class="ghost" data-print>${raw(PR)}<span>${t("print")}</span></button></span>`;

const cell = (v) => { const s = v == null ? "" : String(v); return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function downloadCsv(name, columns, rows) {
  const text = "﻿" + [columns, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");   // BOM so Excel reads accents
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim() + ".csv"; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function printList(title, subtitle, columns, rows) {
  const area = document.createElement("section"); area.id = "print-area";
  const when = new Intl.DateTimeFormat(getLang() === "es" ? "es-US" : "en-US", { dateStyle: "long" }).format(new Date());
  area.innerHTML = `<header><img src="assets/logo-navy.png" alt="" width="90"><div><h1>${esc(title)}</h1><p>${esc(subtitle)} · ${esc(when)} · ${rows.length} ${esc(t("rowsWord"))}</p></div></header>
    <table><thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  document.body.append(area); document.body.classList.add("printing");
  const done = () => { area.remove(); document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}
/** Wires the two buttons inside `root`; `get()` returns { name, title, subtitle, columns, rows } for what is on screen now. */
export function wireExport(root, get) {
  const d = root.querySelector("[data-dl]"), p = root.querySelector("[data-print]");
  if (d) d.addEventListener("click", () => { const x = get(); downloadCsv(x.name || x.title, x.columns, x.rows); });
  if (p) p.addEventListener("click", () => { const x = get(); printList(x.title, x.subtitle, x.columns, x.rows); });
}
