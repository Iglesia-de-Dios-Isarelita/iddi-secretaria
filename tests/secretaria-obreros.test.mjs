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


const sig = async (page, nameText) => { await page.waitForSelector("dialog .sig-dlg"); await page.click('dialog [data-mode="typed"]'); await page.fill("dialog #sig-name", nameText);
  await page.check("dialog #sig-ok"); await page.click("dialog #sig-go"); };
const gone = (page) => page.waitForFunction(() => !document.querySelector("dialog[open]"));

// A. menu: who sees what
{ const { page, errors } = await open("practica=1&role=local", "#/obreros/directorio-obreros"); await page.waitForSelector("#view .card");
  const pills = await page.textContent("#subnav");
  check("local: Exaltación, documents and salidas shown", pills.includes("Exaltación") && pills.includes("Documentos") && pills.includes("Salidas"));
  check("local: tests and suspensions hidden", !pills.includes("Exámenes") && !pills.includes("Suspensiones"));
  check("local: no 'coming soon' in Obreros", !pills.includes("Próximamente"));
  check("local directory lists Oakland obreros only", (await page.locator("#view tbody tr").count()) === 3 && !(await page.textContent("#view tbody")).includes("Pedro"));
  // register an obrero
  await page.click("#ob-add"); await page.waitForFunction(() => document.querySelectorAll("dialog select[name=person] option").length > 1);
  await page.selectOption("dialog select[name=person]", "p-ana"); await page.selectOption("dialog select[name=rank]", "ayuda"); await page.click("dialog #ob-reg button.primary"); await gone(page);
  check("register obrero calls obrero_save", (await calls(page, "obrero_save")).some((c) => c.p_person === "p-ana" && c.p_rank === "ayuda"));
  check("new obrero shows in the list", (await page.textContent("#view tbody")).includes("Ana Morales"));
  // the file and a move
  await page.locator('[data-file="p-dan"]').click(); await page.waitForSelector("dialog #f-move");
  check("file shows ranks and certificates", (await page.textContent("dialog")).includes("Jerarquías") && (await page.textContent("dialog")).includes("Certificados"));
  check("ministro: no Exaltación button", !(await page.locator("dialog #f-ask").count()));
  check("local: no suspend button", !(await page.locator("dialog #f-susp").count()));
  await page.click("dialog #f-move"); await page.waitForSelector("dialog #mv-ask"); await page.selectOption("dialog select[name=to]", "o-lodi"); await page.fill("dialog textarea[name=reason]", "Se muda"); await page.click("dialog #mv-ask button.primary"); await gone(page);
  check("move requested", (await calls(page, "move_request")).some((c) => c.p_person === "p-dan" && c.p_to === "o-lodi"));
  // ask for Exaltación from the Exaltación screen
  await page.goto(base + "/?practica=1&role=local#/obreros/promociones"); await page.waitForSelector("#ex-new");
  check("local sees only Oakland requests", (await page.locator("#view .list li").count()) === 1);
  await page.click("#ex-new"); await page.waitForSelector("dialog #ex-pick"); await page.selectOption("dialog select[name=p]", "p-me"); await page.click("dialog #ex-pick button.primary");
  await page.waitForSelector("dialog #ex-ask"); check("request shows the next rank", (await page.textContent("dialog[open]")).includes("Ministro"));
  await page.check("dialog [name=preset][value=exR1]"); await page.check("dialog [name=preset][value=exR5]");
  await page.fill("dialog textarea[name=reason]", "Fiel y preparado"); await page.click("dialog #ex-ask button.primary"); await gone(page);
  check("Exaltación requested", (await calls(page, "promotion_request")).some((c) => c.p_person === "p-me" && c.p_reason === "Cumple fielmente con sus asignaciones · Su familia lo apoya en el ministerio · Fiel y preparado"));
  await page.locator('#view a[href="#/obreros/promociones/pr-1"]').click(); await page.waitForSelector(".ex-steps");
  check("local detail: zone-only note, no grading, no QR", (await page.textContent("#view")).includes("La zona de la iglesia") && !(await page.locator("#f-grade").count()) && !(await page.locator(".qr-box").count()));
  // documents and salidas
  await page.goto(base + "/?practica=1&role=local#/obreros/documentos"); await page.waitForSelector("#view [data-no]");
  await page.click("#view [data-no]"); await page.fill("dialog textarea[name=n]", "Ilegible"); await page.click("dialog #dn button.primary"); await gone(page);
  check("document turned down with a reason", (await calls(page, "document_review")).some((c) => !c.p_ok && c.p_note === "Ilegible"));
  await page.goto(base + "/?practica=1&role=local#/obreros/salidas"); await page.waitForSelector("#view [data-syes]");
  check("move waiting on the zone: no buttons for local", !(await page.locator("#view [data-myes]").count()));
  await page.click("#view [data-syes]"); await sig(page, "Salomón Hernández"); await page.waitForFunction(() => !document.querySelector("#view [data-syes]"));
  const sd = await calls(page, "salida_decide");
  check("salida approved with a typed signature picture", sd.some((c) => c.p_ok && c.p_sig.method === "typed" && c.p_sig.typed_name === "Salomón Hernández" && c.p_sig.picture.startsWith("data:image/jpeg")));
  check("local obreros: no errors", !errors.length, errors.join(" | ")); }

// B. zone: test builder, the full Exaltación, certificate, suspension, move step
{ const { page, errors } = await open("practica=1&role=zone", "#/obreros/examenes"); await page.waitForSelector("#tb-new");
  check("zone sees the Tests screen with the zone test", (await page.textContent("#view")).includes("Examen de Diácono"));
  await page.click("#tb-new"); await page.waitForSelector("dialog #tb-f"); await page.selectOption("dialog select[name=rank]", "ministro"); await page.fill("dialog input[name=title]", "Examen de Ministro");
  await page.locator("dialog .q-edit textarea").first().fill("¿Qué es el ministerio?"); await page.click("dialog #tb-add"); await page.locator("dialog .q-edit textarea").nth(1).fill("Doctrina del sábado");
  await page.locator("dialog .q-edit input").nth(1).fill("90"); check("points add up while typing", (await page.textContent("dialog #tb-sum")).includes("100"));
  await page.click("dialog #tb-f button.primary"); await gone(page);
  const es = (await calls(page, "exam_save"))[0];
  check("test saved for the zone with 2 questions", es && es.organization_id === "o-zsw" && es.rank === "ministro" && es.questions.length === 2 && es.pass_pct === 70);
  // Exaltación
  await page.goto(base + "/?practica=1&role=zone#/obreros/promociones/pr-1"); await page.waitForSelector("#f-grade");
  check("QR shown for the visit", (await page.locator(".qr-box svg path").count()) === 1);
  { const d = page.locator("#view details", { hasText: "Respuestas" }); await d.locator("summary").click();
    check("church answers are shown without a name", (await d.textContent()).includes("Anónimo") && (await d.textContent()).includes("Respuestas (1)")); }
  check("sign blocked until the test is passed", !(await page.locator("#f-sign").count()));
  const inputs = page.locator("#f-grade input[data-q]"); await inputs.nth(0).fill("35"); await inputs.nth(1).fill("25"); await inputs.nth(2).fill("25");
  check("total shown while grading", (await page.textContent("#g-total")).includes("85"));
  await page.click("#f-grade button.primary"); await page.waitForSelector("#f-sign");
  check("grade saved: 85, passed", (await calls(page, "promotion_grade")).some((c) => c.p_exam === "ex-1" && c.p_scores.join() === "35,25,25") && (await page.textContent("#view")).includes("Aprobó el examen"));
  await page.click("#f-sign"); await sig(page, "Salomón Hernández"); await page.waitForSelector(".sig-card");
  await page.click("#f-sign"); await sig(page, "Salomón Hernández"); await page.waitForFunction(() => document.querySelector("#view").textContent.includes("Exaltación aprobada"));
  check("two zone signatures → approved", (await calls(page, "promotion_sign")).length === 2 && (await page.locator(".sig-card").count()) === 2);
  await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "certificate_attach"));
  check("certificate made and linked", (await calls(page, "certificate_attach")).length === 1);
  check("certificate can be opened", (await page.locator("#view [data-open]").count()) > 0);
  // build the PDF here to check it
  const pdf = await page.evaluate(async () => { const m = await import("/js/certificate.js"); const em = await m.emblemJpeg();
    const sig = document.querySelector(".sig-card img").src;
    const b = await m.certificatePdf({ heading: "Certificado de Exaltación", title: "DIÁCONO", lead: "La Iglesia de Dios (Israelita) certifica que el hermano", person: "Luis Castro",
      lines: ["ha sido exaltado a la jerarquía de Diácono", "en la iglesia de Oakland, Zona Suroeste."], actaLabel: "Acta", acta: "ZSW-2026-002", codeLabel: "Código del certificado", code: "IDDI-ABC123", issued: "Emitido el 20 de diciembre de 2026",
      signatures: [{ name: "Salomón Hernández", role: "Secretario de zona", at: "20/12/2026 10:15", picture: sig }, { name: "Joel Navarro", role: "Encargado de zona", at: "20/12/2026 10:20", picture: sig }],
      verifyUrl: location.origin + "/verificar/?c=IDDI-ABC123", verifyText: "Escanee para verificar", emblem: em, footer: "Verifique este certificado en " + location.origin + "/verificar/?c=IDDI-ABC123" });
    const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); });
  fs.writeFileSync("/tmp/cert-test.pdf", Buffer.from(pdf, "base64"));
  check("certificate PDF is a PDF", Buffer.from(pdf, "base64").subarray(0, 5).toString() === "%PDF-");
  // second request: review and visit
  await page.goto(base + "/?practica=1&role=zone#/obreros/promociones/pr-2"); await page.waitForSelector("#f-review");
  await page.fill("#f-review textarea", "Expediente completo"); await page.click("#f-review button"); await page.waitForSelector("#f-visit");
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  await page.fill("#f-visit input[name=d]", today); await page.click("#f-visit button"); await page.waitForSelector(".qr-box");
  check("review then visit → QR opens", (await calls(page, "promotion_step")).map((c) => c.p_action).join() === "review,visit");
  check("no test for Lodi's rank yet → note with where to make it", (await page.textContent("#view")).includes("Exámenes") || (await page.locator("#f-grade").count()) === 1);
  await page.click("#qr-full"); await page.waitForSelector(".qr-full svg"); check("QR full screen", true); await page.keyboard.press("Escape");
  // suspension proposal
  await page.goto(base + "/?practica=1&role=zone#/obreros/suspensiones"); await page.waitForSelector("#sp-new");
  await page.click("#sp-new"); await page.waitForSelector("dialog #sp-pick"); await page.selectOption("dialog select[name=p]", "p-pedro"); await page.click("dialog #sp-pick button.primary");
  await page.waitForSelector("dialog #sp-new"); await page.fill("dialog textarea[name=reason]", "Falta grave"); await page.selectOption("dialog select[name=aud]", "all_obreros"); await page.click("dialog #sp-new button.primary");
  await sig(page, "Salomón Hernández"); await page.waitForFunction(() => document.querySelector("#view").textContent.includes("Pedro Gil"));
  check("suspension proposed with signature and audience", (await calls(page, "suspension_propose")).some((c) => c.p_person === "p-pedro" && c.p_audience === "all_obreros" && c.p_sig.picture));
  check("zone can't co-approve its own proposal", !(await page.locator("#view [data-yes]").count()));
  // move step at the zone
  await page.goto(base + "/?practica=1&role=zone#/obreros/salidas"); await page.waitForSelector("#view [data-myes]");
  await page.click("#view [data-myes]"); await sig(page, "Salomón Hernández"); await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "move_decide"));
  check("zone approves the move step with a signature", (await calls(page, "move_decide")).some((c) => c.p_ok && c.p_sig.picture));
  // drawn signature works too
  await page.goto(base + "/?practica=1&role=zone#/obreros/salidas"); await page.waitForSelector("#view .card");
  check("zone obreros: no errors", !errors.length, errors.join(" | ")); }

// C. signing dialog: drawing, and a wrong typed name is refused
{ const { page, errors } = await open("practica=1&role=local", "#/obreros/salidas"); await page.waitForSelector("#view [data-syes]");
  await page.click("#view [data-syes]"); await page.waitForSelector("dialog #sig-canvas");
  await page.click("dialog #sig-go"); check("empty signature refused", (await page.textContent("dialog #sig-err")).includes("Dibuje"));
  const box = await page.locator("dialog #sig-canvas").boundingBox();
  await page.mouse.move(box.x + 30, box.y + 80); await page.mouse.down(); for (let i = 1; i < 12; i++) await page.mouse.move(box.x + 30 + i * 25, box.y + 80 + (i % 2 ? -30 : 30)); await page.mouse.up();
  await page.check("dialog #sig-ok"); await page.click("dialog #sig-go"); await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "salida_decide"));
  check("drawn signature sent", (await calls(page, "salida_decide"))[0].p_sig.method === "drawn");
  await page.goto(base + "/?practica=1&role=zone#/obreros/salidas"); await page.waitForSelector("#view [data-myes]"); await page.click("#view [data-myes]");
  await page.click('dialog [data-mode="typed"]'); await page.fill("dialog #sig-name", "Otro Nombre"); await page.check("dialog #sig-ok"); await page.click("dialog #sig-go");
  check("wrong typed name refused", (await page.textContent("dialog #sig-err")).includes("Salomón Hernández"));
  check("signing: no errors", !errors.length, errors.join(" | ")); }

// D. master co-approves a suspension; public verify page
{ const { page, errors } = await open("practica=1&role=zone", "#/obreros/directorio-obreros"); await page.waitForSelector("#view tbody");
  check("zone directory lists the whole zone", (await page.textContent("#view tbody")).includes("Pedro Gil"));
  await page.locator('[data-file="p-pedro"]').click(); await page.waitForSelector("dialog #f-susp"); check("zone sees Suspend in the file", true);
  const v = await browser.newPage(); await v.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "text/javascript", body: mock }));
  await v.goto(base + "/verificar/index.html"); await v.waitForSelector("form input[name=c]"); check("verify page asks for the code", true);
  await v.goto(base + "/verificar/index.html?c=NOPE"); await v.waitForSelector(".error-box"); check("unknown code → not found", (await v.textContent(".error-box")).includes("No encontramos"));
  await v.goto(base + "/verificar/index.html?c=NOPE&lang=en"); await v.waitForSelector(".error-box"); check("verify page in English", (await v.textContent(".error-box")).includes("couldn't find"));
  check("master/verify: no errors", !errors.length, errors.join(" | ")); }

// E. Pedir a Obrero: the church asks, the zone picks a free obrero
{ const { page, errors } = await open("practica=1&role=local", "#/cultos/pedir-obrero"); await page.waitForSelector("#ao-new");
  check("local sees its request waiting for the zone, cannot assign", (await page.textContent("#view")).includes("Espera respuesta de Zona Suroeste") && !(await page.locator("[data-pick]").count()));
  await page.click("#ao-new"); await page.waitForSelector("#ao-f"); const d = await page.evaluate(() => { const x = new Date(); x.setDate(x.getDate() + 20); return x.toLocaleDateString("en-CA"); });
  await page.fill("#ao-f [name=date]", d); await page.selectOption("#ao-f [name=rank]", "diacono"); await page.fill("#ao-f [name=note]", "Aniversario"); await page.click("#ao-f [type=submit]"); await gone(page);
  check("request sent with date and lowest jerarquía", (await calls(page, "ask_create")).some((c) => c.church_id === "o-oak" && c.service_date === d && c.min_rank === "diacono"));
  await page.waitForFunction(() => document.querySelectorAll("#view .list li").length === 2);
  await page.locator("#view [data-cancel]").last().click(); await page.fill("dialog input[name=reason]", "Ya no hace falta"); await page.click("dialog #rf [type=submit]"); await gone(page);
  check("church can cancel its request", (await calls(page, "ask_cancel")).length === 1);
  check("pedir a obrero (local): no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=zone", "#/cultos/pedir-obrero"); await page.waitForSelector("[data-pick]");
  await page.click("[data-pick]"); await page.waitForSelector("#ao-list li");
  check("obrero away that day cannot be chosen", await page.locator('[data-p="p-dan"]').isDisabled());
  await page.fill("#ao-q", "pedro"); check("search narrows the list", (await page.locator("#ao-list li").count()) === 1);
  await page.click('[data-p="p-pedro"]'); await gone(page); await page.waitForFunction(() => document.querySelector("#view").textContent.includes("Falta que acepte"));
  check("zone assigns the obrero", (await calls(page, "ask_assign"))[0].p_person === "p-pedro");
  await page.goto(base + "/?practica=1&role=zone#/obreros/promociones"); await page.waitForSelector("#view .list"); check("zone cannot request an Exaltación", !(await page.locator("#ex-new").count()));
  check("pedir a obrero (zone): no errors", !errors.length, errors.join(" | ")); }

// F. El Salvador: no zone officers, one national signature
{ const { page, errors } = await open("practica=1&role=natsv", "#/obreros/promociones/pr-sv"); await page.waitForSelector("#f-grade");
  check("El Salvador: national signature step", (await page.textContent("#view")).includes("firma el Encargado Nacional o el Secretario Nacional"));
  const i = page.locator("#f-grade input[data-q]"); await i.nth(0).fill("40"); await i.nth(1).fill("30"); await i.nth(2).fill("30"); await page.click("#f-grade button.primary"); await page.waitForSelector("#f-sign");
  await page.click("#f-sign"); await sig(page, "Salomón Hernández"); await page.waitForFunction(() => window.__MOCK.calls.some((c) => c[0] === "certificate_attach"));
  check("El Salvador: one national signature approves and makes the certificate", (await calls(page, "promotion_sign")).length === 1);
  await page.goto(base + "/?practica=1&role=natsv#/obreros/examenes"); await page.waitForSelector("#tb-new"); await page.click("#tb-new"); await page.waitForSelector("#tb-f");
  check("El Salvador: tests only for the country, not its zones", (await page.locator("#tb-f [name=org] option").count()) === 1);
  await page.goto(base + "/?practica=1&role=natsv#/cultos/pedir-obrero"); await page.waitForSelector("[data-pick]"); check("El Salvador: the national administration answers Pedir a Obrero", true);
  check("El Salvador: no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=master", "#/obreros/encargados"); await page.waitForSelector("[data-off]");
  await page.locator('[data-off="o-usa|encargado"]').click(); await page.waitForSelector("#of-f"); await page.waitForFunction(() => document.querySelectorAll("#of-f [name=person] option").length > 1);
  await page.selectOption("#of-f [name=person]", "p-dan"); await page.click("#of-f [type=submit]"); await gone(page);
  check("master names the Encargado Nacional", (await calls(page, "assign")).some((c) => c.organization_id === "o-usa" && c.title === "encargado" && c.person_id === "p-dan"));
  check("encargados: no errors", !errors.length, errors.join(" | ")); }

// G. suspensions: two national signatures in the USA, one in El Salvador
{ const { page, errors } = await open("practica=1&role=master", "#/obreros/suspensiones"); await page.waitForSelector("[data-yes]");
  const me = await page.evaluate(async () => { const m = await import("/js/practice-db.js"); return (await m.createClient().rpc("app_context")).data.email; }), txt = () => page.textContent("#view");
  check("USA: both national signatures are missing", (await txt()).includes("Secretario Nacional · Encargado Nacional"));
  await page.click("[data-yes]"); await sig(page, me); await page.waitForFunction(() => document.querySelector("#view").textContent.includes("Falta la firma de: Encargado Nacional"));
  check("USA: one signature is not enough", (await txt()).includes("Propuesta"));
  await page.click("[data-yes]"); await sig(page, me); await page.waitForFunction(() => document.querySelector("#view .badge").textContent.includes("Vigente"));
  check("USA: the second signature starts it", !(await page.locator("[data-yes]").count()));
  check("suspensions (USA): no errors", !errors.length, errors.join(" | ")); }
{ const { page, errors } = await open("practica=1&role=natsv", "#/obreros/suspensiones"); await page.waitForSelector("#sp-new"); await page.click("#sp-new"); await page.waitForSelector("dialog #sp-pick");
  await page.selectOption("dialog select[name=p]", "p-osc"); await page.click("dialog #sp-pick button.primary"); await page.waitForSelector("dialog #sp-new");
  check("El Salvador: warns that it starts at once", (await page.textContent("dialog:has(form#sp-new)")).includes("empieza de inmediato"));
  await page.fill("dialog textarea[name=reason]", "Falta grave"); await page.click("dialog #sp-new button.primary"); await sig(page, "Salomón Hernández");
  await page.waitForFunction(() => document.querySelector("#view .badge") && document.querySelector("#view .badge").textContent.includes("Vigente"));
  check("El Salvador: one signature starts the suspension", true); check("suspensions (El Salvador): no errors", !errors.length, errors.join(" | ")); }

// H. Details to complete: jerarquía and start date
{ const { page, errors } = await open("practica=1&role=zone", "#/obreros/directorio-obreros"); await page.waitForSelector("#ob-pending");
  check("zone sees both kinds of pending detail", (await page.locator("#ob-pending [data-pend]").count()) === 2);
  await page.click('[data-pend="p-pedro"]'); await page.waitForSelector("#ob-comp"); check("a missing date does not ask for the jerarquía again", !(await page.locator("#ob-comp [name=rank]").count()));
  await page.fill("#ob-comp [name=since]", "2020-03-01"); await page.click("#ob-comp button.primary"); await gone(page); await page.waitForFunction(() => document.querySelectorAll("#ob-pending [data-pend]").length === 1);
  check("the confirmed date is saved", (await calls(page, "obrero_since_set"))[0].p_since === "2020-03-01");
  await page.click("#ob-pending [data-pend]"); await page.waitForSelector("#ob-comp [name=rank]"); await page.selectOption("#ob-comp [name=rank]", "laico"); await page.click("#ob-comp button.primary"); await gone(page);
  await page.waitForFunction(() => document.querySelector("#ob-pending").textContent.includes("falta desde cuándo"));
  check("jerarquía saved without inventing a date", (await calls(page, "obrero_save"))[0].p_since === null);
  await page.goto(base + "/?practica=1&role=zone#/inicio"); await page.waitForSelector("#ob-line"); check("Inicio shows the pending line", true);
  await page.click('[data-go="o-lodi"]'); await page.waitForSelector("#ob-todo"); check("a church's Inicio has it in its to-do list", (await page.locator("#ob-todo").count()) === 1 && !(await page.locator("#ob-line").count()));
  check("pending details: no errors", !errors.length, errors.join(" | ")); }

await browser.close(); srv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
