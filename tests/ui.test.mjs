// Browser test with a stand-in database (js/practice-db.js). Run: NODE_PATH=$(npm root -g) node tests/ui.test.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root, "vercel.json"))).headers[0].headers.map((h) => [h.key, h.value]));
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { ...headers, "Content-Type": mime[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, ok)); const base = `http://localhost:${srv.address().port}`;
const mock = fs.readFileSync(path.join(root, "js/practice-db.js"), "utf8");
const results = []; const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };
const browser = await chromium.launch({ executablePath: fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined });

async function open(query, hash = "", viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("iddi.splash", "1"); localStorage.clear(); } catch (e) {} });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "text/javascript", body: mock }));
  await page.route(/iglesiadediosisraelita\.org|vercel-storage\.com/, (r) => r.abort());
  // stand-in for the Google Drive connector
  await page.route("**/functions/v1/drive?**", async (r) => {
    const u = new URL(r.request().url()), a = u.searchParams.get("action");
    const hasAuth = (r.request().headers().authorization || "").startsWith("Bearer ");
    await page.evaluate(([a, h, body]) => window.__MOCK.calls.push(["drive", { action: a, auth: h, body }]), [a, hasAuth, a === "upload" ? (r.request().postData() || "").slice(0, 2000) : ""]).catch(() => {});
    if (!hasAuth) return r.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Not allowed"}' });
    if (a === "upload") return r.fulfill({ contentType: "application/json", body: '{"file_id":"11111111-2222-3333-4444-555555555555"}' });
    if (a === "open") return r.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
    return r.fulfill({ contentType: "application/json", body: '{"ok":true}' });
  });
  await page.goto(base + "/?" + query + hash);
  return { page, errors };
}
const calls = (page, kind) => page.evaluate((k) => window.__MOCK.calls.filter((c) => c[0] === k).map((c) => c[1]), kind);

// 1 signed out
{ const { page, errors } = await open("out=1"); await page.waitForSelector("#google-btn");
  check("sign-in shows the Google button", true); check("sign-in: no errors", !errors.length, errors.join(" | ")); }

// 2 person without a position
{ const { page } = await open("role=none"); await page.waitForSelector(".login-card h1");
  check("no position → no-access message", (await page.textContent(".login-card")).includes("jerarquía")); }

// 3 Secretario local of Oakland
const { page, errors } = await open("role=local");
await page.waitForSelector(".kpis");
check("home greets the brother", (await page.textContent(".greet")).includes("hermano Salomón"));
check("home counts members and vacant positions", (await page.textContent(".kpis")).includes("5") && (await page.textContent(".kpis")).includes("vacantes"));
check("Secretario local: Inicio, Personas, Obreros, Cultos, Correspondencia, Informes and Ajustes, with the church logo", (await page.locator(".side .nav > [data-group], .side .nav-sec").count()) === 7 && (await page.locator(".side img[data-logo]").getAttribute("src")).includes("emblem"));
await page.click('.side [data-group="personas"]'); await page.waitForSelector("#tbl table");
check("sub-menu pills under Personas", (await page.locator("#subnav .pill").count()) === 5);
check("Estructura hidden for a local secretary", !(await page.textContent("#subnav")).includes("estructura"));
check("members list shows only Oakland", (await page.locator("#tbl tbody tr").count()) === 5 && !(await page.textContent("#tbl")).includes("Pedro"));
check("30+ youth flagged to move society", (await page.textContent("#tbl")).includes("Puede pasar"));
await page.fill("input[name=q]", "mar"); await page.waitForFunction(() => document.querySelectorAll("#tbl tbody tr").length === 1);
check("search filters the list", true);
await page.fill("input[name=q]", "");
await page.click("#new"); await page.waitForSelector("dialog[open] #pf");
check("form opens in a native modal dialog", await page.evaluate(() => document.querySelector("dialog.dlg").matches(":modal")));
await page.click("dialog [type=submit]");
check("empty required names are not sent", (await calls(page, "person_save")).length === 0);
await page.fill("dialog input[name=first_name]", "Rut"); await page.fill("dialog input[name=last_name]", "León");
await page.selectOption("dialog select[name=sex]", "F"); await page.fill("dialog input[name=birth_date]", "2015-04-02");
await page.selectOption("dialog select[name=family_id]", "__new"); await page.fill("dialog input[name=new_family]", "Familia León");
await page.check("dialog input[name=soc][value=s-oakland-infantil]");
await page.setInputFiles("dialog input[name=photo]", { name: "rut.jpg", mimeType: "image/jpeg", buffer: Buffer.from("x") });
await page.click("dialog [type=submit]");
check("photo without consent is refused", await page.locator("dialog #err").isVisible() && (await page.textContent("dialog #err")).includes("permiso"));
await page.check("dialog input[name=consent]"); await page.click("dialog [type=submit]");
await page.waitForFunction(() => !document.querySelector("dialog[open]"));
const saved = (await calls(page, "person_save")).at(-1);
check("member saved with church, family and details", saved.church_id === "o-oak" && saved.first_name === "Rut" && /^f-/.test(saved.family_id) && saved.birth_date === "2015-04-02");
const drv = (await calls(page, "drive")).find((c) => c.action === "upload");
check("photo goes to Google Drive, signed in, as a photo of this person", !!drv && drv.auth && drv.body.includes('name="purpose"') && drv.body.includes("photo") && drv.body.includes(saved.id || "p-"));
check("photo recorded on the person as a Drive file, with consent", (await calls(page, "photo")).some((p) => p.p_path === "file:11111111-2222-3333-4444-555555555555" && p.p_consent));
check("society membership saved", (await calls(page, "membership")).some((m) => m.p_org === "s-oakland-infantil" && m.p_on));
await page.waitForFunction(() => document.querySelectorAll("#tbl tbody tr").length === 6);
check("new member appears in the list", true);
await page.locator("#tbl tbody tr", { hasText: "León" }).first().click(); await page.waitForSelector(".person-head");
check("member's own page opens", (await page.textContent(".person-head h2")).includes("Rut León") && (await page.textContent("#view")).includes("Familia"));
await page.click("#edit"); await page.waitForSelector("dialog[open] #pf");
await page.waitForSelector('dialog[open] img[src^="blob:"]', { timeout: 5000 }).catch(() => {});
check("saved photo is shown from Drive", (await page.locator('dialog[open] img[src^="blob:"], .ph-photo[src^="blob:"]').count()) >= 1 && (await calls(page, "drive")).some((c) => c.action === "open" && c.auth));
await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));

await page.click('#subnav a[href$="sociedades"]'); await page.waitForSelector("[data-org]");
check("four societies shown", (await page.locator("[data-org]").count()) === 4);
await page.click('[data-org="s-oakland-varonil"]'); await page.waitForSelector("dialog[open] #add");
await page.selectOption("dialog select[name=person]", "p-me"); await page.click("dialog #add [type=submit]");
await page.waitForFunction(() => !document.querySelector("dialog[open]"));
check("person added to a society", (await calls(page, "membership")).some((m) => m.p_org === "s-oakland-varonil" && m.p_person === "p-me"));

await page.click('#subnav a[href$="directiva"]'); await page.waitForSelector(".list");
check("secretary sees the board read-only", (await page.locator("[data-assign]").count()) === 0 && (await page.textContent("main")).includes("Solo el Encargado"));
await page.click('#subnav a[href$="directorio"]'); await page.waitForSelector("#res");
await page.selectOption("select[name=subtype]", "juvenil"); await page.waitForFunction(() => document.querySelector("#res").textContent.includes("juvenil@"));
check("directory finds the Juvenil secretary", true);
await page.click('.side [data-group="informes"]'); await page.click('#subnav a[href$="portal"]'); await page.waitForSelector(".soon");
check("later sections say which release brings them", (await page.textContent(".soon")).includes("entrega 5"));
// profile menu: name, preferences, feedback
await page.click("#profile-btn"); await page.waitForSelector("#profile-pop:not([hidden])");
check("profile menu shows name, email and position", (await page.textContent(".pp-head")).includes("Salomón Hernández") && (await page.textContent(".pp-head")).includes("me@iddioakland.org"));
await page.click("#pp-name"); await page.waitForSelector("dialog[open] #nf");
await page.fill("dialog input[name=first]", "Salomón J."); await page.click("dialog [type=submit]");
await page.waitForFunction(() => !document.querySelector("dialog[open]"));
check("my name saved", (await calls(page, "name")).some((a) => a.p_first === "Salomón J." && a.p_sex === "M") && (await page.textContent(".pname")).includes("Salomón J."));
await page.click("#profile-btn"); await page.click("#pp-prefs");
await page.click('[data-theme-set="dark"]');
check("night mode applies and is saved to the account", (await page.evaluate(() => document.documentElement.dataset.theme)) === "dark" && (await calls(page, "prefs")).some((a) => a.p_appearance === "dark"));
await page.click('[data-accent-set="purple"]');
check("screen colour applies", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--blue").trim())) === "#A78BFA");
await page.screenshot({ path: "/tmp/r1-menu.png" });
await page.click('[data-theme-set="auto"]'); await page.click('[data-accent-set="blue"]');
await page.click('#profile-pop [data-lang="en"]'); await page.waitForFunction(() => document.querySelector('.side [data-group="personas"] .lab').textContent === "People");
check("English menu, saved to the account", (await calls(page, "prefs")).some((a) => a.p_language === "en"));
check("menu stays open on Preferences after changing language", await page.isVisible("#pp-prefs-box"));
await page.keyboard.press("Escape"); check("Esc closes the profile menu", await page.isHidden("#profile-pop"));
await page.click("#profile-btn"); await page.click("#pp-fb"); await page.waitForSelector("dialog[open] #fb");
await page.click("dialog #fb [type=submit]");
check("feedback needs a subject", await page.isVisible("#fb-err"));
await page.fill("dialog input[name=subject]", "Need a wedding date"); await page.fill("dialog textarea[name=message]", "Please add it to members."); await page.click("dialog #fb [type=submit]");
await page.waitForFunction(() => !document.querySelector("dialog[open]"));
check("feedback sent with the screen it came from", (await calls(page, "feedback")).some((a) => a.p_subject === "Need a wedding date" && a.p_page && a.p_org === "o-oak"));
check("inbox hidden for a local secretary", !(await page.isVisible('#subnav a[href$="comentarios"]')));
check("local secretary run: no errors", !errors.length, errors.join(" | "));
await page.screenshot({ path: "/tmp/r1-local.png", fullPage: true });

// 4 Encargado local: names his board, not the Suplente
{ const { page, errors } = await open("role=enc", "#/personas/directiva"); await page.waitForSelector(".list");
  check("account preferences follow the person (English, night, green)", (await page.evaluate(() => [document.documentElement.lang || "", document.documentElement.dataset.theme, document.documentElement.dataset.accent].join())) .includes("dark,green") && (await page.textContent('.side [data-group="personas"] .lab')) === "People");
  check("encargado cannot name Encargado/Suplente", (await page.locator('[data-assign^="o-oak|encargado"], [data-assign^="o-oak|suplente"]').count()) === 0);
  await page.click('[data-assign="o-oak|tesorero"]'); await page.waitForSelector("dialog[open] #af");
  await page.selectOption("dialog select[name=person]", "p-marta"); await page.fill("dialog input[name=email]", "tesorero@iddioakland.org"); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("encargado names the Tesorero", (await calls(page, "assign")).some((a) => a.title === "tesorero" && a.person_id === "p-marta"));
  await page.waitForSelector('[data-end]'); await page.locator("[data-end]").first().click(); await page.waitForSelector("dialog[open] #ef");
  await page.click("dialog [type=submit]");
  check("ending a position needs a reason", await page.locator("dialog[open]").count() === 1);
  await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("Esc closes the dialog", true);
  check("encargado run: no errors", !errors.length, errors.join(" | ")); }

// 5 Secretario de zona
{ const { page, errors } = await open("role=zone"); await page.waitForSelector("#church-pick");
  check("zone gets a church picker", (await page.locator("#church-pick option").count()) === 2);
  await page.click('.side [data-group="obreros"]'); await page.waitForFunction(() => location.hash.includes("obreros")); await page.evaluate(() => { location.hash = "#/obreros/encargados"; });
  await page.waitForFunction(() => location.hash.includes("encargados") && document.querySelector("#view table"));
  await page.waitForFunction(() => document.querySelector("#view tbody") && document.querySelector("#view tbody").textContent.includes("Daniel"), null, { timeout: 8000 }).catch(() => {});
  check("Encargados view lists the zone's churches", (await page.locator("#view tbody tr").count()) === 2 && (await page.textContent("#view tbody")).includes("Daniel Pérez"));
  await page.locator('[data-church="o-lodi"]').click(); await page.waitForSelector('[data-assign="o-lodi|encargado"]');
  await page.click('[data-assign="o-lodi|encargado"]'); await page.selectOption("dialog select[name=person]", "p-pedro");
  check("zone sees the national-notice note", (await page.textContent("dialog")).includes("nacional"));
  await page.click("dialog [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("zone names the Lodi Encargado and national is notified", (await calls(page, "assign")).some((a) => a.organization_id === "o-lodi" && a.title === "encargado") && await page.evaluate(() => window.__MOCK.notifications.length === 1));
  await page.click('.side [data-group="personas"]'); await page.click('#subnav a[href$="estructura"]'); await page.waitForSelector("[data-add]");
  await page.click("[data-add]"); await page.fill("dialog input[name=name]", "Madera"); await page.fill("dialog textarea[name=service_times]", "Sábado 10:00"); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => document.querySelector("main").textContent.includes("Madera"));
  check("zone adds a church", (await calls(page, "org_save")).some((o) => o.name === "Madera" && o.parent_id === "o-zsw"));
  check("zone run: no errors", !errors.length, errors.join(" | ")); }

// 5b Master reads the feedback inbox
{ const { page, errors } = await open("role=master", "#/informes/comentarios"); await page.waitForSelector(".fb-item");
  check("master sees the feedback inbox", (await page.textContent(".fb-list")).includes("Agregar fecha de boda"));
  await page.click('[data-set="fb-1|done"]'); await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "fbstatus"));
  check("master marks feedback solved", true);
  check("master: no name button without a member record", (await page.locator("#pp-name").count()) === 0);
  check("master run: no errors", !errors.length, errors.join(" | ")); }

// 6 Society secretary
{ const { page, errors } = await open("role=society", "#/personas/miembros"); await page.waitForSelector("[data-own] .bd-card");
  check("society secretary lands on her own society, not the church member list", (await page.locator("[data-own]").count()) === 1 && (await page.locator("#tbl").count()) === 0);
  check("society secretary's menu: no Obreros, Correspondencia or Informes", !(await page.isVisible('.side [data-group="obreros"]')) && !(await page.isVisible('.side [data-group="correspondencia"]')) && !(await page.isVisible('.side [data-group="informes"]')));
  check("society run: no errors", !errors.length, errors.join(" | ")); }

// 7 phone
{ const { page, errors } = await open("role=local", "#/personas/miembros", { width: 390, height: 844 }); await page.waitForSelector("#tbl table");
  check("phone: no sideways scroll", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)));
  await page.screenshot({ path: "/tmp/r1-phone.png" });
  check("phone: no errors", !errors.length, errors.join(" | ")); }

// 9 history, access and settings, full Inicio
{ const { page, errors } = await open("role=local", "#/inicio"); await page.waitForSelector(".kpis");
  check("Inicio: this week, notices and recent changes", (await page.textContent("#view")).includes("Esta semana") && (await page.textContent("#view")).includes("Cambios recientes"));
  await page.goto(base + "/?role=local#/personas/miembros"); await page.waitForSelector("#tbl table");
  await page.locator("#tbl tbody tr", { hasText: "Marta" }).first().click(); await page.waitForSelector("#edit"); await page.click("#edit"); await page.waitForSelector("dialog[open] #pf");
  await page.fill("dialog input[name=phone]", "(510) 555-0199"); await page.fill("dialog input[name=reason]", "Nuevo teléfono"); await page.click("dialog [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("member change sends the reason", (await calls(page, "person_save")).some((p) => p.reason === "Nuevo teléfono"));
  await page.goto(base + "/?role=local#/informes/historial"); await page.waitForSelector(".hist-row");
  check("history shows who, what and the reason", (await page.textContent(".hist")).includes("Marta Ríos") && (await page.textContent(".hist")).includes("Nuevo teléfono"));
  await page.click("#profile-btn"); await page.waitForSelector(".pp-link");
  await page.click(".pp-link"); await page.waitForSelector(".acc-list");
  check("Accesos lists people with access in the church", (await page.textContent(".acc-list")).includes("Daniel Pérez"));
  await page.click("#a-grant"); await page.waitForSelector("dialog[open] #gf");
  await page.selectOption("dialog select[name=person]", "p-luis"); await page.check("dialog input[value=lectura]"); await page.click("dialog #gf [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.waitForFunction(() => document.querySelector(".acc-list").textContent.includes("Luis Castro"));
  check("give read-only access to someone without a position", (await calls(page, "grant")).some((g) => g.p_person === "p-luis" && g.p_role === "lectura" && g.p_app === "secretaria"));
  check("a local secretary sees no Block button (only the zone blocks)", (await page.locator("[data-block]").count()) === 0);
  check("Configuración is only for the master", (await page.locator('#subnav a[href$="configuracion"]').count()) === 0);
  check("history/access run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("role=zone", "#/ajustes/accesos"); await page.waitForSelector(".acc-list");
  await page.locator(".acc-row", { hasText: "Daniel Pérez" }).locator("[data-block]").click(); await page.fill("dialog textarea[name=reason]", "Suspensión"); await page.click("dialog #rf [type=submit]");
  await page.waitForFunction(() => document.querySelector(".acc-list").textContent.includes("Bloqueado"));
  check("the zone blocks access with a reason", (await calls(page, "block")).some((b) => b.p_on && b.p_reason === "Suspensión"));
  check("zone access run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("role=master", "#/ajustes/configuracion"); await page.waitForSelector("#dom-f");
  await page.fill("#dom-f input", "iddimexico.org"); await page.click("#dom-f [type=submit]"); await page.waitForFunction(() => document.querySelector("main").textContent.includes("@iddimexico.org"));
  check("master adds a church email domain", true);
  check("settings run: no errors", !errors.length, errors.join(" | ")); }
{ const { page } = await open("role=society", "#/inicio"); await page.waitForSelector(".kpis");
  await page.click("#profile-btn"); check("society secretary has no Accesos link", (await page.locator(".pp-link[href*=ajustes]").count()) === 0); }

// 10 import from a spreadsheet, download and print
{ const { page, errors } = await open("role=local", "#/personas/miembros"); await page.waitForSelector("#tbl table");
  const dl = page.waitForEvent("download"); await page.click("[data-dl]"); const d = await dl;
  const text = fs.readFileSync(await d.path(), "utf8");
  check("members list downloads as a spreadsheet", d.suggestedFilename().endsWith(".csv") && text.includes("Marta Ríos") && text.startsWith("\uFEFF"));
  await page.evaluate(() => { window.print = () => { window.__printed = document.getElementById("print-area")?.textContent || ""; }; });
  await page.click("[data-print]"); await page.waitForFunction(() => window.__printed);
  check("members list prints with the church name", (await page.evaluate(() => window.__printed)).includes("Oakland"));
  await page.click("#imp"); await page.waitForSelector("dialog[open] #file");
  const csv = "Nombre;Apellido;Sexo;Fecha de nacimiento;Familia;Sociedad;Color favorito\nJulia;Soto;Mujer;21/03/1990;Familia Soto;Femenil;azul\nPablo;Soto;H;1988-13-40;Familia Soto;Varonil;rojo\n;Sinnombre;;;;;\nMarta;Ríos;F;;;;";
  await page.setInputFiles("dialog #file", { name: "miembros.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.waitForSelector("dialog #go");
  const prev = await page.textContent("dialog #prev");
  check("import preview checks every row", prev.includes("4 filas") && prev.includes("Falta nombre") && prev.includes("no se entiende") && prev.includes("Color favorito"));
  await page.click("dialog #go"); await page.waitForFunction(() => document.querySelector("dialog #prev").textContent.includes("Listo"));
  const imp = (await calls(page, "import"))[0];
  check("import saves families, societies and day/month dates", imp.p_rows.length === 3 && imp.p_rows[0].birth_date === "1990-03-21" && imp.p_rows[0].sex === "F" && imp.p_rows[0].family === "Familia Soto" && imp.p_rows[1].birth_date === "");
  check("people already there are not duplicated", (await page.textContent("dialog #prev")).includes("1 ya estaban"));
  await page.keyboard.press("Escape"); await page.waitForFunction(() => document.querySelector("#tbl")?.textContent.includes("Julia Soto"));
  check("imported people appear in the list", true);
  check("import run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("role=local", "#/personas/miembros"); await page.waitForSelector("#tbl table"); await page.click("#imp");
  const xlsx = fs.readFileSync(path.join(root, "tests/fixtures/miembros.xlsx"));
  await page.setInputFiles("dialog #file", { name: "miembros.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsx });
  await page.waitForSelector("dialog #go");
  check("reads an Excel file without any outside library", (await page.textContent("dialog #prev")).includes("2 filas") && (await page.textContent("dialog #prev")).includes("Elena"));
  await page.click("dialog #go"); await page.waitForFunction(() => document.querySelector("dialog #prev").textContent.includes("Listo"));
  const imp = (await calls(page, "import"))[0];
  check("Excel dates become real dates", imp.p_rows[0].birth_date === "1975-06-30");
  check("excel run: no errors", !errors.length, errors.join(" | ")); }

// 11 release 3: services, meetings, baptisms and presentations
{ const { page, errors } = await open("role=local", "#/cultos/cultos"); await page.waitForSelector(".month-nav");
  await page.click("#new"); await page.waitForSelector("dialog[open] #sf");
  await page.selectOption("dialog select[name=preacher_person]", "__visit"); await page.fill("dialog input[name=preacher_name]", "Hno. Abel Torres");
  await page.fill("dialog input[name=title]", "La gracia"); await page.selectOption("dialog select[name=topic]", "evangelismo");
  for (const [g, n] of [["men", "10"], ["women", "12"], ["youth", "5"], ["children", "4"], ["visitors", "2"]]) await page.fill(`dialog input[name=${g}]`, n);
  check("attendance total adds itself up", (await page.textContent("dialog #tot")) === "33");
  await page.click("dialog [type=submit]");
  check("the first Bible citation is required", await page.isVisible("dialog[open] #sf"));
  // the verse picker: first letters, the book, the chapter, and the verses one by one
  await page.locator("dialog [data-cite] input[name=ref]").pressSequentially("efe"); check("typing the first letters suggests the book", (await page.locator("dialog [data-cite] [role=option]").allTextContents()).join() === "Efesios");
  await page.keyboard.press("Enter"); await page.click('dialog [data-cite] [data-n="2"]'); for (const v of [2, 5, 7, 8]) await page.click(`dialog [data-cite] [data-n="${v}"]`);
  check("verses that are not together stay apart", (await page.inputValue("dialog [data-cite] input[name=ref]")) === "Efesios 2:2, 5, 7-8");
  check("the usual order of the service is ready", (await page.locator("dialog [data-step]").evaluateAll((l) => l.map((x) => x.dataset.step))).join() === "canto,oracion,canto,oracion,predicacion,canto,lectura_ley,ley");
  await page.locator("dialog [data-step=canto] [data-text]").first().fill("Canto 25"); await page.locator("dialog [data-step=oracion] [data-who-sel]").first().selectOption("p-luis");
  await page.locator("dialog [data-step=oracion] [data-who-sel]").nth(1).selectOption("__visit"); await page.locator("dialog [data-step=oracion] [data-who-txt]").nth(1).fill("Hno. Visita");
  await page.locator("dialog #sup [data-who-sel]").selectOption("p-dan"); const ley = page.locator("dialog [data-step=lectura_ley]"); await ley.locator("[data-who-sel]").selectOption("p-me");
  await ley.locator("input[name=ref]").fill("juan 3:99"); await page.click("dialog [type=submit]"); check("a verse that does not exist is refused", await page.isVisible("dialog[open] #sf"));
  await ley.locator("input[name=ref]").fill("juan 3:16"); await ley.locator("[data-up]").click();
  await page.click("dialog #add-cite"); await page.locator("dialog [data-cite]").nth(1).locator("input[name=ref]").fill("Tito 2:11");
  await page.click("dialog [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const sv = (await calls(page, "service"))[0];
  check("service saved with visiting preacher, topic, groups and two citations", sv.preacher_name === "Hno. Abel Torres" && !sv.preacher_person && sv.topic === "evangelismo" && sv.men === 10 && sv.citations.length === 2 && sv.citations[1].reference === "Tito 2:11");
  check("order saved as it happened: who prayed, the visitor, the reading, empty parts left out", sv.superintendent_person === "p-dan" && sv.program.map((x) => x.kind).join() === "canto,oracion,oracion,predicacion,lectura_ley"
    && sv.program[1].person === "p-luis" && sv.program[2].name === "Hno. Visita" && sv.program[4].person === "p-me" && sv.program[4].refs[0] === "Juan 3:16" && sv.citations[0].reference === "Efesios 2:2, 5, 7-8", JSON.stringify(sv.program));
  await page.waitForSelector("#tbl tr[data-id]"); check("the service appears in this month's list", (await page.textContent("#tbl")).includes("La gracia"));
  await page.goto(base + "/?role=local#/cultos/reuniones"); await page.waitForSelector("#new");
  await page.click("#new"); await page.fill("dialog input[name=title]", "Junta de directiva"); await page.selectOption("dialog select[name=repeat]", "weekly");
  const d0 = new Date(); d0.setDate(d0.getDate() - 14); const iso0 = d0.toISOString().slice(0, 10);
  await page.fill("dialog input[name=first_date]", iso0); await page.click("dialog [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.waitForSelector("[data-att]");
  check("a weekly meeting repeats in the list", (await page.locator(".mt-row", { hasText: "Junta de directiva" }).count()) >= 4);
  await page.locator("[data-att]").first().click(); await page.waitForSelector("dialog[open] #af");
  await page.click("dialog #all"); await page.fill("dialog input[name=visitors]", "2"); await page.click("dialog #af [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const at = (await calls(page, "attendance"))[0];
  check("attendance saved with everyone and the visitors", at.p_present.length >= 5 && at.p_visitors === 2);
  await page.goto(base + "/?role=local#/cultos/ceremonias"); await page.waitForSelector("#new-b");
  await page.click("#new-b"); await page.selectOption("dialog select[name=person_id]", "p-luis"); await page.fill("dialog input[name=place]", "Río"); await page.click("dialog #cf [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("baptism recorded", (await calls(page, "ceremony")).some((c) => c.kind === "bautismo" && c.person_id === "p-luis"));
  // marriages: one spouse a member, the other typed in; the member's page shows it
  await page.click("#new-m"); await page.waitForSelector("dialog[open] #mf");
  await page.click("dialog #mf [type=submit]");
  check("marriage needs both spouses", (await page.textContent("dialog #err")).includes("cónyuges"));
  await page.selectOption("dialog select[name=s1]", "p-luis"); await page.selectOption("dialog select[name=s2]", "__other");
  check("'not a member' shows a name box", await page.isVisible("dialog input[name=n2]"));
  await page.fill("dialog input[name=n2]", "Raquel Soto"); await page.fill("dialog input[name=witness1]", "Ana Morales"); await page.fill("dialog input[name=license_no]", "LIC-77");
  await page.click("dialog #mf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const mr = (await calls(page, "marriage"))[0];
  check("marriage saved with a member and a typed name", mr && mr.spouse1_id === "p-luis" && !mr.spouse2_id && mr.spouse2_name === "Raquel Soto" && mr.license_no === "LIC-77" && mr.church_id === "o-oak");
  await page.waitForSelector("tr[data-id]");
  check("marriage listed with both spouses and counted", (await page.textContent("#view table")).includes("Raquel Soto") && (await page.textContent(".kpis")).includes("Matrimonios"));
  await page.goto(base + "/?role=local#/personas/miembros/p-luis"); await page.waitForSelector(".person-head");
  check("member page shows the marriage", (await page.textContent("#view")).includes("con Raquel Soto"));
  await page.goto(base + "/?role=local#/cultos/ceremonias"); await page.waitForSelector("tr[data-id]");
  await page.locator("tr[data-id]", { hasText: "Raquel" }).click(); await page.waitForSelector("dialog[open] #rm"); await page.click("dialog #rm");
  await page.waitForSelector("dialog[open] #rf"); await page.fill("dialog input[name=reason]", "Registrado por error"); await page.click("dialog #rf [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("marriage removed with a reason", (await calls(page, "marriage_remove")).some((c) => c.p_reason === "Registrado por error"));
  await page.goto(base + "/?role=local#/cultos/pedir-obrero"); await page.waitForSelector("#ao-new");
  check("Pedir a Obrero is open to the local church", (await page.textContent("#view")).includes("La iglesia pide un obrero"));
  check("release 3 run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("role=society", "#/cultos/cultos"); await page.waitForSelector("#view .empty, #view .card");
  check("society secretary: no services screen without a church", true);
  check("society run: no errors", !errors.length, errors.join(" | ")); }

// 12 release 4: circulars, library, literature orders
{ const { page, errors } = await open("practica=1&role=local", "#/correspondencia/circulares"); await page.waitForSelector("li[data-id]");
  check("local church sees received circulars, newest first", (await page.textContent("#view")).includes("CIR-CZ-2026-007") && !(await page.isVisible("[data-tab=out]")));
  await page.locator("li[data-id]").first().click(); await page.waitForSelector("dialog[open] #af");
  check("circular text keeps its line breaks", (await page.textContent("dialog .letter-body")).includes("Paz a vosotros"));
  await page.fill("dialog input[name=note]", "Leída el sábado"); await page.click("dialog #af [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const ak = (await calls(page, "ack"))[0];
  check("local secretary acknowledges for Oakland with a note", ak && ak.p_church === "o-oak" && ak.p_note === "Leída el sábado");
  await page.waitForSelector(".badge.ok"); check("the circular shows as acknowledged", (await page.locator("li[data-id]").first().textContent()).includes("Recibida"));
  await page.goto(base + "/?practica=1&role=local#/correspondencia/biblioteca"); await page.waitForSelector(".doc-list");
  const lib = await page.textContent("#view");
  check("library shows national, zone and international documents", lib.includes("CN-2026-014") && lib.includes("Escuela Sabática") && lib.includes("Manual de doctrina"));
  check("repealed agreements are hidden until asked", !lib.includes("CN-2025-031") && lib.includes("1 derogado"));
  check("a church secretary cannot publish", !(await page.isVisible("#new")));
  await page.click("#rep"); await page.waitForFunction(() => document.querySelector("#view").textContent.includes("CN-2025-031"));
  check("repealed agreement shows why", (await page.textContent("#view")).includes("Reemplazado por CN-2026-003"));
  await page.click('[data-cat="leccion"]'); await page.waitForFunction(() => document.querySelectorAll(".doc-list > li").length === 1);
  check("library filters by kind", true);
  await page.goto(base + "/?practica=1&role=local#/correspondencia/literatura"); await page.waitForSelector("#new");
  check("the shipped order can be marked received", await page.isVisible("[data-st=recibido]"));
  await page.click("#new"); await page.waitForSelector("dialog[open] input.qty");
  await page.locator("dialog input.qty").first().fill("25");
  check("estimated total adds itself up", (await page.textContent("dialog #tot")).includes("87.50"));
  await page.click("dialog #add"); await page.fill("dialog [name=fname]", "Himnarios de bolsillo"); await page.fill("dialog [name=fqty]", "4");
  await page.click("dialog #of [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const od = (await calls(page, "order"))[0];
  check("order saved from the zone with a catalogue item and a free item", od.supplier_id === "o-zsw" && od.lines.length === 2 && od.lines[0].quantity === 25 && od.lines[1].name === "Himnarios de bolsillo");
  await page.goto(base + "/?practica=1&role=local#/correspondencia/cartas"); await page.waitForSelector("#lt-new");
  check("letters: local sees its own, not the local letters of others", (await page.textContent("#view")).includes("Constancia de membresía") && !(await page.textContent("#view")).includes("Ayuda para reparar"));
  const signTyped = async () => { await page.waitForSelector("dialog[open] #sig-go"); await page.click("dialog [data-mode=typed]"); await page.fill("#sig-name", "Salomón Hernández"); await page.check("#sig-ok"); await page.click("#sig-go"); };
  await page.click("#lt-new"); check("letters: a church chooses local, zone or national, never international", (await page.locator("dialog [name=reach]").evaluateAll((l) => l.map((x) => x.value).join())) === "church,zone,national");
  check("letters: a local letter does not ask who receives it", !(await page.isVisible("dialog #lt-aud")));
  await page.check("dialog [name=reach][value=national]"); await page.fill("dialog [name=title]", "Permiso de viaje"); await page.fill("dialog [name=body]", "Texto"); await page.click("dialog #lf [type=submit]"); await signTyped();
  await page.waitForFunction(() => !document.querySelector("dialog[open]")); check("letters: sent to the nation, it waits for the zone first", (await page.locator("li", { hasText: "Permiso de viaje" }).textContent()).includes("Espera la firma de Zona Suroeste"));
  await page.locator("li", { hasText: "Invitación al aniversario" }).click(); await page.click("#lt-fix"); await page.fill("dialog [name=body]", "Será el 14 de marzo."); await page.click("dialog #lf [type=submit]"); await signTyped();
  await page.waitForFunction(() => !document.querySelector("dialog[open]")); check("letters: a returned letter is corrected and sent again", (await calls(page, "letter_send"))[1].p.id && (await page.locator("li", { hasText: "Invitación al aniversario" }).textContent()).includes("En revisión"));
  check("release 4 local run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=zone", "#/correspondencia/circulares"); await page.waitForSelector("[data-tab=out]");
  await page.click("[data-tab=out]"); await page.waitForSelector(".ack-meter");
  check("zone sees how many churches acknowledged", (await page.textContent(".ack-meter")).includes("1/"));
  await page.locator("li[data-id]").first().click(); await page.waitForSelector("dialog[open] table");
  check("zone sees which churches have not acknowledged", (await page.textContent("dialog table")).includes("Sin abrir") && (await page.textContent("dialog table")).includes("Ruth Medina"));
  await page.click("dialog [data-close]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.click("#new"); await page.waitForSelector("dialog[open] #cf");
  await page.fill("dialog input[name=title]", "Ayuno de zona"); await page.fill("dialog textarea[name=body]", "Ayuno el primer sábado.");
  await page.check("dialog [name=audience][value=chosen]"); await page.click("dialog [type=submit]");
  check("choosing churches requires at least one", await page.isVisible("dialog #err"));
  await page.locator("dialog [name=church]").first().check(); await page.click("dialog [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const cs = (await calls(page, "circular"))[0];
  check("circular sent from the zone to one chosen church", cs.organization_id === "o-zsw" && cs.audience === "chosen" && cs.churches.length === 1);
  await page.goto(base + "/?practica=1&role=zone#/correspondencia/biblioteca"); await page.waitForSelector("#new");
  await page.click("#new"); await page.fill("dialog input[name=title]", "Acuerdo de prueba"); await page.click("dialog #lf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const lb = (await calls(page, "library"))[0];
  check("zone publishes an agreement; the number fills itself in", lb.organization_id === "o-zsw" && lb.category === "acuerdo" && lb.number === "");
  await page.goto(base + "/?practica=1&role=zone#/correspondencia/literatura"); await page.waitForSelector("[data-tab=supplier]");
  await page.click("[data-tab=supplier]"); await page.waitForSelector("li[data-order]");
  check("zone sees the orders it received", (await page.textContent("#view")).includes("LIT-2026-0003"));
  await page.click("[data-tab=catalog]"); await page.waitForSelector("[data-item]");
  check("zone keeps its catalogue", (await page.locator("[data-item]").count()) === 2);
  check("release 4 zone run: no errors", !errors.length, errors.join(" | ")); }

// 13 release 6: statistics and trends
{ const { page, errors } = await open("practica=1&role=zone", "#/informes/estadisticas"); await page.waitForSelector("#view table");
  const st = await page.textContent("#view");
  check("zone statistics list every church with a total row", (await page.locator("#view tbody tr").count()) === 5 && (await page.isVisible("#view tfoot")));
  check("churches without service records are flagged", st.includes("meses sin cultos registrados"));
  await page.selectOption("#period", "custom"); await page.waitForSelector("#from");
  check("custom dates appear for another period", await page.isVisible("#to"));
  await page.goto(base + "/?practica=1&role=zone#/informes/tendencias"); await page.waitForSelector("svg.chart");
  check("trends draw two single-axis charts with a hover label on each point", (await page.locator("svg.chart").count()) === 2 && (await page.locator("svg.chart .pt title").count()) === 12);
  check("topic gaps per church are marked", (await page.locator(".gap-table .badge.warn").count()) > 0);
  await page.selectOption("#months", "6"); await page.waitForFunction(() => document.querySelectorAll("svg.chart .bar").length === 6);
  check("trend period can change to 6 months", true);
  check("release 6 run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=local", "#/informes/estadisticas"); await page.waitForSelector("#view table");
  check("local secretary sees only their church, no place picker", (await page.locator("#view tbody tr").count()) === 1 && !(await page.isVisible("#place")));
  await page.click("#me-btn").catch(() => {}); 
  check("release 6 local run: no errors", !errors.length, errors.join(" | ")); }

// 14 settings are easy to find
{ const { page, errors } = await open("practica=1&role=master", "#/inicio"); await page.waitForSelector(".side");
  check("Master Administrator sees Ajustes in the side menu", await page.isVisible('.side [data-group="ajustes"]'));
  await page.click('.side [data-group="ajustes"]'); await page.waitForSelector('.nav-sub[data-sub="ajustes/configuracion"]');
  check("Ajustes lists Accesos and Configuración", await page.isVisible('.nav-sub[data-sub="ajustes/configuracion"]'));
  check("settings run: no errors", !errors.length, errors.join(" | ")); }
// the schedule of a sociedad: one to three months, obrero or grey, extra parts, one save
{ const { page, errors } = await open("practica=1&role=society", "#/cultos/programa"); await page.waitForSelector(".pg-card");
  const n1 = await page.locator(".pg-card").count(); await page.selectOption("#pg-months", "3"); await page.waitForFunction((n) => document.querySelectorAll(".pg-card").length > n, n1); const n3 = await page.locator(".pg-card").count();
  check("schedule: one month gives 4 or 5 dates, three months 12 to 14", n1 >= 4 && n1 <= 5 && n3 >= 12 && n3 <= 14, `${n1}/${n3}`);
  check("schedule: shows who accepted, who could not and who has no app", /Confirmado/.test(await page.textContent(".pg-list")) && (await page.textContent(".pg-list")).includes("Estaré de viaje") && (await page.textContent(".pg-list")).includes("Anotado, sin la app"));
  const card = page.locator(".pg-card").nth(4), part = (r) => card.locator(".pg-part", { hasText: r }).first();
  await part("Superintendente").locator("[data-grp=grey]").click(); const grey = await part("Superintendente").locator("[data-person] option").allTextContents();
  check("schedule: grey lists the members, not the obreros", grey.some((x) => x.includes("Marta Ríos")) && !grey.some((x) => x.includes("Daniel Pérez")));
  await part("Superintendente").locator("[data-person]").selectOption("p-marta"); await part("Predicador").locator("[data-person]").selectOption("p-pedro");
  await card.locator("[data-add=refrigerio]").click(); await part("Refrigerio").locator("[data-person]").selectOption("__write"); await part("Refrigerio").locator("[data-name]").fill("Familia López");
  await page.evaluate(() => { location.hash = "#/inicio"; }); await page.waitForSelector(".kpis"); await page.evaluate(() => { location.hash = "#/cultos/programa"; }); await page.waitForSelector(".pg-card");
  check("schedule: what was typed stays when looking at another screen", (await part("Superintendente").locator("[data-person]").inputValue()) === "p-marta");
  await page.click("#pg-save"); await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "duties")); const d = (await calls(page, "duties"))[0];
  check("schedule: saved at once, only what changed", d.society_id === "s-oakland-juvenil" && d.add.map((x) => x.role + ":" + (x.person || x.name)).sort().join() === "predicador:p-pedro,refrigerio:Familia López,superintendente:p-marta" && !d.cancel.length, JSON.stringify(d));
  await page.waitForFunction(() => document.querySelector("#pg-save") && !document.querySelector("#pg-undo")); check("schedule run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=local", "#/cultos/cultos"); await page.waitForSelector("#new");
  await page.evaluate(async () => { const a = await import("/js/api.js"); const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; await a.dutiesSave({ church_id: "o-oak", society_id: null, cancel: [], add: [{ service_date: day, service_type: "especial", role: "superintendente", person: "p-dan" }, { service_date: day, service_type: "especial", role: "predicador", person: "", name: "Hno. Visita" }] }); });
  await page.click("#new"); await page.waitForSelector("dialog #sf"); await page.selectOption("dialog [name=service_type]", "especial"); await page.waitForSelector("#from-pg:not([hidden])");
  check("service record: names come from that day's schedule", (await page.inputValue("dialog #sup [data-who-sel]")) === "p-dan" && (await page.inputValue("dialog input[name=preacher_name]")) === "Hno. Visita"); check("prefill run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=local", "#/cultos/programa"); await page.waitForSelector(".pg-card");
  const txt = await page.textContent("#view"); check("church schedule: Friday, Sabbath morning and afternoon, obreros only", ["Viernes", "Sábado (mañana)", "Sábado (tarde)"].every((x) => txt.includes(x)) && !(await page.locator("[data-grp]").count()) && !(await page.locator("[data-person] option", { hasText: "Marta Ríos" }).count()));
  const c0 = page.locator(".pg-card", { hasText: "Sábado (mañana)" }).nth(1); await c0.locator("[data-person]").first().selectOption("p-luis"); const o2 = c0.locator("[data-person]").nth(1);
  check("church schedule: an obrero with a sociedad that day can also serve here", (await o2.locator("option", { hasText: "Luis Castro" }).textContent()).includes("ese día también") && !(await o2.locator("option", { hasText: "Luis Castro" }).isDisabled()));
  check("church schedule run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=zone", "#/correspondencia/cartas"); await page.waitForSelector("#lt-turn");
  check("letters: the zone has two waiting for its signature", (await page.locator("#lt-turn li").count()) === 2);
  await page.locator("#lt-turn li", { hasText: "Permiso para usar" }).click(); await page.click("#lt-no"); await page.fill("dialog #rf [name=reason]", "Falta la hora"); await page.click("dialog #rf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("letters: the zone returns one with the reason", (await calls(page, "letter_decide"))[0].p_ok === false && (await page.locator("#lt-turn li").count()) === 1);
  await page.click("#lt-turn li"); await page.click("#lt-yes"); await page.click("dialog [data-mode=typed]"); await page.fill("#sig-name", "Salomón Hernández"); await page.check("#sig-ok"); await page.click("#sig-go"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("letters: after the zone signs, it waits for the nation", (await page.locator("li", { hasText: "Ayuda para reparar" }).textContent()).includes("Secretario Nacional")); check("letters zone run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=natsv", "#/correspondencia/cartas"); await page.waitForSelector("#lt-turn");
  check("letters: El Salvador signs the international letter and its churches' letters directly", (await page.locator("#lt-turn li").count()) === 2); check("letters El Salvador run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=society", "#/inicio"); await page.waitForSelector(".side");
  check("society secretary does not see Ajustes", !(await page.isVisible('.side [data-group="ajustes"]')));
  check("settings society run: no errors", !errors.length, errors.join(" | ")); }

// 15 release 7: societies by age, roll call with visitors, follow-up, preacher scheduling
{ const { page, errors } = await open("practica=1&role=local", "#/personas/sociedades"); await page.waitForSelector("#add-soc");
  check("societies show their ages", (await page.textContent("#view")).includes("0 a 12 años"));
  await page.click("#add-soc"); await page.fill("dialog input[name=name]", "Adolescentes"); await page.fill("dialog input[name=age_min]", "13"); await page.fill("dialog input[name=age_max]", "16");
  await page.click("dialog #sf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const ss = (await calls(page, "society_save"))[0];
  check("a church adds Adolescentes 13 to 16", ss.name === "Adolescentes" && ss.age_min === "13" && ss.age_max === "16");
  await page.goto(base + "/?practica=1&role=local#/cultos/cultos"); await page.waitForSelector("#tbl [data-roll]");
  await page.locator("#tbl button.primary[data-roll]").first().click(); await page.waitForSelector("dialog[open] #rf");
  await page.locator("dialog [name=pp]").nth(0).check(); await page.locator("dialog [name=pp]").nth(1).check();
  await page.click("dialog #vnew"); await page.fill("dialog [name=v_first]", "Lucía"); await page.fill("dialog [name=v_age]", "14"); await page.selectOption("dialog [name=v_sex]", "F"); await page.click("dialog #vadd");
  await page.fill("dialog #vq", "Marc"); await page.waitForSelector("dialog [data-vadd]"); await page.click("dialog [data-vadd]");
  check("roll counts present and visitors", (await page.textContent("dialog #cnt")).includes("2 de") && (await page.textContent("dialog #cnt")).includes("2 visitas"));
  await page.click("dialog #rf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const rl = (await calls(page, "roll"))[0];
  check("roll saved with 2 present, a new visitor and a returning one", rl.p_present.length === 2 && rl.p_visitors.length === 2 && rl.p_visitors.some((v) => v.first_name === "Lucía" && v.age === "14") && rl.p_visitors.some((v) => v.id === "vi-1"));
  await page.goto(base + "/?practica=1&role=local#/cultos/seguimiento"); await page.waitForSelector("[data-soc]");
  check("follow-up shows a card per society and the 14-year-old went to Adolescentes", (await page.textContent("#view")).includes("Adolescentes") && (await page.textContent("#view")).includes("Lucía"));
  check("a follow-up pending over 7 days is marked", (await page.textContent("#view")).includes("Más de 7 días"));
  await page.locator("li", { hasText: "Marcos" }).locator("[data-upd]").click(); await page.fill("dialog textarea[name=note]", "Lo llamé"); await page.click("dialog #uf [type=submit]");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("follow-up moved to Contactado with a note", (await calls(page, "followup")).some((c) => c.p_status === "contactado" && c.p_note === "Lo llamé"));
  await page.goto(base + "/?practica=1&role=local#/cultos/calendario"); await page.waitForSelector("#new");
  await page.click("#new"); const iso = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 7); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  await page.fill("dialog input[name=date]", iso); await page.dispatchEvent("dialog input[name=date]", "change"); await page.waitForFunction(() => document.querySelector("dialog select[name=preacher]").options.length > 1);
  check("a preacher already booked that day cannot be chosen", await page.evaluate(() => [...document.querySelector("dialog select[name=preacher]").options].some((o) => o.disabled && o.textContent.includes("está en Lodi"))));
  await page.selectOption("dialog select[name=preacher]", "p-dan"); await page.click("dialog #af [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("preacher asked for that date", (await calls(page, "duties")).some((c) => c.add[0].person === "p-dan" && c.add[0].service_date === iso && c.add[0].role === "predicador"));
  await page.goto(base + "/?practica=1&role=local#/mis-predicaciones"); await page.waitForSelector("[data-yes]");
  await page.click("[data-yes]"); await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "answer"));
  check("preacher accepts his request", (await calls(page, "answer"))[0].p_accept === true);
  await page.goto(base + "/?practica=1&role=local#/inicio"); await page.waitForSelector(".kpis");
  check("Inicio shows attendance with its trend and the follow-up count", (await page.textContent(".kpis")).includes("Asistencia") && (await page.locator(".kpis .spark").count()) === 1 && (await page.textContent(".kpis")).includes("Seguimiento"));
  check("release 7 run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=society", "#/inicio"); await page.waitForSelector(".kpis");
  check("society Inicio: her society, last service and follow-up", (await page.textContent(".kpis")).includes("Sociedad Juvenil") && (await page.textContent(".kpis")).includes("Seguimiento"));
  await page.goto(base + "/?practica=1&role=society#/cultos/cultos"); await page.waitForSelector("#new");
  await page.click("#new"); await page.waitForSelector("dialog[open] #sf");
  check("society officer records her own society's service", (await page.inputValue("dialog input[name=society_id]")) === "s-oakland-juvenil");
  check("release 7 society run: no errors", !errors.length, errors.join(" | ")); }

// 8 practice mode: no sign-in, sample data, never calls the real database
{ const { page, errors } = await open("out=1"); await page.waitForSelector("#practice-btn");
  let external = 0; page.on("request", (r) => { if (/supabase\.co|cdn\.jsdelivr/.test(r.url())) external++; });
  await page.click("#practice-btn"); await page.waitForSelector(".practice-bar");
  check("practice opens from the sign-in screen", (await page.textContent(".practice-bar")).includes("práctica"));
  await page.goto(base + "/?practica=1&role=local#/personas/miembros"); await page.waitForSelector("#tbl table");
  const n = await page.locator("#tbl tbody tr").count();
  check("practice has a full church of sample members", n >= 20, `(${n})`);
  await page.selectOption("#practice-role", "zone"); await page.waitForSelector("#church-pick");
  check("practice: switch to zone secretary, sees 5 churches", (await page.locator("#church-pick option").count()) === 5);
  await page.click('.side [data-group="personas"]'); await page.click('#subnav a[href$="directorio"]'); await page.waitForSelector("#res");
  await page.selectOption("select[name=subtype]", "juvenil"); await page.waitForFunction(() => document.querySelectorAll("#res li, #res tr").length >= 4);
  check("practice: directory lists the zone's youth secretaries", true);
  check("practice never contacts the real database", external === 0, `(${external})`);
  await page.click("#leave-practice"); await page.waitForURL((u) => !u.search.includes("practica"));
  await page.waitForTimeout(800);
  check("leaving practice ends it", !(await page.locator(".practice-bar").count()) && !(await page.evaluate(() => sessionStorage.getItem("iddi.sec.practice"))));
  check("practice: no errors", !errors.length, errors.join(" | ")); }

// 16 zone Inicio and member transfers
{ const { page, errors } = await open("practica=1&role=zone", "#/inicio"); await page.waitForSelector("tr[data-go]");
  check("zone Inicio: one row per church of the zone", (await page.locator("tr[data-go]").count()) === 5 && (await page.textContent("#page-title")).includes("Zona Suroeste"));
  check("zone Inicio: churches without services are flagged", (await page.locator(".badge.warn").count()) >= 1 && (await page.textContent("#view")).includes("Sin cultos registrados"));
  check("zone Inicio: circular acknowledgement progress", /de \d+ iglesias acusaron/.test(await page.textContent("#view")));
  await page.locator("tr[data-go]", { hasText: "Lodi" }).click(); await page.waitForFunction(() => document.getElementById("page-title").textContent.includes("Lodi"));
  await page.waitForSelector("[data-mode=region]", { timeout: 8000 }).catch(() => {});
  check("a church in the summary opens its own Inicio", await page.isVisible("[data-mode=region]") && await page.isVisible(".kpis"));
  await page.click("[data-mode=region]"); await page.waitForSelector("tr[data-go]");
  check("back to the zone summary", (await page.locator("tr[data-go]").count()) === 5);
  check("zone Inicio: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=local", "#/inicio"); await page.waitForSelector(".kpis");
  check("local secretary keeps the church Inicio (no zone summary)", !(await page.locator("[data-mode]").count()));
  await page.goto(page.url().split("#")[0] + "#/personas/traslados"); await page.waitForSelector("[data-yes]");
  check("Traslados: incoming member from Lodi", (await page.textContent("#view")).includes("Pedro Gil") && (await page.textContent("#view")).includes("Desde Lodi"));
  await page.click("[data-yes]"); await page.waitForSelector("dialog[open] #af"); await page.click("dialog #af [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("transfer accepted", (await calls(page, "transfer_decide")).some((c) => c.p_accept === true));
  await page.waitForSelector("tbody tr"); check("accepted transfer moves to the history", (await page.textContent("#view table")).includes("Aceptado"));
  await page.click("#new"); await page.waitForSelector("dialog[open] #tf");
  await page.selectOption("dialog select[name=person]", "p-luis"); await page.selectOption("dialog select[name=to]", "o-lodi"); await page.fill("dialog textarea[name=note]", "Se casó y se mudó");
  await page.click("dialog #tf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("transfer requested to Lodi", (await calls(page, "transfer")).some((c) => c.p_person === "p-luis" && c.p_to === "o-lodi"));
  await page.waitForSelector("[data-cancel]");
  check("sent transfer waits and can be cancelled", (await page.textContent("#view")).includes("Hacia Lodi"));
  await page.click("[data-cancel]"); await page.fill("dialog input[name=reason]", "Se quedó"); await page.click("dialog #rf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("transfer cancelled with a reason", (await calls(page, "transfer_cancel")).some((c) => c.p_reason === "Se quedó"));
  await page.goto(page.url().split("#")[0] + "#/personas/miembros/p-marta"); await page.waitForSelector("#move");
  check("member page offers a transfer", true);
  check("transfers: no errors", !errors.length, errors.join(" | ")); }

// 17 naming a Tesorero asks Finance for his access
{ const { page, errors } = await open("role=enc", "#/personas/directiva"); await page.waitForSelector("[data-assign]");
  check("board explains the Finance link before a Tesorero is named", /se pide su acceso a Finanzas|asks Finance for his access/.test(await page.textContent("#view")));
  await page.click('[data-assign$="|tesorero"]'); await page.waitForSelector("dialog[open] #af");
  await page.selectOption("dialog select[name=person]", "p-marta"); await page.fill("dialog input[name=email]", "tesorero@iddioakland.org"); await page.click("dialog #af [type=submit]");
  await page.waitForFunction(() => /esperando aprobación|waiting for approval/.test(document.querySelector("#view").textContent));
  check("naming a Tesorero asks Finance and shows it waits for approval", (await calls(page, "finance")).length === 1);
  check("finance link: no errors", !errors.length, errors.join(" | ")); }

// 18 calendar reminders: Google Calendar when linked, else an .ics file with reminders a week and three days before
{ const { page, errors } = await open("practica=1&role=local", "#/cultos/reuniones"); await page.waitForSelector("[data-cal]");
  const dl = page.waitForEvent("download"); await page.locator("[data-cal]").first().click(); const d = await dl;
  const ics = fs.readFileSync(await d.path(), "utf8");
  check("meeting: falls back to an .ics file", d.suggestedFilename().endsWith(".ics") && ics.includes("BEGIN:VEVENT") && ics.includes("TRIGGER:-P7D") && ics.includes("TRIGGER:-P3D"));
  check("repeating meeting keeps its repeat in the file", /RRULE:FREQ=WEEKLY/.test(ics));
  check("calendar asked first", (await calls(page, "calendar")).some((c) => c.p_kind === "meeting"));
  await page.goto(page.url().split("#")[0] + "#/mis-predicaciones"); await page.waitForSelector("[data-yes]");
  await page.click("[data-yes]"); await page.waitForFunction(() => document.querySelector("[data-cal]"));
  check("accepting a preaching tries the calendar without downloading", (await calls(page, "calendar")).some((c) => c.p_kind === "preaching"));
  check("calendar: no errors", !errors.length, errors.join(" | ")); }

// 19 sermon library, also for a preacher without a position
{ const { page, errors } = await open("practica=1&role=local", "#/cultos/predicaciones"); await page.waitForSelector(".sermon");
  check("sermon library lists sermons from every church", (await page.textContent("#view")).includes("Lodi") && (await page.textContent("#view")).includes("Oakland"));
  await page.fill("#sf input[name=q]", "Daniel 9"); await page.click("#sf [type=submit]"); await page.waitForFunction(() => document.querySelectorAll(".sermon").length === 1);
  check("search by Bible citation", (await page.textContent(".sermon")).includes("Las setenta semanas"));
  await page.fill("#sf input[name=q]", ""); await page.selectOption("#sf select[name=topic]", "parabolas"); await page.waitForFunction(() => [...document.querySelectorAll(".sermon .chip")].every((c) => c.textContent.includes("Parábolas")) && document.querySelectorAll(".sermon").length >= 2);
  check("filter by topic", true);
  check("library does not show attendance", !(await page.textContent("#view")).includes("Asistencia"));
  check("sermon library: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=preacher", ""); await page.waitForSelector(".solo-tabs");
  check("preacher without a position: Mis predicaciones and the library", (await page.locator(".solo-tabs .pill").count()) === 2);
  await page.click('[data-solo="lib"]'); await page.waitForSelector(".sermon");
  check("preacher opens the sermon library", (await page.locator(".sermon").count()) > 0 && !(await page.locator(".side").count()));
  await page.click('[data-solo="mine"]'); await page.waitForFunction(() => document.querySelector("#view h2") && !document.querySelector(".sermon"));
  check("and back to Mis predicaciones", true);
  check("preacher page: no errors", !errors.length, errors.join(" | ")); }

// the structure of a sociedad: the secretary chooses, the Encargado local approves; the directory shows only her kind
{ const { page, errors } = await open("practica=1&role=society", "#/personas/sociedades"); await page.waitForSelector(".bd-card");
  check("structure: the menu says Estructura, not Sociedades y departamentos", (await page.textContent("#page-title")).startsWith("Estructura") && !(await page.textContent(".side")).includes("Sociedades y departamentos"));
  check("structure: the Encargado is not hers to choose", !(await page.locator(".bd-row.one [data-set]").count()) && (await page.locator(".bd-row.two [data-set]").count()) === 2);
  await page.locator(".bd-card", { hasText: "Tesorero" }).locator("[data-set]").click(); await page.selectOption("dialog [name=person]", { label: "Sara Martínez" }); await page.click("dialog #bf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.waitForFunction(() => document.querySelector("#bd-host").textContent.includes("Espera aprobación: Sara Martínez")); check("structure: her choice waits for approval", (await page.locator(".bd-card", { hasText: "Tesorero" }).textContent()).includes("Vacante"));
  await page.click("#bd-new"); await page.selectOption("dialog [name=which]", "__write"); await page.fill("dialog [name=custom]", "Departamento de música"); await page.selectOption("dialog [name=person]", { label: "Luis Castro" }); await page.click("dialog #bf [type=submit]"); await page.waitForFunction(() => document.querySelector("#bd-host").textContent.includes("Departamento de música"));
  check("structure: optional department with its own name", (await calls(page, "board_set"))[1].custom_title === "Departamento de música");
  await page.evaluate(() => { location.hash = "#/personas/directorio"; }); await page.waitForSelector("#res td"); const dir = await page.textContent("#res");
  check("directory of a sociedad: only Sociedad Juvenil, other churches included", dir.includes("Lodi") && !dir.includes("Femenil") && !dir.includes("Suplente") && !(await page.locator("select[name=subtype]").count()) && (await page.locator("select[name=scope] option").count()) === 2);
  check("structure society run: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=enc", "#/personas/sociedades"); await page.waitForSelector("#bd-pending");
  await page.locator("#bd-pending li", { hasText: "Sara" }).locator("[data-yes]").click(); await page.waitForFunction(() => document.querySelectorAll("#bd-pending li").length === 1);
  await page.click("#bd-pending [data-no]"); await page.fill("dialog [name=reason]", "Ya tiene otro cargo"); await page.click("dialog #rf [type=submit]"); await page.waitForFunction(() => !document.querySelector("#bd-pending"));
  await page.click('[data-org="s-oakland-juvenil"]'); await page.waitForSelector("dialog .bd-card"); check("structure: the Encargado local approves and sees it complete", (await page.locator("dialog .bd-row.two").textContent()).includes("Sara Martínez") && /Directiva completa|Board complete/.test(await page.textContent("dialog")));
  check("structure enc run: no errors", !errors.length, errors.join(" | ")); }
{ const { page } = await open("practica=1&role=local", "#/personas/sociedades"); await page.waitForSelector("#bd-pending"); check("structure: the Secretario local sees what waits but does not approve", !(await page.locator("#bd-pending [data-yes]").count())); }

// 20 minutes and agreements
{ const { page, errors } = await open("practica=1&role=local", "#/cultos/actas"); await page.waitForSelector(".minute");
  check("board minutes listed and marked private", (await page.textContent("#view")).includes("Junta de directiva") && (await page.textContent("#view")).includes("privadas"));
  await page.click(".minute summary"); await page.waitForSelector(".minute details[open] .minute-body");
  check("minutes open with their agreements", (await page.textContent(".minute-body")).includes("-001"));
  await page.click("#new"); await page.waitForSelector("dialog[open] #mnf");
  await page.fill("dialog textarea[name=body]", "Se habló de la limpieza del templo."); await page.click("dialog #add-ag"); await page.fill("dialog .ag-row:last-child textarea", "Hacer limpieza general el primer domingo.");
  await page.click("dialog #mnf [type=submit]"); await page.waitForSelector("dialog[open] .acta-doc"); check("saving opens the finished acta", (await page.textContent(".acta-doc")).includes("la directiva de la Iglesia de Oakland")); await page.click("dialog[open] [data-close]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const mn = (await calls(page, "minute"))[0];
  check("new minutes saved with one new agreement", mn && mn.organization_id === "o-oak" && mn.agreements.length === 1 && !mn.agreements[0].id);
  await page.click('[data-tab="acuerdos"]'); await page.waitForSelector("tr[data-ag]");
  check("agreements in force are listed with numbers", (await page.locator("tr[data-ag]").count()) === 2 && /AL-\d{4}-003/.test(await page.textContent("#view table")));
  await page.locator("tr[data-ag]").first().locator("[data-done]").click(); await page.waitForFunction(() => document.querySelectorAll("tr[data-ag]").length === 1);
  check("agreement marked fulfilled", (await calls(page, "agreement")).some((c) => c.p_status === "cumplido"));
  await page.locator("tr[data-ag] [data-repeal]").click(); await page.fill("dialog input[name=reason]", "Ya no aplica"); await page.click("dialog #rf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("agreement repealed with a reason", (await calls(page, "agreement")).some((c) => c.p_status === "derogado" && c.p_note === "Ya no aplica"));
  check("minutes: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=society", "#/cultos/actas"); await page.waitForSelector("#view .card");
  check("society secretary keeps her society's minutes only", !(await page.locator("#place").count()) && (await page.textContent("#view")).includes("Juvenil") && !(await page.textContent("#view")).includes("privadas"));
  await page.click("#new"); await page.waitForSelector("dialog[open] #mnf"); check("acta: the directiva comes with its roles", /Jonathan Flores\s*Encargado/.test(await page.textContent("dialog .ac-picks")) && (await page.inputValue("dialog [name=secretary]")) === "Ana Morales");
  await page.locator("dialog .ac-pick", { hasText: "Jonathan Flores" }).click(); await page.locator('dialog [data-present="miembro"]').first().check(); await page.check("#ac-other"); await page.fill("dialog [name=others]", "Hno. Visita Uno\nHna. Visita Dos");
  check("acta: counts who was present", (await page.textContent("#ac-n")) === "4"); await page.fill("dialog [name=place]", "el salón"); await page.fill("dialog [name=start_time]", "14:00"); await page.fill("dialog [name=agenda]", "Campamento\nVisitas"); await page.fill("dialog [name=body]", "Se habló del campamento. ".repeat(260));
  await page.click("dialog #mnf [type=submit]"); await page.waitForSelector("dialog[open] .acta-doc"); const doc = await page.textContent(".acta-doc");
  check("acta: the document tells who, where and when", doc.includes("se reunió la Sociedad Juvenil de la Iglesia de Oakland") && doc.includes("Iglesia de Dios (Israelita)") && doc.includes("en el salón") && doc.includes("Jonathan Flores (Encargado)") && doc.includes("Hna. Visita Dos") && doc.includes("Campamento"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ac-pdf")]); const pdf = fs.readFileSync(await dl.path(), "latin1"); fs.writeFileSync("/tmp/acta.pdf", pdf, "latin1");
  check("acta: a real PDF, with more than one page when it is long", dl.suggestedFilename().startsWith("Acta-") && pdf.startsWith("%PDF") && Number(/\/Count (\d+)/.exec(pdf)[1]) >= 2);
  check("society minutes: no errors", !errors.length, errors.join(" | ")); }

// 21 Soporte IT (like Finance): only Accesos and Estructura; names people in charge without opening the member list
{ const { page, errors } = await open("practica=1&role=it", "#/inicio"); await page.waitForSelector(".acc-row");
  check("IT lands on Accesos", page.url().includes("#/ajustes/accesos"));
  const groups = await page.$$eval(".side [data-group]", (els) => els.map((e) => e.dataset.group));
  check("IT menu: no records (no Cultos, Correspondencia, Informes, Obreros)", !groups.some((g) => ["cultos", "correspondencia", "informes", "obreros"].includes(g)), groups.join(","));
  check("IT note explains what IT does", (await page.textContent("#view")).includes("IT nacional"));
  await page.click("#a-name"); await page.waitForSelector("dialog[open] #nf");
  const places = await page.$$eval("dialog select[name=org] option", (o) => o.map((x) => x.textContent));
  check("IT nacional names at zones and churches, not at the national level", places.some((x) => x.includes("Zona Suroeste")) && places.some((x) => x.includes("Oakland")) && !places.some((x) => x.includes("Administración Nacional")));
  await page.selectOption("dialog select[name=org]", "o-lodi"); await page.selectOption("dialog select[name=title]", "tesorero");
  await page.check("dialog input[name=who][value=new]"); await page.fill("dialog input[name=first]", "Marcos"); await page.fill("dialog input[name=last]", "Vega");
  await page.fill("dialog input[name=email]", "marcos.vega@iddieua.org"); await page.selectOption("dialog select[name=home]", "o-lodi");
  await page.click("dialog #nf [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("IT added the person (name and email only) and named him", (await calls(page, "it_person")).some((c) => c.email === "marcos.vega@iddieua.org") && (await calls(page, "assign")).some((c) => c.organization_id === "o-lodi" && c.title === "tesorero"));
  await page.click("#a-grant"); await page.waitForSelector("dialog[open] #gf");
  check("IT nacional can give Soporte IT", await page.isVisible("dialog input[name=role][value=it]"));
  await page.click("dialog [data-close]");
  await page.goto(page.url().split("#")[0] + "#/personas/estructura"); await page.waitForSelector("[data-add]");
  check("IT sees the structure and can add churches", (await page.textContent("#view")).includes("Zona Suroeste"));
  check("IT: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=enc", "#/ajustes/accesos"); await page.waitForSelector(".acc-row");
  await page.click("#a-grant"); await page.waitForSelector("dialog[open] #gf");
  check("an Encargado can give Soporte IT local", await page.isVisible("dialog input[name=role][value=it]"));
  check("access screen: no errors", !errors.length, errors.join(" | ")); }

// 22 Fiestas: the national level sets holidays; 90 days before, churches see who is free and ask; Inicio shows a line
{ const { page, errors } = await open("practica=1&role=enc", "#/inicio"); await page.waitForSelector(".hb-banner");
  check("Inicio shows the open holiday board", (await page.textContent(".hb-banner")).includes("Pascua"));
  await page.click(".hb-banner a"); await page.waitForSelector("table.hb tbody tr");
  check("board: one row per obrero, one column per day", (await page.locator("table.hb tbody tr").count()) === 4 && (await page.locator("table.hb thead .hb-day").count()) === 7);
  check("board shows a day away", (await page.locator("table.hb td.away").count()) === 1);
  check("a church cannot add holidays", !(await page.locator("#h-new").count()));
  await page.click('[data-h="hol-2"]'); await page.waitForSelector("#h-body .note");
  check("a holiday more than 90 days away is not open yet", !(await page.locator("table.hb").count()) && /\d{4}/.test(await page.textContent("#h-body .note")));
  await page.click('[data-h="hol-1"]'); await page.waitForSelector("table.hb tbody tr");
  await page.locator("table.hb tbody tr").nth(2).locator("td.free button").first().click(); await page.waitForSelector("dialog[open] #ha-f");
  await page.fill("dialog textarea[name=note]", "Para el culto de la tarde"); await page.click("dialog #ha-f [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  const req = (await calls(page, "holiday_request"))[0] || {};
  check("asked for that obrero that day", req.preferred_person === "p-luis" && req.holiday_id === "hol-1" && !!req.service_date);
  await page.check("#hb-free"); check("filter: only with free days", (await page.locator("table.hb tbody tr").count()) === 4);
  check("holidays: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=master", "#/cultos/fiestas"); await page.waitForSelector("#h-new");
  await page.click("#h-new"); await page.waitForSelector("dialog[open] #he-f");
  await page.selectOption("dialog select[name=name]", "Cabañas"); await page.fill("dialog input[name=from]", "2027-04-01"); await page.fill("dialog input[name=to]", "2027-05-10");
  await page.click("dialog #he-f [type=submit]"); await page.waitForSelector("dialog #err:not([hidden])");
  check("a holiday lasts at most three weeks", (await page.textContent("dialog #err")).includes("tres semanas"));
  await page.fill("dialog input[name=to]", "2027-04-08"); await page.click("dialog #he-f [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("the national level adds a holiday", (await calls(page, "holiday_save")).some((c) => c.name === "Cabañas" && c.organization_id && Number(c.opens_days) === 90));
  check("national holidays: no errors", !errors.length, errors.join(" | ")); }

// 23 Historia de la iglesia: events people add plus automatic milestones
{ const { page, errors } = await open("practica=1&role=enc", "#/informes/historia-iglesia"); await page.waitForSelector(".tl-item");
  const txt = await page.textContent("#view");
  check("timeline shows the founding and each Encargado", txt.includes("Fundación de la iglesia") && txt.includes("Daniel Pérez"));
  await page.click("#ch-new"); await page.waitForSelector("dialog[open] #ch-f");
  await page.fill("dialog input[name=title]", "Primer edificio propio"); await page.fill("dialog input[name=date]", "1995-01-01"); await page.selectOption("dialog select[name=prec]", "year");
  await page.selectOption("dialog select[name=kind]", "edificio"); await page.fill("dialog input[name=link]", "http://inseguro.com");
  await page.click("dialog #ch-f [type=submit]"); await page.waitForSelector("dialog #err:not([hidden])");
  check("photo links must be https", (await page.textContent("dialog #err")).includes("https"));
  await page.fill("dialog input[name=link]", "https://drive.google.com/drive/folders/abc"); await page.click("dialog #ch-f [type=submit]"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  check("event added with year-only date", (await calls(page, "church_event_save")).some((c) => c.title === "Primer edificio propio" && c.date_precision === "year" && c.kind === "edificio"));
  await page.waitForFunction(() => document.querySelector("#view").textContent.includes("Primer edificio propio"));
  await page.click('[data-k="auto"]'); await page.waitForFunction(() => !document.querySelector("#view").textContent.includes("Primer edificio propio"));
  check("filter: automatic milestones only", !(await page.locator(".tl-item.evento").count()));
  check("church history: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=zone", "#/informes/historia-iglesia"); await page.waitForSelector("#view .card");
  check("the zone picks a church to read", await page.locator("#ch-church").count() === 1);
  check("zone history: no errors", !errors.length, errors.join(" | ")); }

// Phone notices: turned on from the account menu, sent to the database, taken off when signing out
{ const { page, errors } = await open("role=enc", "#/inicio"); await page.waitForSelector("#profile-btn");
  await page.evaluate(() => {
    let sub = null; const mk = () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) } }), unsubscribe: async () => { sub = null; return true; } });
    const reg = { pushManager: { getSubscription: async () => sub, subscribe: async (o) => { window.__key = o.applicationServerKey.length; return (sub = mk()); } } };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve(reg), getRegistration: async () => reg, addEventListener() {} } });
    window.Notification = class { static permission = "default"; static async requestPermission() { this.permission = "granted"; return "granted"; } }; window.PushManager = window.PushManager || class {};
    const f = window.fetch; window.fetch = (u, ...a) => String(u).endsWith("/functions/v1/push") ? Promise.resolve(new Response(JSON.stringify({ key: btoa("k".repeat(65)) }))) : f(u, ...a);
  });
  await page.click("#profile-btn"); check("notices start off", (await page.getAttribute("[data-push]", "aria-pressed")) === "false");
  await page.click("[data-push]"); await page.waitForFunction(() => document.querySelector("[data-push]").getAttribute("aria-pressed") === "true");
  const c = await page.evaluate(() => window.__pushCalls || []);
  check("this device is registered with the app's key", c.some((x) => x[0] === "push_subscribe" && x[1].p.app === "secretaria" && x[1].p.endpoint.includes("fcm")) && (await page.evaluate(() => window.__key)) === 65);
  await page.click("[data-push]"); await page.waitForFunction(() => document.querySelector("[data-push]").getAttribute("aria-pressed") === "false");
  check("turned off: taken out of the database", (await page.evaluate(() => window.__pushCalls)).some((x) => x[0] === "push_unsubscribe"));
  check("notices: no errors", !errors.length, errors.join(" | ")); }

await browser.close(); srv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
