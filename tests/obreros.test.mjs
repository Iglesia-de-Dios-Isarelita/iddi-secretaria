// Browser test for Obreros with its stand-in database (obreros/js/practice-db.js).
// Run: NODE_PATH=$(npm root -g) node tests/obreros.test.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root, "vercel.json"))).headers[0].headers.map((h) => [h.key, h.value]));
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { ...headers, "Content-Type": mime[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, ok)); const base = `http://localhost:${srv.address().port}`;
const mock = fs.readFileSync(path.join(root, "obreros/js/practice-db.js"), "utf8");
const results = []; const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };
const browser = await chromium.launch({ executablePath: fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined });
let realDb = 0;

async function open(query, hash = "#/inicio", viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "text/javascript", body: mock }));   // signed-out tests use the stand-in as "supabase-js"
  await page.route("**/*.supabase.co/**", (r) => { realDb++; r.abort(); });
  await page.route(/iglesiadediosisraelita\.org|vercel-storage\.com/, (r) => r.abort());
  await page.goto(base + (query.startsWith("/") ? query : "/obreros/?" + query) + (query.startsWith("/") ? "" : hash));
  return { page, errors };
}
const calls = (page, kind) => page.evaluate((k) => window.__MOCK.calls.filter((c) => c[0] === k).map((c) => c[1]), kind);

// 1 sign-in: Google with the church email, plus practice
{ const { page, errors } = await open("out=1&role=obrero", "");
  await page.waitForSelector("#google-btn");
  check("sign-in: Google button and practice", await page.isVisible("#google-btn") && await page.isVisible("#practice-btn"));
  await page.click("#google-btn");
  check("Google sign-in starts", await page.evaluate(() => window.__signInCalled === true));
  check("sign-in: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 2 the obrero on a computer: credential, preaching, notices
{ const { page, errors } = await open("practica=1&role=obrero");
  await page.waitForSelector(".cred");
  const cred = await page.textContent(".cred");
  check("credential: name, rank, church, active", cred.includes("Daniel Pérez") && cred.includes("Diácono") && cred.includes("Oakland") && cred.includes("Activo"));
  check("greeting", (await page.textContent(".greet")).includes("hermano Daniel"));
  check("next preaching waits for an answer", await page.isVisible("[data-accept]"));
  check("badge on Inicio for the preaching to answer", (await page.textContent('.side [data-count="inicio"]')) === "1");
  await page.click("[data-decline]"); await page.click("#dec-form [type=submit]");
  check("declining needs a reason", (await calls(page, "answer")).length === 0);
  await page.keyboard.press("Escape");
  await page.click("[data-accept]"); await page.waitForSelector(".toast");
  check("accept sends the answer", (await calls(page, "answer")).some((a) => a.p_accept === true && a.p_id === "a-1"));
  await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "calendar"));
  check("accepting adds it to Google Calendar", (await calls(page, "calendar")).some((a) => a.id === "a-1" && !a.remove));
  await page.waitForFunction(() => !document.querySelector("[data-accept]"));
  check("after accepting: no answer buttons", !(await page.isVisible("[data-accept]")));
  check("notices listed, unread marked", (await page.locator("ul.list li.unread").count()) >= 1);
  await page.click("#cred-code"); await page.waitForSelector("dialog .cred-id");
  check("credential code opens", /OB-[0-9A-F]{6}/.test(await page.textContent("dialog .cred-id")));
  await page.keyboard.press("Escape");
  check("home: no errors", !errors.length, errors.join(" | "));

  // agenda
  await page.click('.side [data-nav="agenda"]'); await page.waitForSelector(".week");
  check("agenda: 7 days in the week strip", (await page.locator(".week .day").count()) === 7);
  check("agenda: coming dates listed", (await page.locator(".preach").count()) >= 3);
  check("agenda: dates already on the calendar say so", (await page.textContent("#view")).includes("En su calendario"));
  await page.click("[data-cal]"); await page.waitForSelector(".toast");
  check("add a confirmed date to the calendar by hand", (await calls(page, "calendar")).some((a) => a.id === "a-3"));
  await page.click("#add-away"); await page.waitForSelector("#away-form");
  await page.click("#away-form [type=submit]"); await page.waitForSelector(".toast");
  check("not-available days saved", (await calls(page, "unavailable")).length === 1);

  // requests
  await page.click('.side [data-nav="solicitudes"]'); await page.waitForSelector("ol.steps");
  const st = await page.textContent("#view");
  check("move shows each step: signed, waiting, after", st.includes("Firmó Salomón") && st.includes("Esperando firma") && st.includes("Zona Noroeste"));
  await page.click("#fab"); await page.waitForSelector(".opts");
  await page.click('[data-go="salida"]'); await page.waitForSelector("#sal-form");
  await page.selectOption("#sal-form [name=visiting]", "o-lodi");
  const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await page.fill("#sal-form [name=from]", d); await page.fill("#sal-form [name=to]", d);
  await page.click("#sal-form [type=submit]"); await page.waitForSelector(".toast");
  check("Notificar Salida sent with the visited church", (await calls(page, "salida")).some((a) => a.p_kind === "visita" && a.p_visiting === "o-lodi"));
  await page.click("#fab"); await page.click('[data-go="traslado"]'); await page.waitForSelector("#mv-form");
  await page.selectOption("#mv-form [name=to]", "o-sv1"); await page.click("#mv-form [type=submit]"); await page.waitForSelector(".toast.bad");
  check("second move refused while one is open", (await page.textContent(".toast.bad")).includes("traslado"));
  await page.keyboard.press("Escape");

  // file
  await page.click('.side [data-nav="expediente"]'); await page.waitForSelector(".ladder");
  check("file: rank ladder at Diácono", (await page.textContent(".rung.on")).includes("Diácono"));
  const fv = await page.textContent("#view");
  check("file: certificate and documents with review status", fv.includes("IDDI-7F3A92C1D0") && fv.includes("En revisión") && fv.includes("Aprobado"));
  await page.click("#up"); await page.setInputFiles("#up-form [name=file]", { name: "matrimonio.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.selectOption("#up-form [name=type]", "doc_marriage"); await page.click("#up-form [type=submit]"); await page.waitForSelector(".toast");
  check("document uploaded and waits for review", (await calls(page, "upload")).some((a) => a.doc_type === "doc_marriage"));

  // more
  await page.click('.side [data-nav="mas"]'); await page.waitForSelector("#dir li");
  await page.fill("#q", "marcos");
  check("may they preach: suspended obrero shows it", (await page.textContent("#dir")).includes("Suspendido"));
  await page.fill("#q", "pedro");
  check("may they preach: active obrero shows it", (await page.textContent("#dir")).includes("Puede predicar"));
  check("library shows his zone's and country's documents", (await page.textContent("#biblioteca")).includes("CN-2026-004"));
  await page.click('[data-cat="leccion"]'); await page.waitForSelector("#biblioteca");
  check("library filter by kind", (await page.textContent("#biblioteca")).includes("Escuela Sabática") && !(await page.textContent("#biblioteca")).includes("CN-2026-004"));
  check("computer: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 3 suspended and not registered
{ const { page, errors } = await open("practica=1&role=suspended");
  await page.waitForSelector(".login-card h1");
  check("suspended obrero sees the suspension, not the app", (await page.textContent(".login-card h1")).includes("suspendida") && !(await page.isVisible(".shell")));
  await page.context().close(); }
{ const { page } = await open("practica=1&role=none");
  await page.waitForSelector(".login-card h1");
  check("someone who is not an obrero is told to ask the Secretario local", (await page.textContent(".login-card")).includes("Secretario local"));
  await page.context().close(); }

// 4 phone
{ const { page, errors } = await open("practica=1&role=laico", "#/inicio", { width: 390, height: 844 });
  await page.waitForSelector(".tabbar");
  check("phone: bottom bar with round Inicio and 4 tabs", await page.isVisible(".tab-home") && (await page.locator(".tabbar .tab").count()) === 4 && !(await page.isVisible(".side")));
  check("phone: Laico credential", (await page.textContent(".cred")).includes("Laico"));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("phone: nothing wider than the screen", overflow <= 1, String(overflow));
  await page.click('.tabbar [data-nav="solicitudes"]'); await page.waitForSelector("#fab");
  const fab = await page.locator("#fab").boundingBox(), bar = await page.locator(".tabbar").boundingBox();
  check("phone: + button sits above the bottom bar", fab.y + fab.height <= bar.y);
  await page.click("#profile-btn"); await page.click('[data-lang="en"]'); await page.waitForSelector(".greet");
  check("English switch", (await page.textContent(".greet")).includes("brother Luis") && (await page.textContent("#page-title")) === "Requests");
  await page.screenshot({ path: "/tmp/ob-phone.png" });
  check("phone: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 5 anonymous feedback page (QR at a promotion visit)
{ const { page, errors } = await open("/obreros/opinion/?practica=1&c=demo");
  await page.waitForSelector("#fb");
  check("feedback: obrero, rank and four questions, no name field", (await page.textContent("main")).includes("Luis Castro") && (await page.locator("#fb textarea").count()) === 4 && !(await page.isVisible("[name=name]")));
  await page.click("#fb [type=submit]");
  check("feedback: at least one answer needed", await page.isVisible("#err"));
  await page.fill("#fb [name=a0]", "Buen testimonio"); await page.click("#fb [type=submit]"); await page.waitForSelector(".note");
  const sent = await calls(page, "feedback");
  check("feedback sent anonymously", sent.length === 1 && sent[0].p_name === null && sent[0].p_answers[0].a === "Buen testimonio");
  check("feedback: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }
{ const { page } = await open("/obreros/opinion/?practica=1&c=old");
  await page.waitForSelector(".note");
  check("feedback: closed outside the visit day", (await page.textContent("main")).includes("cerrado"));
  await page.context().close(); }

check("practice never contacts the real database", realDb === 0, `(${realDb})`);
await browser.close(); srv.close();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
