// Import members from a spreadsheet (Excel .xlsx, Google Sheets download, or .csv). Everything is read in the
// browser — no outside library — and shown for review before anything is saved.
import { t } from "./i18n.js";
import { html, setHTML, $, friendlyError } from "./util.js";
import { modal, toast } from "./ui.js";
import { downloadCsv } from "./lists.js";
import * as api from "./api.js";

// ---------- reading files ----------
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function parseCsv(text) {
  text = text.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = new Map();
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("notxlsx");
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let k = 0; k < n; k++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    files.set(name, { method, size, off }); p += 46 + nl + xl + cl;
  }
  const read = async (name) => {
    const f = files.get(name); if (!f) return null;
    const start = f.off + 30 + v.getUint16(f.off + 26, true) + v.getUint16(f.off + 28, true);
    const data = u8.subarray(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
  return { read, names: [...files.keys()] };
}
async function parseXlsx(buf) {
  const z = await unzip(buf), xml = (s) => new DOMParser().parseFromString(s, "application/xml");
  const shared = []; const ss = await z.read("xl/sharedStrings.xml");
  if (ss) for (const si of xml(ss).getElementsByTagName("si")) shared.push([...si.getElementsByTagName("t")].map((x) => x.textContent).join(""));
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = await z.read("xl/workbook.xml"), rels = await z.read("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const first = xml(wb).getElementsByTagName("sheet")[0];
    const rid = first && (first.getAttribute("r:id") || first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"));
    const rel = [...xml(rels).getElementsByTagName("Relationship")].find((r) => r.getAttribute("Id") === rid);
    if (rel) { const tg = rel.getAttribute("Target"); sheetPath = tg.startsWith("/") ? tg.slice(1) : "xl/" + tg.replace(/^\.\//, ""); }
  }
  const sheet = await z.read(sheetPath); if (!sheet) throw new Error("notxlsx");
  const col = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const rows = [];
  for (const r of xml(sheet).getElementsByTagName("row")) {
    const out = [];
    for (const c of r.getElementsByTagName("c")) {
      const type = c.getAttribute("t"), vEl = c.getElementsByTagName("v")[0];
      let val = type === "inlineStr" ? [...c.getElementsByTagName("t")].map((x) => x.textContent).join("") : vEl ? vEl.textContent : "";
      if (type === "s") val = shared[+val] ?? ""; else if (type === "b") val = val === "1" ? "TRUE" : "FALSE";
      else if (!type || type === "n") { if (val !== "") val = Number(val); }
      out[col(c.getAttribute("r"))] = val;
    }
    rows.push(Array.from(out, (x) => x ?? ""));
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}

// ---------- columns ----------
const FIELDS = [
  ["first_name", "Nombre", ["nombre", "nombres", "first name", "primer nombre", "name"]],
  ["last_name", "Apellido", ["apellido", "apellidos", "last name", "surname"]],
  ["full_name", null, ["nombre completo", "full name"]],
  ["sex", "Sexo", ["sexo", "genero", "sex", "gender"]],
  ["birth_date", "Fecha de nacimiento", ["fecha de nacimiento", "nacimiento", "cumpleanos", "birth date", "birthday", "date of birth", "fecha nacimiento"]],
  ["phone", "Teléfono", ["telefono", "celular", "movil", "phone", "cell", "tel"]],
  ["email", "Correo", ["correo", "correo electronico", "email", "e mail"]],
  ["address", "Dirección", ["direccion", "domicilio", "address"]],
  ["family", "Familia", ["familia", "family"]],
  ["societies", "Sociedad", ["sociedad", "sociedades", "departamento", "society"]],
  ["baptism_date", "Fecha de bautismo", ["fecha de bautismo", "bautismo", "baptism date", "baptism"]],
  ["baptism_place", "Lugar de bautismo", ["lugar de bautismo", "baptism place"]],
  ["presentation_date", "Fecha de presentación", ["fecha de presentacion", "presentacion", "presentation date"]],
  ["joined_date", "Fecha de ingreso", ["fecha de ingreso", "ingreso", "miembro desde", "joined", "member since"]],
  ["came_from", "Iglesia de procedencia", ["iglesia de procedencia", "procedencia", "viene de", "came from"]],
  ["status", "Estado", ["estado", "status"]],
  ["emergency_name", "Contacto de emergencia", ["contacto de emergencia", "emergencia", "emergency contact"]],
  ["emergency_phone", "Teléfono de emergencia", ["telefono de emergencia", "emergency phone"]],
  ["preferred_language", "Idioma", ["idioma", "language"]],
  ["abilities", "Dones o habilidades", ["dones o habilidades", "habilidades", "dones", "servicio", "abilities", "skills"]],
];
const DATE_FIELDS = new Set(["birth_date", "baptism_date", "presentation_date", "joined_date"]);
const pad = (n) => String(n).padStart(2, "0");
function toDate(v) {
  if (v === "" || v == null) return { v: "" };
  if (typeof v === "number") { if (v < 1 || v > 80000) return { bad: true }; const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return { v: d.toISOString().slice(0, 10) }; }
  const s = String(v).trim(); let y, m, d, m2;
  if ((m2 = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [, y, m, d] = m2.map(Number);
  else if ((m2 = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) { let a = +m2[1], b = +m2[2]; y = +m2[3]; if (y < 100) y += y > 30 ? 1900 : 2000; if (b > 12 && a <= 12) [a, b] = [b, a]; d = a; m = b; }   // día/mes/año
  else return { bad: true };
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || y < 1900 || dt > new Date()) return { bad: true };
  return { v: `${y}-${pad(m)}-${pad(d)}` };
}
const SEX = { m: "M", h: "M", hombre: "M", masculino: "M", male: "M", varon: "M", f: "F", mujer: "F", femenino: "F", female: "F" };
const STATUS = { activo: "active", activa: "active", active: "active", inactivo: "inactive", inactiva: "inactive", inactive: "inactive", trasladado: "moved", trasladada: "moved", moved: "moved", fallecido: "deceased", fallecida: "deceased", deceased: "deceased" };
function mapRows(table) {
  const header = table[0].map(norm), map = [];
  header.forEach((h, i) => { const f = FIELDS.find(([, , names]) => names.includes(h)); if (f && !map.some((x) => x[1] === f[0])) map.push([i, f[0]]); });
  const unused = table[0].filter((h, i) => String(h).trim() && !map.some(([j]) => j === i));
  const rows = table.slice(1).map((r, k) => {
    const o = { _row: k + 2 }, issues = [];
    for (const [i, f] of map) { const raw = r[i] ?? ""; o[f] = typeof raw === "number" && !DATE_FIELDS.has(f) ? String(raw) : raw; }
    if (o.full_name && !o.first_name) { const parts = String(o.full_name).trim().split(/\s+/); o.first_name = parts.slice(0, Math.ceil(parts.length / 2)).join(" "); o.last_name = o.last_name || parts.slice(Math.ceil(parts.length / 2)).join(" "); }
    delete o.full_name;
    for (const k2 of Object.keys(o)) if (typeof o[k2] === "string") o[k2] = o[k2].trim();
    for (const f of DATE_FIELDS) if (f in o) { const d = toDate(o[f]); if (d.bad) { issues.push(t("impBadDate", { col: FIELDS.find((x) => x[0] === f)[1], v: o[f] })); o[f] = ""; } else o[f] = d.v; }
    if (o.sex) { const s = SEX[norm(o.sex)]; if (!s) issues.push(t("impBadSex", { v: o.sex })); o.sex = s || ""; }
    if (o.status) o.status = STATUS[norm(o.status)] || "active";
    if (o.preferred_language) o.preferred_language = /^(en|ing|eng)/.test(norm(o.preferred_language)) ? "en" : "es";
    if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) { issues.push(t("impBadEmail", { v: o.email })); o.email = ""; }
    const blocker = !o.first_name || !o.last_name ? t("impNoName") : null;
    return { data: o, issues, blocker };
  });
  return { map, unused, rows };
}

export function downloadTemplate() {
  const cols = FIELDS.filter(([, label]) => label).map(([, label]) => label);
  downloadCsv(t("impTemplateName"), cols, [["María", "Gómez", "F", "1985-03-21", "(510) 555-0100", "maria.gomez@gmail.com", "123 Main St, Oakland", "Familia Gómez", "Femenil", "2001-08-12", "Oakland", "", "2010-01-15", "Iglesia de Lodi", "Activo", "José Gómez", "(510) 555-0101", "Español", "Coro, cocina"]]);
}

export function openImport(app, churchId, onDone) {
  const m = modal(t("impTitle"), html`<div class="stack" id="imp">
    <p>${t("impIntro", { church: app.orgName(churchId) })}</p>
    <ol class="bul"><li>${t("impStep1")} <button type="button" class="link-btn" id="tpl">${t("impTemplate")}</button></li><li>${t("impStep2")}</li><li>${t("impStep3")}</li></ol>
    <label class="drop"><input type="file" id="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"><span>${t("impChoose")}</span></label>
    <p class="error-box" id="ierr" role="alert" hidden></p>
    <div id="prev"></div></div>`, { wide: true });
  const err = (msg) => { const e = $("#ierr", m.el); e.textContent = msg; e.hidden = !msg; };
  $("#tpl", m.el).addEventListener("click", downloadTemplate);
  $("#file", m.el).addEventListener("change", async (ev) => {
    const file = ev.target.files[0]; err(""); setHTML($("#prev", m.el), "");
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return err(t("impTooBig"));
    let table;
    try { table = /\.csv$/i.test(file.name) || file.type === "text/csv" ? parseCsv(await file.text()) : await parseXlsx(await file.arrayBuffer()); }
    catch (x) { return err(t("impCantRead")); }
    if (table.length < 2) return err(t("impEmpty"));
    const res = mapRows(table);
    if (!res.map.some(([, f]) => f === "first_name" || f === "full_name")) return err(t("impNoNameCol"));
    if (res.rows.length > 2000) return err(t("impTooMany"));
    const ok = res.rows.filter((r) => !r.blocker);
    setHTML($("#prev", m.el), html`
      <p class="note">${t("impFound", { n: res.rows.length, ok: ok.length, bad: res.rows.length - ok.length })}${res.unused.length ? html`<br><small>${t("impUnused", { cols: res.unused.join(", ") })}</small>` : ""}</p>
      <div class="table-wrap imp-table"><table><thead><tr><th>${t("impRow")}</th><th>${t("name")}</th><th>${t("birthDate")}</th><th>${t("society")}</th><th>${t("family")}</th><th>${t("impCheck")}</th></tr></thead>
        <tbody>${res.rows.slice(0, 200).map((r) => html`<tr class="${r.blocker ? "bad-row" : ""}"><td>${r.data._row}</td><td>${[r.data.first_name, r.data.last_name].filter(Boolean).join(" ") || "—"}</td><td>${r.data.birth_date || "—"}</td><td>${r.data.societies || "—"}</td><td>${r.data.family || "—"}</td>
          <td>${r.blocker ? html`<span class="badge bad">${r.blocker}</span>` : r.issues.length ? html`<span class="badge warn">${r.issues.join(" · ")}</span>` : html`<span class="badge ok">${t("impOk")}</span>`}</td></tr>`)}</tbody></table></div>
      ${res.rows.length > 200 ? html`<p class="muted small">${t("impFirst200")}</p>` : ""}
      <div class="row end"><button type="button" class="ghost" data-close>${t("cancel")}</button><button type="button" class="primary" id="go" ${ok.length ? "" : "disabled"}>${t("impGo", { n: ok.length })}</button></div>`);
    $("#go", m.el).addEventListener("click", async (e2) => {
      const btn = e2.currentTarget; btn.disabled = true;
      const all = ok.map((r) => r.data); const total = { created: 0, skipped: 0, errors: [] };
      try {
        for (let i = 0; i < all.length; i += 200) {
          btn.textContent = t("impSaving", { n: Math.min(i + 200, all.length), of: all.length });
          const r = await api.peopleImport(churchId, all.slice(i, i + 200));
          total.created += r.created; total.skipped += r.skipped; total.errors.push(...r.errors.filter((x) => x.message !== "already"));
        }
      } catch (x) { btn.disabled = false; btn.textContent = t("impGo", { n: ok.length }); return err(friendlyError(x, t)); }
      setHTML($("#prev", m.el), html`<div class="note">${t("impDone", { c: total.created, s: total.skipped })}</div>
        ${total.errors.length ? html`<p class="error-box">${t("impErrors", { n: total.errors.length })}</p><ul class="list">${total.errors.map((x) => html`<li><span>${t("impRow")} ${x.row}</span><span class="muted">${friendlyError({ message: x.message }, t)}</span></li>`)}</ul>` : ""}
        <div class="row end"><button type="button" class="primary" data-close>${t("close")}</button></div>`);
      toast(t("impDone", { c: total.created, s: total.skipped }));
      onDone();
    });
  });
  return m;
}
