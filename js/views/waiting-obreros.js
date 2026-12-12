// Calendario de predicadores and Pedir a Obrero need the Obreros database (built in the Obreros app's chat).
import { t } from "../i18n.js";
import { html, setHTML } from "../util.js";
export function render(view) {
  if (location.hash.includes("cartas")) return setHTML(view, html`<section class="card glass soon"><h2>${t("waitObrerosTitle")}</h2><p class="muted">${t("waitLettersText")}</p><a class="btn soft" href="#/correspondencia/circulares">${t("sCirculars")}</a></section>`);
  setHTML(view, html`<section class="card glass soon"><h2>${t("waitObrerosTitle")}</h2><p class="muted">${t("waitObrerosText")}</p><a class="btn soft" href="#/cultos/cultos">${t("sServices")}</a></section>`);
}
