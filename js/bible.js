// Bible references: the 66 books with how many verses each chapter has (Reina-Valera; checked against a second list),
// and the picker: type the first letters, choose the book, the chapter, and tap each verse that was read.
// Verses that are not together stay apart: "Juan 3:2, 5, 7"; together they join: "Juan 3:2-4". No verses = whole chapter.
import { t } from "./i18n.js";
import { html, setHTML, $, $$ } from "./util.js";

const DATA = [
  ["Génesis", "31 25 24 26 32 22 24 22 29 32 32 20 18 24 21 16 27 33 38 18 34 24 20 67 34 35 46 22 35 43 55 32 20 31 29 43 36 30 23 23 57 38 34 34 28 34 31 22 33 26"],
  ["Éxodo", "22 25 22 31 23 30 25 32 35 29 10 51 22 31 27 36 16 27 25 26 36 31 33 18 40 37 21 43 46 38 18 35 23 35 35 38 29 31 43 38"],
  ["Levítico", "17 16 17 35 19 30 38 36 24 20 47 8 59 57 33 34 16 30 37 27 24 33 44 23 55 46 34"],
  ["Números", "54 34 51 49 31 27 89 26 23 36 35 16 33 45 41 50 13 32 22 29 35 41 30 25 18 65 23 31 40 16 54 42 56 29 34 13"],
  ["Deuteronomio", "46 37 29 49 33 25 26 20 29 22 32 32 18 29 23 22 20 22 21 20 23 30 25 22 19 19 26 68 29 20 30 52 29 12"],
  ["Josué", "18 24 17 24 15 27 26 35 27 43 23 24 33 15 63 10 18 28 51 9 45 34 16 33"],
  ["Jueces", "36 23 31 24 31 40 25 35 57 18 40 15 25 20 20 31 13 31 30 48 25"],
  ["Rut", "22 23 18 22"],
  ["1 Samuel", "28 36 21 22 12 21 17 22 27 27 15 25 23 52 35 23 58 30 24 42 15 23 29 22 44 25 12 25 11 31 13"],
  ["2 Samuel", "27 32 39 12 25 23 29 18 13 19 27 31 39 33 37 23 29 33 43 26 22 51 39 25"],
  ["1 Reyes", "53 46 28 34 18 38 51 66 28 29 43 33 34 31 34 34 24 46 21 43 29 53"],
  ["2 Reyes", "18 25 27 44 27 33 20 29 37 36 21 21 25 29 38 20 41 37 37 21 26 20 37 20 30"],
  ["1 Crónicas", "54 55 24 43 26 81 40 40 44 14 47 40 14 17 29 43 27 17 19 8 30 19 32 31 31 32 34 21 30"],
  ["2 Crónicas", "17 18 17 22 14 42 22 18 31 19 23 16 22 15 19 14 19 34 11 37 20 12 21 27 28 23 9 27 36 27 21 33 25 33 27 23"],
  ["Esdras", "11 70 13 24 17 22 28 36 15 44"],
  ["Nehemías", "11 20 32 23 19 19 73 18 38 39 36 47 31"],
  ["Ester", "22 23 15 17 14 14 10 17 32 3"],
  ["Job", "22 13 26 21 27 30 21 22 35 22 20 25 28 22 35 22 16 21 29 29 34 30 17 25 6 14 23 28 25 31 40 22 33 37 16 33 24 41 30 24 34 17"],
  ["Salmos", "6 12 8 8 12 10 17 9 20 18 7 8 6 7 5 11 15 50 14 9 13 31 6 10 22 12 14 9 11 12 24 11 22 22 28 12 40 22 13 17 13 11 5 26 17 11 10 14 20 23 19 9 6 7 23 13 11 11 17 12 8 12 11 10 13 20 7 35 36 5 24 20 28 23 10 12 20 72 13 19 16 8 18 12 13 17 7 18 52 17 16 15 5 23 11 13 12 9 9 5 8 28 22 35 45 48 43 13 31 7 10 10 9 8 18 19 2 29 176 7 8 9 4 8 5 6 5 6 8 8 3 18 3 3 21 26 9 8 24 13 10 7 12 15 21 10 20 14 9 6"],
  ["Proverbios", "33 22 35 27 23 35 27 36 18 32 31 28 25 35 33 33 28 24 29 30 31 29 35 34 28 28 27 28 27 33 31"],
  ["Eclesiastés", "18 26 22 16 20 12 29 17 18 20 10 14"],
  ["Cantares", "17 17 11 16 16 13 13 14"],
  ["Isaías", "31 22 26 6 30 13 25 22 21 34 16 6 22 32 9 14 14 7 25 6 17 25 18 23 12 21 13 29 24 33 9 20 24 17 10 22 38 22 8 31 29 25 28 28 25 13 15 22 26 11 23 15 12 17 13 12 21 14 21 22 11 12 19 12 25 24"],
  ["Jeremías", "19 37 25 31 31 30 34 22 26 25 23 17 27 22 21 21 27 23 15 18 14 30 40 10 38 24 22 17 32 24 40 44 26 22 19 32 21 28 18 16 18 22 13 30 5 28 7 47 39 46 64 34"],
  ["Lamentaciones", "22 22 66 22 22"],
  ["Ezequiel", "28 10 27 17 17 14 27 18 11 22 25 28 23 23 8 63 24 32 14 49 32 31 49 27 17 21 36 26 21 26 18 32 33 31 15 38 28 23 29 49 26 20 27 31 25 24 23 35"],
  ["Daniel", "21 49 30 37 31 28 28 27 27 21 45 13"],
  ["Oseas", "11 23 5 19 15 11 16 14 17 15 12 14 16 9"],
  ["Joel", "20 32 21"],
  ["Amós", "15 16 15 13 27 14 17 14 15"],
  ["Abdías", "21"],
  ["Jonás", "17 10 10 11"],
  ["Miqueas", "16 13 12 13 15 16 20"],
  ["Nahúm", "15 13 19"],
  ["Habacuc", "17 20 19"],
  ["Sofonías", "18 15 20"],
  ["Hageo", "15 23"],
  ["Zacarías", "21 13 10 14 11 15 14 23 17 12 17 14 9 21"],
  ["Malaquías", "14 17 18 6"],
  ["Mateo", "25 23 17 25 48 34 29 34 38 42 30 50 58 36 39 28 27 35 30 34 46 46 39 51 46 75 66 20"],
  ["Marcos", "45 28 35 41 43 56 37 38 50 52 33 44 37 72 47 20"],
  ["Lucas", "80 52 38 44 39 49 50 56 62 42 54 59 35 35 32 31 37 43 48 47 38 71 56 53"],
  ["Juan", "51 25 36 54 47 71 53 59 41 42 57 50 38 31 27 33 26 40 42 31 25"],
  ["Hechos", "26 47 26 37 42 15 60 40 43 48 30 25 52 28 41 40 34 28 41 38 40 30 35 27 27 32 44 31"],
  ["Romanos", "32 29 31 25 21 23 25 39 33 21 36 21 14 23 33 27"],
  ["1 Corintios", "31 16 23 21 13 20 40 13 27 33 34 31 13 40 58 24"],
  ["2 Corintios", "24 17 18 18 21 18 16 24 15 18 33 21 14"],
  ["Gálatas", "24 21 29 31 26 18"],
  ["Efesios", "23 22 21 32 33 24"],
  ["Filipenses", "30 30 21 23"],
  ["Colosenses", "29 23 25 18"],
  ["1 Tesalonicenses", "10 20 13 18 28"],
  ["2 Tesalonicenses", "12 17 18"],
  ["1 Timoteo", "20 15 16 16 25 21"],
  ["2 Timoteo", "18 26 17 22"],
  ["Tito", "16 15 15"],
  ["Filemón", "25"],
  ["Hebreos", "14 18 19 16 14 20 28 13 28 39 40 29 25"],
  ["Santiago", "27 26 18 17 20"],
  ["1 Pedro", "25 25 22 19 14"],
  ["2 Pedro", "21 22 18"],
  ["1 Juan", "10 29 24 21 21"],
  ["2 Juan", "13"],
  ["3 Juan", "15"],
  ["Judas", "25"],
  ["Apocalipsis", "20 29 22 11 14 17 17 13 21 11 19 17 18 20 8 21 18 24 21 15 27 21"],
];
export const BOOKS = DATA.map((d) => d[0]);
const COUNTS = DATA.map((d) => d[1].split(" ").map(Number));
const plain = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.\s]+/g, " ").trim();
const KEYS = BOOKS.map(plain);

/** Books whose name starts with what was typed; "corin" and "1co" also find 1 Corintios. */
export function findBooks(text) {
  const q = plain(text); if (!q) return [];
  const tight = q.replace(/ /g, "");
  return KEYS.map((k, i) => [i, k.replace(/ /g, "").startsWith(tight) ? 0 : k.replace(/^\d /, "").startsWith(q) ? 1 : -1]).filter((x) => x[1] >= 0)
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((x) => x[0]);
}
export function format(r) {
  if (r.book == null) return "";
  if (!r.chapter) return BOOKS[r.book];
  const v = [...r.verses].sort((a, b) => a - b), parts = [];
  for (let i = 0; i < v.length; i++) { let j = i; while (v[j + 1] === v[j] + 1) j++; parts.push(j > i ? `${v[i]}-${v[j]}` : String(v[i])); i = j; }
  return `${BOOKS[r.book]} ${r.chapter}${parts.length ? ":" + parts.join(", ") : ""}`;
}
/** Reads "jn"-free text like "juan 3:2,5,7-9" → {book, chapter, verses}, or null when it is not a real place in the Bible. */
export function parse(text) {
  const m = /^\s*((?:[123]\s*)?[^\d:]+?)\s*(\d+)?\s*(?::\s*([\d\s,;-]+))?\s*$/.exec((text || "").replace(/[–—]/g, "-")); if (!m) return null;
  const hits = findBooks(m[1]), exact = KEYS.indexOf(plain(m[1])), book = exact >= 0 ? exact : hits.length === 1 ? hits[0] : null;
  if (book == null) return null;
  let chapter = m[2] ? Number(m[2]) : null; const verses = new Set();
  if (!chapter) return m[3] ? null : { book, chapter: null, verses };
  if (!COUNTS[book][chapter - 1]) return null;
  for (const p of (m[3] || "").split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
    const g = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(p); if (!g) return null;
    const a = Number(g[1]), b = Number(g[2] || g[1]); if (a < 1 || b < a || b > COUNTS[book][chapter - 1]) return null;
    for (let n = a; n <= b; n++) verses.add(n);
  }
  return { book, chapter, verses };
}

let seq = 0;
/** The field. Its value is a normal text input named "ref"; wireRef makes it work. */
export function refField(label, value, { required = false, readonly = false } = {}) {
  const id = "bref" + ++seq;
  return html`<div class="bref" data-bref><label class="field"><span class="field-label">${label}</span>
    <input name="ref" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}" value="${value || ""}" data-old="${value || ""}" placeholder="${t("brPh")}" ${required ? "required" : ""} ${readonly ? "readonly" : ""}></label>
    <ul class="bref-list" role="listbox" id="${id}" aria-label="${t("brBooks")}" hidden></ul><div class="bref-panel" hidden></div></div>`;
}
export function wireRef(root) {
  $$("[data-bref]", root).filter((b) => !b.dataset.on).forEach((box) => {
    box.dataset.on = "1";
    const input = $("input", box), list = $(".bref-list", box), panel = $(".bref-panel", box); if (input.readOnly) return;
    let r = { book: null, chapter: null, verses: new Set() }, at = -1;
    const closeList = () => { list.hidden = true; at = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
    const write = () => { input.value = format(r) + (r.chapter ? "" : " "); input.setCustomValidity(""); };
    const drawPanel = (chapters = !r.chapter) => {
      panel.hidden = r.book == null; if (r.book == null) return;
      const counts = COUNTS[r.book];
      if (counts.length === 1 && !r.chapter) { r.chapter = 1; chapters = false; write(); }
      const nums = Array.from({ length: chapters ? counts.length : counts[r.chapter - 1] }, (_, i) => i + 1);
      setHTML(panel, html`<div class="row between"><strong class="small">${chapters ? t("brChapter", { b: BOOKS[r.book] }) : t("brVerses", { c: `${BOOKS[r.book]} ${r.chapter}` })}</strong>
          <span class="row">${!chapters && counts.length > 1 ? html`<button type="button" class="ghost small-btn" data-ch>${t("brOther")}</button>` : ""}<button type="button" class="soft small-btn" data-ok>${t("brDone")}</button></span></div>
        ${chapters ? "" : html`<p class="muted small">${t("brHelp")}</p>`}
        <div class="bref-nums" role="group" aria-label="${chapters ? t("brChapterWord") : t("brVerseWord")}">${nums.map((n) => html`<button type="button" data-n="${n}" aria-pressed="${chapters ? n === r.chapter : r.verses.has(n)}">${n}</button>`)}</div>`);
      $("[data-ok]", panel).addEventListener("click", () => { panel.hidden = true; });
      const ch = $("[data-ch]", panel); if (ch) ch.addEventListener("click", () => { drawPanel(true); $("[data-n]", panel).focus(); });
      $$("[data-n]", panel).forEach((b) => b.addEventListener("click", () => { const n = Number(b.dataset.n);
        if (chapters) { if (n !== r.chapter) { r.chapter = n; r.verses = new Set(); } write(); drawPanel(false); $("[data-n]", panel).focus(); }
        else { if (r.verses.has(n)) r.verses.delete(n); else r.verses.add(n); b.setAttribute("aria-pressed", r.verses.has(n)); write(); } }));
    };
    const pick = (i) => { r = { book: i, chapter: null, verses: new Set() }; write(); closeList(); drawPanel(); $("[data-n]", panel).focus(); };
    const mark = () => { $$("li", list).forEach((li, i) => li.setAttribute("aria-selected", i === at)); const li = list.children[at]; if (li) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); } };
    const suggest = () => {
      input.setCustomValidity("");
      const typed = parse(input.value);
      if (typed && typed.chapter) { r = typed; closeList(); return drawPanel(false); }
      r = { book: null, chapter: null, verses: new Set() }; panel.hidden = true;
      const hits = findBooks(input.value.replace(/(\S)\s+\d[\d:,\s-]*$/, "$1")).slice(0, 8);
      if (!hits.length) return closeList();
      setHTML(list, html`${hits.map((i) => html`<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="false">${BOOKS[i]}</li>`)}`);
      $$("li", list).forEach((li) => { li.addEventListener("pointerdown", (e) => e.preventDefault()); li.addEventListener("click", () => pick(Number(li.dataset.i))); });
      list.hidden = false; at = 0; input.setAttribute("aria-expanded", "true"); mark();
    };
    input.addEventListener("input", suggest);
    input.addEventListener("focus", () => { const p = parse(input.value); if (p && p.chapter && panel.hidden) { r = p; drawPanel(false); } });
    input.addEventListener("blur", () => { closeList(); checkRef(input); });
    input.addEventListener("keydown", (e) => {
      if (list.hidden) { if (e.key === "Enter") { e.preventDefault(); panel.hidden = true; } return; }
      const n = list.children.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n; mark(); }
      else if (e.key === "Enter") { e.preventDefault(); if (at >= 0) pick(Number(list.children[at].dataset.i)); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeList(); }
    });
  });
}
/** True when the text is a real reference (or was already saved that way); it also tidies it. */
export function checkRef(input) {
  const v = input.value.trim(); input.setCustomValidity(""); if (!v || v === input.dataset.old) return true;
  const p = parse(v); if (p && p.chapter) { input.value = format(p); return true; }
  input.setCustomValidity(t("brBad")); return false;
}
