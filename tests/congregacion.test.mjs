// Browser test for Congregación with its stand-in database (congregacion/js/practice-db.js).
// Run: NODE_PATH=$(npm root -g) node tests/congregacion.test.mjs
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
const mock = fs.readFileSync(path.join(root, "congregacion/js/practice-db.js"), "utf8");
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
  await page.goto(base + "/congregacion/?" + query + hash);
  return { page, errors };
}
const calls = (page, kind) => page.evaluate((k) => window.__MOCK.calls.filter((c) => c[0] === k).map((c) => c[1]), kind);

// 1 sign-in with an email code
{ const { page, errors } = await open("out=1&role=member", "");
  await page.waitForSelector("#email-form");
  check("sign-in asks for the email, Google is secondary", await page.isVisible("#email-form input[type=email]") && await page.isVisible("#google-btn"));
  await page.fill("input[name=email]", "nadie@gmail.com"); await page.click("#email-form [type=submit]");
  await page.waitForSelector("#err:not([hidden])");
  check("unregistered email: told to ask the Local Secretary", (await page.textContent("#err")).includes("Secretario local"));
  await page.fill("input[name=email]", "Rosa.Hernandez@gmail.com"); await page.click("#email-form [type=submit]");
  await page.waitForSelector("#code-form:not([hidden])");
  check("code requested for the lower-case email", (await calls(page, "otp")).includes("rosa.hernandez@gmail.com"));
  check("code screen names the email and waits before resending", (await page.textContent("#help")).includes("rosa.hernandez@gmail.com") && await page.isDisabled("#resend"));
  await page.fill("input[name=code]", "000000"); await page.click("#code-form [type=submit]");
  await page.waitForSelector("#err:not([hidden])");
  check("wrong code explained", (await page.textContent("#err")).includes("código"));
  await page.fill("input[name=code]", "123456"); await page.click("#code-form [type=submit]");
  await page.waitForSelector(".greet");
  check("right code signs in and greets the sister", (await page.textContent(".greet")).includes("hermana Rosa"));
  check("sign-in: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 2 a member
{ const { page, errors } = await open("practica=1&role=member");
  await page.waitForSelector(".cg-hero");
  check("member home shows the church and service times", (await page.textContent(".cg-hero")).includes("Oakland") && (await page.textContent(".cg-hero")).includes("Sábado"));
  check("member is asked to take part in a sociedad's service", (await page.textContent("#duties")).includes("Superintendente · Sociedad Femenil"));
  await page.click("#duties [data-yes]"); await page.waitForSelector("#duties .badge.ok"); check("member accepts from Congregación", (await page.evaluate(() => window.__MOCK.calls.filter((c) => c[0] === "duty")))[0][1].p_accept === true);
  check("member sees no administration menu", (await page.locator(".side [data-nav]").count()) === 4 && !(await page.isVisible(".tag-admin")));
  check("member sees church, national and own-society news, not other societies'", (await page.textContent("#view")).includes("Santa Cena") && (await page.textContent("#view")).includes("Ayuno nacional") && !(await page.textContent("#view")).includes("Convivio juvenil"));
  await page.click('.side [data-nav="perfil"]'); await page.waitForSelector(".fam");
  const prof = await page.textContent("#view");
  check("profile: own data, baptism, society, family and leaders", prof.includes("88 Fruitvale") && prof.includes("2003") && prof.includes("Sociedad Femenil") && prof.includes("Samuel") && prof.includes("Abigail") && prof.includes("Daniel Pérez"));
  check("profile shows a leader's public email only", prof.includes("encargado@iddioakland.org") && !prof.includes("juvenil@iddioakland.org"));
  await page.click("#fix"); await page.waitForSelector("dialog[open] #ff");
  await page.click("dialog [type=submit]");
  check("empty correction not sent", (await calls(page, "correction")).length === 0 && await page.isVisible("dialog #ferr"));
  await page.fill("dialog textarea", "Mi teléfono nuevo es (510) 555-0199."); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]")); await page.waitForSelector(".req");
  check("correction request sent and listed as pending", (await calls(page, "correction")).length === 1 && (await page.textContent("#view")).includes("Pendiente"));
  await page.click('.side [data-nav="oracion"]'); await page.waitForSelector("#pf");
  await page.fill("#pf textarea", "Por mi hijo Samuel, que empieza en una escuela nueva."); await page.check("#pf input[name=only]"); await page.click("#pf [type=submit]");
  await page.waitForFunction(() => document.querySelectorAll(".req").length === 2);
  const sent = (await calls(page, "prayer"))[0];
  check("prayer request sent, only for the Encargado", sent && sent.p_only_encargado === true && sent.p_body.includes("Samuel"));
  check("leader's note on an earlier request is shown", (await page.textContent("#view")).includes("Estamos orando cada día"));
  await page.click("[data-answered]"); await page.fill("dialog textarea", "Ya entró con buenas calificaciones."); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("member marks a request answered with a testimony", (await calls(page, "answered")).length === 1);
  await page.goto(base + "/congregacion/?practica=1&role=member#/miembros"); await page.waitForSelector("#view .ann, #view .cg-hero");
  check("member cannot open an administration page", !(await page.textContent("#page-title")).includes("Miembros"));
  check("member: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 3 Secretario local: writes an announcement; the Encargado approves it
{ const { page, errors } = await open("practica=1&role=secretario");
  await page.waitForSelector(".kpis");
  check("administrator sees the attention counters", (await page.textContent(".kpis")).includes("Correcciones"));
  check("administration menu shown", (await page.locator(".side [data-nav]").count()) === 8);
  await page.click('.side [data-nav="publicar"]'); await page.waitForSelector("#new");
  await page.click("#new"); await page.waitForSelector("dialog[open] #af");
  await page.fill("dialog input[name=title]", "Limpieza del templo"); await page.fill("dialog textarea[name=body]", "Domingo 8:00 a. m. Traer guantes.");
  await page.selectOption("dialog select[name=soc]", "varonil");
  await page.click("dialog button[name=send]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const saved = (await calls(page, "ann_save")).at(-1);
  check("secretary's announcement saved for the church and Varonil", saved.organization_id === "o-oak" && saved.society_subtype === "varonil");
  await page.waitForSelector("[data-ann]");
  check("secretary's announcement waits for the Encargado", (await page.locator("[data-ann]", { hasText: "Limpieza" }).textContent()).includes("Por aprobar"));
  await page.click('.side [data-nav="peticiones"]'); await page.waitForSelector(".pills");
  const pr = await page.textContent("#view");
  check("Secretario sees shared prayer requests, not 'only Encargado' ones", pr.includes("salud de mi mamá") && !pr.includes("trabajo estable"));
  await page.click('a[href="#/peticiones/correcciones"]'); await page.waitForSelector("[data-fix]");
  await page.click('[data-fix="declined"]'); await page.click("dialog [type=submit]");
  check("declining a correction needs a reason", await page.isVisible("dialog #nerr"));
  await page.fill("dialog textarea", "El registro de bautismo dice 1997."); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("correction declined with the reason", (await calls(page, "correction_mark")).some((c) => c.p_status === "declined" && c.p_note.includes("1997")));
  await page.click('.side [data-nav="miembros"]'); await page.waitForSelector("#tbl table");
  check("members of Oakland listed, read-only", (await page.locator("#tbl tbody tr").count()) >= 10 && !(await page.textContent("#view")).includes("Ruth Medina"));
  await page.selectOption("select[name=society]", "juvenil"); await page.waitForFunction(() => document.querySelectorAll("#tbl tbody tr").length === 3);
  check("filter by society (youth)", true);
  await page.locator("#tbl tbody tr", { hasText: "Luis" }).click(); await page.waitForSelector("dialog[open] .dl");
  check("history shows a past position with dates", (await page.textContent("dialog[open]")).includes("Terminó su periodo"));
  await page.keyboard.press("Escape");
  await page.click('.side [data-nav="directorio"]'); await page.waitForSelector("#res table");
  check("directory opens on my church with its Encargado", (await page.textContent("#res")).includes("Daniel Pérez") && !(await page.textContent("#res")).includes("Joel Navarro"));
  await page.selectOption("select[name=church]", ""); await page.waitForFunction(() => document.querySelector("#res").textContent.includes("Joel Navarro"));
  check("directory across my zone", (await page.textContent("#res")).includes("Caleb Ibarra"));
  await page.selectOption("select[name=subtype]", "juvenil"); await page.waitForFunction(() => !document.querySelector("#res").textContent.includes("Joel"));
  check("directory by society finds counterparts", (await page.textContent("#res")).includes("Ana Morales"));
  check("secretary: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 4 Encargado local: approves, sees private prayer requests
{ const { page, errors } = await open("practica=1&role=encargado", "#/publicar");
  await page.waitForSelector("[data-approve]");
  await page.locator("[data-ann]", { hasText: "Sociedad Femenil" }).locator("[data-approve]").click();
  await page.waitForFunction(() => [...document.querySelectorAll("[data-ann]")].some((b) => b.textContent.includes("Sociedad Femenil") && b.textContent.includes("Publicado")));
  check("Encargado's approval publishes a church announcement", (await calls(page, "ann_approve")).length === 1);
  await page.click("#new"); await page.fill("dialog input[name=title]", "Vigilia"); await page.fill("dialog textarea[name=body]", "Viernes 9:00 p. m.");
  await page.click("dialog button[name=send]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.waitForSelector("[data-ann]:has-text('Vigilia')");
  check("Encargado's own announcement is published at once", (await page.locator("[data-ann]", { hasText: "Vigilia" }).textContent()).includes("Publicado"));
  await page.click('.side [data-nav="peticiones"]'); await page.waitForSelector("[data-mark]");
  check("Encargado sees the 'only Encargado' request", (await page.textContent("#view")).includes("trabajo estable"));
  await page.locator(".req", { hasText: "trabajo estable" }).locator('[data-mark="praying"]').click();
  await page.fill("dialog textarea", "Oramos por usted, hermano."); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("Encargado answers with a note", (await calls(page, "prayer_mark")).some((c) => c.p_status === "praying" && c.p_note.includes("Oramos")));
  check("encargado: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 5 Secretario de zona: summary by church; society secretary: only her society
{ const { page, errors } = await open("practica=1&role=zone", "#/miembros");
  await page.waitForSelector("#sum:not([hidden]) table");
  check("zone sees a summary per church with totals", (await page.locator("#sum tbody tr").count()) === 4 && (await page.textContent("#sum")).includes("Total"));
  check("zone member list spans its churches", (await page.textContent("#tbl")).includes("Oakland") && (await page.textContent("#tbl")).includes("Lodi"));
  await page.click('.side [data-nav="publicar"]'); await page.waitForSelector("[data-ann]");
  check("zone sees church announcements in its zone", (await page.textContent("#view")).includes("Santa Cena"));
  check("zone: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }
{ const { page, errors } = await open("practica=1&role=society", "#/miembros");
  await page.waitForSelector("#tbl table");
  const txt = await page.textContent("#tbl");
  check("society secretary sees only her society's members", txt.includes("Luis") && txt.includes("Daniela") && !txt.includes("Rosa"));
  await page.click('.side [data-nav="publicar"]'); await page.click("#new"); await page.waitForSelector("dialog[open] #af");
  check("society announcement: no society picker (it is already one)", await page.isHidden("dialog #socwrap"));
  await page.keyboard.press("Escape");
  check("society: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

// 6 phone layout and English
{ const { page, errors } = await open("practica=1&role=member", "#/inicio", { width: 390, height: 844 });
  await page.waitForSelector(".tabbar");
  check("phone: bottom bar with 4 tabs, no side menu", await page.isVisible(".tabbar") && !(await page.isVisible(".side")) && (await page.locator(".tabbar [data-nav]").count()) === 4);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("phone: nothing wider than the screen", overflow <= 1, String(overflow));
  await page.click("#profile-btn"); await page.click('[data-lang="en"]'); await page.waitForSelector(".greet");
  check("English switch", (await page.textContent(".greet")).includes("sister Rosa") && (await page.textContent("#page-title")) === "Home");
  check("phone: no errors", !errors.length, errors.join(" | "));
  await page.context().close(); }

check("practice never contacts the real database", realDb === 0, `(${realDb})`);
await browser.close(); srv.close();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
