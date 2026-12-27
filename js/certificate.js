// Certificates made on the device: a letter-size PDF with the church emblem, the person, the new jerarquía, the acta,
// both signatures (picture, name, role, date and time) and a QR code that opens the public verify page.
// The PDF writer is the one Finance uses (plain PDF objects, no library); the QR comes from js/vendor/qrcode.js.
// The official formats (letters, baptisms, presentations) will replace this layout when the church sends them.
import qrcode from "./vendor/qrcode.js";

const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const WB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const SPECIAL = { "—": 0x97, "–": 0x96, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "…": 0x85, "·": 0xb7 };
const enc = (s) => [...String(s)].map((c) => { const code = c.codePointAt(0); if (SPECIAL[c]) return String.fromCharCode(SPECIAL[c]); return code < 256 ? c : "?"; }).join("");
const esc = (b) => b.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const width = (s, size, bold) => { const tb = bold ? WB : W; let w = 0; for (const ch of enc(s)) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? tb[c - 32] : 556; } return (w * size) / 1000; };
const NAVY = [0.059, 0.165, 0.361], INK = [0.059, 0.09, 0.165], MUTED = [0.36, 0.39, 0.47], LINE = [0.8, 0.84, 0.9];
const col = (c, stroke) => `${c.map((v) => v.toFixed(3)).join(" ")} ${stroke ? "RG" : "rg"}`;

export { NAVY, INK, MUTED, width as textWidth };
export class Doc {
  constructor() { this.pages = [this.ops = []]; this.imgs = []; }
  newPage() { this.pages.push(this.ops = []); }
  /** A small line at the bottom of every page: fn(page, pages) returns the text. */
  footer(fn) { this.pages.forEach((ops, i) => { this.ops = ops; const s = fn(i + 1, this.pages.length); if (s) this.text(306, 44, s, 9, false, "center", MUTED); }); }
  text(x, y, s, size = 11, bold = false, align = "left", c = INK) {
    const tx = align === "right" ? x - width(s, size, bold) : align === "center" ? x - width(s, size, bold) / 2 : x;
    this.ops.push(`${col(c)} BT /${bold ? "F2" : "F1"} ${size} Tf ${tx.toFixed(2)} ${y.toFixed(2)} Td (${esc(enc(s))}) Tj ET`);
  }
  line(x1, y1, x2, y2, w = 0.8, c = LINE) { this.ops.push(`${col(c, true)} ${w} w ${x1} ${y1} m ${x2} ${y2} l S`); }
  rect(x, y, w, h, c) { this.ops.push(`${col(c)} ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
  frame(x, y, w, h, lw, c) { this.ops.push(`${col(c, true)} ${lw} w ${x} ${y} ${w} ${h} re S`); }
  image(img, x, y, w, h) { this.imgs.push(img); this.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${this.imgs.length} Do Q`); }
  bytes() {
    const objs = []; const add = (s) => { objs.push(s); return objs.length; };
    const catalog = add(""), pagesId = add("");
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const ims = this.imgs.map((g, i) => [`Im${i + 1}`, add(`<< /Type /XObject /Subtype /Image /Width ${g.w} /Height ${g.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${g.data.length} >>\nstream\n${g.data}\nendstream`)]);
    const kids = this.pages.map((ops) => { const body = ops.join("\n");
    const c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${ims.length ? ` /XObject << ${ims.map(([n, id]) => `/${n} ${id} 0 R`).join(" ")} >>` : ""} >> /Contents ${c} 0 R >>`); });
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const u = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255;
    return u;
  }
}

/** A JPEG data URL → { data (binary string), w, h } for the PDF. */
export async function jpegFromDataUrl(url) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
  return { data: atob(url.split(",")[1]), w: img.naturalWidth, h: img.naturalHeight };
}
/** The church emblem as a JPEG on white (PDFs here only carry JPEG pictures). */
export async function emblemJpeg(src = "/assets/emblem-navy.png") {
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    return await jpegFromDataUrl(c.toDataURL("image/jpeg", 0.9));
  } catch (e) { return null; }
}
/** QR code modules for a text (true = dark). */
export function qrModules(text) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(); return { n, dark: (r, c) => q.isDark(r, c) };
}
/** An SVG picture of a QR code, for showing it on screen. */
export function qrSvg(text, size = 240, label = "") {
  const { n, dark } = qrModules(text), quiet = 4, all = n + quiet * 2;
  let d = ""; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  return `<svg viewBox="0 0 ${all} ${all}" width="${size}" height="${size}" role="img" aria-label="${label.replace(/"/g, "&quot;")}" shape-rendering="crispEdges"><rect width="${all}" height="${all}" fill="#fff"/><path fill="#000" d="${d}"/></svg>`;
}

/**
 * c: { heading, title, person, lines: [..], acta, code, issued, signatures: [{ name, role, at, picture }], verifyUrl, verifyText, emblem, footer }
 */
export async function certificatePdf(c) {
  const d = new Doc(), X = 54, R = 558, mid = 306;
  d.frame(30, 30, 552, 732, 2.2, NAVY); d.frame(38, 38, 536, 716, 0.6, NAVY);
  if (c.emblem) d.image(c.emblem, mid - 32, 662, 64, 64 * (c.emblem.h / c.emblem.w));
  d.text(mid, 640, "IGLESIA DE DIOS (ISRAELITA)", 13, true, "center", NAVY);
  d.text(mid, 622, c.heading, 10, false, "center", MUTED);
  d.text(mid, 560, c.title, 26, true, "center", NAVY);
  d.text(mid, 520, c.lead || "", 12, false, "center", MUTED);
  d.text(mid, 488, c.person, 24, true, "center", INK);
  d.line(150, 478, 462, 478, 0.8, NAVY);
  let y = 446; for (const l of c.lines || []) { d.text(mid, y, l, 12, false, "center", INK); y -= 20; }
  // signatures
  const sigs = c.signatures || [], sw = 200, gap = 40, total = sigs.length * sw + (sigs.length - 1) * gap;
  let sx = mid - total / 2; const sy = 250;
  for (const s of sigs) {
    if (s.picture) { try { d.image(await jpegFromDataUrl(s.picture), sx + 25, sy + 6, 150, 50); } catch (e) { /* signature picture unreadable */ } }
    d.line(sx, sy, sx + sw, sy, 0.8, INK);
    d.text(sx + sw / 2, sy - 14, s.name, 10.5, true, "center", INK);
    d.text(sx + sw / 2, sy - 28, s.role || "", 9, false, "center", MUTED);
    d.text(sx + sw / 2, sy - 41, s.at || "", 8, false, "center", MUTED);
    sx += sw + gap;
  }
  // QR and record numbers
  if (c.verifyUrl) {
    const { n, dark } = qrModules(c.verifyUrl), size = 92, cell = size / n, qx = R - size, qy = 64;
    d.rect(qx - 4, qy - 4, size + 8, size + 8, [1, 1, 1]);
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (dark(r, k)) d.rect(qx + k * cell, qy + (n - 1 - r) * cell, cell + 0.15, cell + 0.15, [0, 0, 0]);
    d.text(qx + size / 2, qy - 14, c.verifyText || "", 7, false, "center", MUTED);
  }
  d.text(X, 140, c.actaLabel || "", 9, false, "left", MUTED);
  d.text(X, 126, c.acta || "", 11, true, "left", INK);
  d.text(X, 104, c.codeLabel || "", 9, false, "left", MUTED);
  d.text(X, 90, c.code || "", 11, true, "left", INK);
  d.text(X, 68, c.issued || "", 9, false, "left", MUTED);
  if (c.footer) d.text(mid, 46, c.footer, 7.5, false, "center", MUTED);
  return new Blob([d.bytes()], { type: "application/pdf" });
}
