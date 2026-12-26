// "drive": saves, opens and removes files in the church's Google Shared drive.
// The database decides who may do what (file_begin, file_finish, file_open, file_remove); this function only
// talks to Google after the database says yes, using the robot account (GOOGLE_SERVICE_ACCOUNT) and DRIVE_ID.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = ["https://iddi-secretaria.vercel.app", "https://iddi-obreros.vercel.app", "https://iddi-congregacion.vercel.app", "https://iddi-academia.vercel.app", "http://localhost:8080"];
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";
const ALL = "supportsAllDrives=true";

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

// ---------- Google access with the robot account ----------
let token: { value: string; until: number } | null = null;
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = ""; bytes.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function googleToken(): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const raw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT");
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT is not set");
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/drive", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("Google sign-in for the robot account failed: " + (j.error_description || j.error));
  token = { value: j.access_token, until: Date.now() + j.expires_in * 1000 };
  return token.value;
}
async function g(path: string, init: RequestInit = {}) {
  const r = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${await googleToken()}` } });
  if (!r.ok) throw new Error(`Google Drive ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
}
// DRIVE_ID may be a Shared drive's id or a folder inside a Shared drive; work out the root folder and the drive.
let root: { folder: string; drive: string; name: string } | null = null;
async function base() {
  if (root) return root;
  const raw = (Deno.env.get("DRIVE_ID") || "").trim().replace(/^.*\/folders\//, "").replace(/[?#].*$/, "");
  if (!raw) throw new Error("DRIVE_ID is not set");
  const r = await fetch(`${DRIVE}/files/${raw}?${ALL}&fields=id,name,driveId,mimeType`, { headers: { Authorization: `Bearer ${await googleToken()}` } });
  if (r.status === 404) throw new Error(`The robot account cannot see "${raw}". Add it to the Shared drive as Content manager, and check DRIVE_ID.`);
  if (!r.ok) throw new Error(`Google Drive ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const f = await r.json();
  if (!f.driveId) throw new Error(`"${f.name}" is in someone's My Drive, not in a Shared drive. Use a Shared drive (or a folder inside one).`);
  root = { folder: f.id, drive: f.driveId, name: f.name };
  return root;
}

// Folder by folder, find it or create it. Remembered while the function stays warm.
const folders = new Map<string, string>();
async function ensureFolders(names: string[]): Promise<string> {
  const b = await base(); let parent = b.folder, key = "";
  for (const raw of names) {
    const name = String(raw).replace(/[\/\\]/g, "-").slice(0, 120);
    key += "/" + name;
    const known = folders.get(key); if (known) { parent = known; continue; }
    const q = `'${parent}' in parents and name = '${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}' and mimeType = '${FOLDER}' and trashed = false`;
    const found = await (await g(`${DRIVE}/files?${ALL}&includeItemsFromAllDrives=true&corpora=drive&driveId=${b.drive}&fields=files(id)&q=${encodeURIComponent(q)}`)).json();
    let id = found.files?.[0]?.id;
    if (!id) id = (await (await g(`${DRIVE}/files?${ALL}&fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).json()).id;
    folders.set(key, id); parent = id;
  }
  return parent;
}
async function uploadTo(folder: string, name: string, mime: string, bytes: Uint8Array): Promise<string> {
  const start = await g(`${UPLOAD}/files?uploadType=resumable&${ALL}&fields=id`, {
    method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mime, "X-Upload-Content-Length": String(bytes.length) },
    body: JSON.stringify({ name, parents: [folder] }),
  });
  const done = await g(start.headers.get("Location")!, { method: "PUT", headers: { "Content-Type": mime }, body: bytes });
  return (await done.json()).id;
}

// ---------- requests ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "";
  try {
    // Health check: proves the robot can reach the Shared drive and write to it. Returns no church data.
    if (action === "health") try {
      const b = await base();
      const sa = JSON.parse(Deno.env.get("GOOGLE_SERVICE_ACCOUNT") || "{}");
      const test = await ensureFolders(["_prueba-conexion"]);
      const fid = await uploadTo(test, "prueba.txt", "text/plain", new TextEncoder().encode("ok " + new Date().toISOString()));
      // Content managers can't delete for good in a Shared drive; the test goes to the trash instead.
      const steps: string[] = ["folder", "upload"];
      await g(`${DRIVE}/files/${fid}?${ALL}&fields=id,name`).then(() => steps.push("read"));
      await g(`${DRIVE}/files/${test}?${ALL}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) }).then(() => steps.push("trash"));
      folders.delete("/_prueba-conexion");
      return json(req, { ok: true, folder: b.name, robot: sa.client_email, steps });
    } catch (e) {
      let robot = ""; try { robot = JSON.parse(Deno.env.get("GOOGLE_SERVICE_ACCOUNT") || "{}").client_email || ""; } catch { robot = "(GOOGLE_SERVICE_ACCOUNT is not valid JSON)"; }
      return json(req, { ok: false, robot, error: (e as Error).message }, 500);
    }

    const auth = req.headers.get("Authorization") || "";
    const apikey = req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "";
    if (!auth.startsWith("Bearer ")) return json(req, { error: "Not allowed" }, 401);
    // The database sees the signed-in person, so its rules apply exactly as in the app.
    const db = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const rpc = async (fn: string, args: Record<string, unknown>) => { const { data, error } = await db.rpc(fn, args); if (error) throw Object.assign(new Error(error.message), { status: 403 }); return data; };

    // Academia keeps its own list of documents and its own rules; the Drive part is the same.
    const ac = url.searchParams.get("app") === "academia", fn = (n: string) => (ac ? "ac_" : "") + n;

    if (action === "upload" && req.method === "POST") {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return json(req, { error: "No file" }, 400);
      if (ac) {   // the kind of file is read from its first bytes: a page or program renamed as a photo is refused
        const h = [...new Uint8Array(await file.slice(0, 8).arrayBuffer())].map((b) => b.toString(16).padStart(2, "0")).join("");
        const real = h.startsWith("25504446") ? "application/pdf" : h.startsWith("ffd8ff") ? "image/jpeg" : h === "89504e470d0a1a0a" ? "image/png" : "";
        if (!real || real !== file.type) return json(req, { error: "Use a PDF, JPG or PNG file" }, 400);
      }
      const begun = await rpc(fn("file_begin"), { p_purpose: form.get("purpose"), p_person: form.get("person") || null, p_org: form.get("org") || null, p_name: file.name, p_mime: file.type || "application/octet-stream", p_size: file.size });
      const folder = await ensureFolders(begun.folders);
      const stamp = new Date().toISOString().slice(0, 10);
      const gid = await uploadTo(folder, `${stamp} ${file.name}`, file.type || "application/octet-stream", new Uint8Array(await file.arrayBuffer()));
      await rpc(fn("file_finish"), { p_file: begun.file_id, p_drive_id: gid });
      return json(req, { file_id: begun.file_id });
    }
    if (action === "open") {
      const f = await rpc(fn("file_open"), { p_file: url.searchParams.get("id") });
      const r = await g(`${DRIVE}/files/${f.drive_id}?alt=media&${ALL}`);
      return new Response(r.body, { headers: { ...cors(req), "Content-Type": f.mime, "Cache-Control": "private, max-age=300",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, "X-Content-Type-Options": "nosniff" } });
    }
    if (action === "remove" && req.method === "POST") {
      const { id } = await req.json();
      const gid = await rpc("file_remove", { p_file: id });
      // Moved to the Shared drive's trash, so it can still be recovered for 30 days.
      if (gid) await g(`${DRIVE}/files/${gid}?${ALL}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
      return json(req, { ok: true });
    }
    return json(req, { error: "Unknown action" }, 400);
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    console.error(action, (e as Error).message);
    return json(req, { error: (e as Error).message }, status);
  }
});
