// Appearance (automatic, day, night) and screen colour, kept on this device and in the person's account.
export const THEMES = ["auto", "light", "dark"];
export const ACCENTS = ["blue", "green", "purple"];
const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
export let themePref = get("iddi.sec.theme", "auto");
export let accentPref = get("iddi.sec.accent", "blue");
export const isDark = () => themePref === "dark" || (themePref === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
export function applySkin() {
  const r = document.documentElement;
  if (themePref === "auto") r.removeAttribute("data-theme"); else r.dataset.theme = themePref;
  r.dataset.accent = accentPref;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = isDark() ? "#0B1220" : { blue: "#2563EB", green: "#15803D", purple: "#7C3AED" }[accentPref];
}
export function setTheme(m) { if (!THEMES.includes(m)) return; themePref = m; put("iddi.sec.theme", m); applySkin(); }
export function setAccent(a) { if (!ACCENTS.includes(a)) return; accentPref = a; put("iddi.sec.accent", a); applySkin(); }
// account values (automatic/light/dark) → this device's names
export function adopt(prefs) {
  if (!prefs) return;
  if (prefs.appearance) { themePref = { automatic: "auto", light: "light", dark: "dark" }[prefs.appearance] || themePref; put("iddi.sec.theme", themePref); }
  if (prefs.accent && ACCENTS.includes(prefs.accent)) { accentPref = prefs.accent; put("iddi.sec.accent", accentPref); }
  applySkin();
}
applySkin();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applySkin);
