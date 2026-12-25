// Congregación texts. Spanish first, English as the option. Words shared with Secretaría and Finance
// (church name, greeting, hermano/hermana, close…) come from the Secretaría dictionary.
import { t as sharedT, getLang, setLang as setSharedLang, languages } from "../../js/i18n.js";

const own = {
  es: {
    appShort: "Congregación IDDI", appName: "Congregación", appTag: "Para los miembros de la iglesia",
    loading: "Cargando…", mainMenu: "Menú principal", more: "Más", toDay: "Cambiar a día", toNight: "Cambiar a noche", toggleMenu: "Mostrar u ocultar el menú",
    // sign-in
    signInHelp: "Escriba el correo que dio al Secretario de su iglesia. Le enviaremos un código para entrar, sin contraseña.",
    emailLabel: "Su correo electrónico", emailPh: "nombre@gmail.com", sendCode: "Enviarme el código",
    codeSent: "Enviamos un código a {email}. Puede tardar un minuto; revise también «Correo no deseado».",
    codeLabel: "Código", codePh: "123456", enterBtn: "Entrar", otherEmail: "Usar otro correo", resend: "Enviar otro código", resendIn: "Otro código en {s} s",
    orChurch: "¿Tiene correo de la iglesia?", googleBtn: "Entrar con Google",
    practiceStart: "Probar con datos de ejemplo", practiceHelp: "¿Solo quiere conocer la app? Pruébela sin iniciar sesión: nada se guarda.",
    practiceBar: "Modo práctica: datos de ejemplo, nada se guarda.", practiceAs: "Ver como", practiceLeave: "Salir de práctica",
    prMember: "Miembro (Rosa)", prSecretario: "Secretario local", prEncargado: "Encargado local", prSociety: "Secretaria de sociedad", prZone: "Secretario de zona",
    errNotRegistered: "Ese correo no está en ninguna ficha de miembro. Pida al Secretario local de su iglesia que lo agregue y vuelva a intentarlo.",
    errBadCode: "El código no es correcto o ya venció. Revise el último correo o pida otro código.",
    errWait: "Espere un momento antes de pedir otro código.", errBlocked: "Esta cuenta está bloqueada. Hable con el Encargado de su iglesia.",
    errEmail: "Escriba un correo válido.", errCode: "Escriba el código que le llegó.",
    noRecordTitle: "Todavía no está registrado", noRecordText: "Su correo no está unido a una ficha de miembro activa. Pida al Secretario local de su iglesia que revise su ficha.",
    signOut: "Cerrar sesión", signInError: "No se pudo entrar",
    // menu
    nHome: "Inicio", nProfile: "Mi perfil", nNews: "Anuncios", nPrayer: "Oración",
    nAdmin: "Administración", nDirectory: "Directorio", nMembers: "Miembros", nPublish: "Publicar anuncios", nRequests: "Peticiones",
    profileMenu: "Mi cuenta", preferences: "Preferencias", appearance: "Apariencia", themeAuto: "Automática", themeLight: "Día", themeDark: "Noche",
    // home
    churchOf: "Iglesia de {name}", services: "Horario de cultos", address: "Dirección", latestNews: "Últimos anuncios", seeAll: "Ver todos",
    askPrayer: "Pedir oración", seeProfile: "Ver mi perfil", noNews: "No hay anuncios por ahora.",
    adminTitle: "Para atender", toApprove: "Anuncios por aprobar", openPrayers: "Peticiones de oración", openCorrections: "Correcciones de datos",
    // profile
    pData: "Mis datos", pChurchLife: "Vida en la iglesia", pSocieties: "Sociedades y departamentos", pPositions: "Mis jerarquías", pFamily: "Mi familia",
    pEmergency: "Contacto de emergencia", pLeaders: "Responsables de mi iglesia",
    birth: "Nacimiento", phone: "Teléfono", email: "Correo", addressW: "Dirección", language: "Idioma", baptism: "Bautismo", presentation: "Presentación",
    joined: "Miembro desde", cameFrom: "Vino de", abilities: "Dones y servicio", since: "desde {d}", age: "{n} años", none: "—",
    notBaptized: "Sin bautismo registrado", noFamily: "No tiene una familia registrada.", noSocieties: "No está en ninguna sociedad todavía.",
    fixData: "¿Algo está mal? Pedir corrección", fixTitle: "Pedir una corrección", fixHelp: "Escriba qué dato está mal y cómo debe quedar. Le llega al Secretario local, que lo corrige en Secretaría.",
    fixPh: "Por ejemplo: mi fecha de nacimiento es el 4 de marzo de 1990.", fixSent: "Su pedido fue enviado al Secretario local.", myFixes: "Mis pedidos de corrección",
    readOnlyNote: "Sus datos los guarda el Secretario local de su iglesia. Si algo está mal, pida una corrección.",
    fx_open: "Pendiente", fx_done: "Corregido", fx_declined: "No se cambió",
    fr_cabeza: "Cabeza de familia", fr_head: "Cabeza de familia", fr_conyuge: "Cónyuge", fr_hijo: "Hijo", fr_hija: "Hija", fr_padre: "Padre", fr_madre: "Madre", fr_otro: "Familiar",
    pos_encargado: "Encargado", pos_suplente: "Segundo a cargo / Suplente", pos_secretario: "Secretario", pos_tesorero: "Tesorero", pos_lider: "Líder", pos_otro: "Otra jerarquía",
    // announcements
    newsHelp: "Anuncios aprobados para los miembros de su iglesia, su zona, su país y sus sociedades.",
    forSociety: "Para la Sociedad {s}", until: "Hasta {d}", kind_church: "Iglesia", kind_zone: "Zona", kind_national: "Nacional", kind_international: "Internacional", kind_society: "Sociedad", kind_department: "Departamento",
    soc_femenil: "Femenil", soc_varonil: "Varonil", soc_juvenil: "Juvenil", soc_infantil: "Infantil",
    // prayer
    prayerHelp: "Su petición llega a los responsables de su iglesia. No la ven los demás miembros.",
    prayerPh: "¿Por qué quiere que oremos?", prayerOnlyEnc: "Que la lea solo el Encargado (y su Suplente)", prayerSend: "Enviar petición", prayerSent: "Su petición fue enviada. Estaremos orando.",
    myPrayers: "Mis peticiones", noPrayers: "Todavía no ha enviado peticiones.", markAnswered: "Dios respondió", testimonyTitle: "¿Cómo respondió Dios?",
    testimonyHelp: "Opcional: cuéntelo en unas palabras para animar a los responsables.", testimonyPh: "Gracias a Dios…", saveBtn: "Guardar", cancel: "Cancelar",
    pr_open: "Enviada", pr_praying: "Orando", pr_answered: "Respondida", pr_closed: "Cerrada", leaderNote: "Nota del responsable", onlyEncTag: "Solo Encargado",
    errWriteRequest: "Escriba su petición.", errWriteFix: "Escriba qué debe cambiar.", errTooMany: "Demasiados mensajes seguidos. Intente mañana.",
    // admin: directory
    dirHelp: "Busque por iglesia quién está a cargo: Encargado, Suplente, directiva y líderes de sociedades y departamentos.",
    church: "Iglesia", allChurches: "Todas las iglesias", where: "Dónde", myZone: "Mi zona", myCountry: "Mi país", allCountries: "Todos los países",
    society: "Sociedad", allSocieties: "Todas", searchChurch: "Buscar iglesia", name: "Nombre", position: "Jerarquía", noMatches: "No hay resultados con estos filtros.",
    // admin: members
    membersHelp: "Solo lectura. Para agregar o cambiar datos use Secretaría.", level: "Jerarquía", search: "Buscar", searchPh: "Nombre o apellido",
    summaryTitle: "Resumen por iglesia", membersW: "Miembros", baptized: "Bautizados", presented: "Presentados", youth: "Jóvenes",
    nPeople: "{n} personas", history: "Historial", positionsHist: "Jerarquías (actuales y anteriores)", societiesHist: "Sociedades", current: "actual",
    st_active: "Activo", st_inactive: "Inactivo", st_moved: "Trasladado", st_deceased: "Fallecido", status: "Estado", family: "Familia",
    openInSec: "Abrir en Secretaría",
    // admin: publish
    publishHelp: "Escriba anuncios para los miembros. Se publican cuando los aprueba quien corresponde en su jerarquía.",
    rulesNote: "Iglesia: el Encargado o el Suplente aprueba · Zona: el Secretario de zona · Nacional e internacional: el Encargado y el Secretario, los dos.",
    newAnn: "Nuevo anuncio", editAnn: "Editar anuncio", annFor: "Para", annOnlySoc: "Solo para una sociedad", everyone: "Todos los miembros",
    title: "Título", body: "Anuncio", expires: "Mostrar hasta (opcional)", saveDraft: "Guardar borrador", sendApproval: "Enviar para aprobar",
    approve: "Aprobar", reject: "Devolver", withdraw: "Quitar", edit: "Editar", reason: "Motivo", rejectTitle: "Devolver con un motivo", withdrawTitle: "Quitar el anuncio",
    an_draft: "Borrador", an_pending: "Por aprobar", an_published: "Publicado", an_rejected: "Devuelto", an_withdrawn: "Quitado",
    need_church: "Necesita: Encargado o Suplente", need_zone: "Necesita: Secretario de zona", need_both: "Necesita: Encargado y Secretario",
    approvedBy: "Aprobado por {list}", by: "Por {name}", noAnns: "No hay anuncios todavía.", published: "¡Publicado!", sentForApproval: "Enviado para aprobar.",
    annSaved: "Borrador guardado.", errTitle: "Escriba un título.", errBody: "Escriba el anuncio.", errReason: "Escriba el motivo.", noWriteOrgs: "Su jerarquía no publica anuncios.",
    // admin: requests
    tabPrayer: "Oración", tabFix: "Correcciones", noOpen: "No hay peticiones.", markPraying: "Estamos orando", close: "Cerrar", noteOptional: "Nota para el hermano (opcional)",
    markDone: "Ya lo corregí", decline: "No cambiar", fixInSec: "Corríjalo en Secretaría y marque «Ya lo corregí».", done: "Listo",
    // general
    saved: "Guardado", send: "Enviar", ageCol: "Edad", pos_master: "Administrador Maestro", errNotAllowed: "No tiene permiso para esto.", errorGeneric: "Algo salió mal. Intente otra vez.",
    installApp: "Instalar app", installTitle: "Instalar Congregación IDDI",
    installHelp: "En Android o computadora: menú ⋮ del navegador → «Instalar app». En iPhone: en Safari toque Compartir → «Agregar a inicio».",
  },
  en: {
    appShort: "IDDI Congregation", appName: "Congregation", appTag: "For the members of the church",
    loading: "Loading…", mainMenu: "Main menu", more: "More", toDay: "Switch to day", toNight: "Switch to night", toggleMenu: "Show or hide the menu",
    signInHelp: "Type the email you gave your church Secretary. We'll send you a code to sign in, no password.",
    emailLabel: "Your email", emailPh: "name@gmail.com", sendCode: "Send me the code",
    codeSent: "We sent a code to {email}. It may take a minute; also check Spam.",
    codeLabel: "Code", codePh: "123456", enterBtn: "Sign in", otherEmail: "Use another email", resend: "Send another code", resendIn: "Another code in {s} s",
    orChurch: "Have a church email?", googleBtn: "Sign in with Google",
    practiceStart: "Try with sample data", practiceHelp: "Just want to see the app? Try it without signing in: nothing is saved.",
    practiceBar: "Practice mode: sample data, nothing is saved.", practiceAs: "View as", practiceLeave: "Leave practice",
    prMember: "Member (Rosa)", prSecretario: "Local Secretary", prEncargado: "Local Encargado", prSociety: "Society secretary", prZone: "Zone Secretary",
    errNotRegistered: "That email isn't on any member record. Ask your church's Local Secretary to add it, then try again.",
    errBadCode: "The code is wrong or expired. Check the latest email or ask for a new code.",
    errWait: "Please wait a moment before asking for another code.", errBlocked: "This account is blocked. Talk to your church's Encargado.",
    errEmail: "Enter a valid email.", errCode: "Enter the code you received.",
    noRecordTitle: "Not registered yet", noRecordText: "Your email isn't linked to an active member record. Ask your church's Local Secretary to check your record.",
    signOut: "Sign out", signInError: "Couldn't sign in",
    nHome: "Home", nProfile: "My profile", nNews: "Announcements", nPrayer: "Prayer",
    nAdmin: "Administration", nDirectory: "Directory", nMembers: "Members", nPublish: "Publish announcements", nRequests: "Requests",
    profileMenu: "My account", preferences: "Preferences", appearance: "Appearance", themeAuto: "Automatic", themeLight: "Day", themeDark: "Night",
    churchOf: "{name} church", services: "Service times", address: "Address", latestNews: "Latest announcements", seeAll: "See all",
    askPrayer: "Ask for prayer", seeProfile: "See my profile", noNews: "No announcements right now.",
    adminTitle: "To attend", toApprove: "Announcements to approve", openPrayers: "Prayer requests", openCorrections: "Data corrections",
    pData: "My details", pChurchLife: "Church life", pSocieties: "Societies and departments", pPositions: "My jerarquías", pFamily: "My family",
    pEmergency: "Emergency contact", pLeaders: "People in charge of my church",
    birth: "Birth", phone: "Phone", email: "Email", addressW: "Address", language: "Language", baptism: "Baptism", presentation: "Presentation",
    joined: "Member since", cameFrom: "Came from", abilities: "Gifts and service", since: "since {d}", age: "{n} years", none: "—",
    notBaptized: "No baptism recorded", noFamily: "No family recorded.", noSocieties: "Not in a society yet.",
    fixData: "Something wrong? Ask for a correction", fixTitle: "Ask for a correction", fixHelp: "Write which detail is wrong and how it should read. It goes to the Local Secretary, who fixes it in Secretaría.",
    fixPh: "For example: my birth date is March 4, 1990.", fixSent: "Your request was sent to the Local Secretary.", myFixes: "My correction requests",
    readOnlyNote: "Your church's Local Secretary keeps your details. If something is wrong, ask for a correction.",
    fx_open: "Pending", fx_done: "Fixed", fx_declined: "Not changed",
    fr_cabeza: "Head of family", fr_head: "Head of family", fr_conyuge: "Spouse", fr_hijo: "Son", fr_hija: "Daughter", fr_padre: "Father", fr_madre: "Mother", fr_otro: "Relative",
    pos_encargado: "Encargado", pos_suplente: "Second in charge / Suplente", pos_secretario: "Secretary", pos_tesorero: "Treasurer", pos_lider: "Leader", pos_otro: "Other jerarquía",
    newsHelp: "Approved announcements for the members of your church, zone, country and societies.",
    forSociety: "For the {s} Society", until: "Until {d}", kind_church: "Church", kind_zone: "Zone", kind_national: "National", kind_international: "International", kind_society: "Society", kind_department: "Department",
    soc_femenil: "Women's", soc_varonil: "Men's", soc_juvenil: "Youth", soc_infantil: "Children's",
    prayerHelp: "Your request goes to the people in charge of your church. Other members don't see it.",
    prayerPh: "What would you like us to pray for?", prayerOnlyEnc: "Only the Encargado (and his Suplente) may read it", prayerSend: "Send request", prayerSent: "Your request was sent. We'll be praying.",
    myPrayers: "My requests", noPrayers: "You haven't sent requests yet.", markAnswered: "God answered", testimonyTitle: "How did God answer?",
    testimonyHelp: "Optional: share it in a few words to encourage the leaders.", testimonyPh: "Thank God…", saveBtn: "Save", cancel: "Cancel",
    pr_open: "Sent", pr_praying: "Praying", pr_answered: "Answered", pr_closed: "Closed", leaderNote: "Note from the leader", onlyEncTag: "Encargado only",
    errWriteRequest: "Write your request.", errWriteFix: "Write what should change.", errTooMany: "Too many messages in a row. Try tomorrow.",
    dirHelp: "Look up by church who is in charge: Encargado, Suplente, board, and leaders of societies and departments.",
    church: "Church", allChurches: "All churches", where: "Where", myZone: "My zone", myCountry: "My country", allCountries: "All countries",
    society: "Society", allSocieties: "All", searchChurch: "Search church", name: "Name", position: "Jerarquía", noMatches: "No results with these filters.",
    membersHelp: "Read only. To add or change details, use Secretaría.", level: "Jerarquía", search: "Search", searchPh: "First or last name",
    summaryTitle: "Summary by church", membersW: "Members", baptized: "Baptized", presented: "Presented", youth: "Youth",
    nPeople: "{n} people", history: "History", positionsHist: "Jerarquías (current and past)", societiesHist: "Societies", current: "current",
    st_active: "Active", st_inactive: "Inactive", st_moved: "Moved", st_deceased: "Deceased", status: "Status", family: "Family",
    openInSec: "Open in Secretaría",
    publishHelp: "Write announcements for members. They are published once the right people at your jerarquía approve them.",
    rulesNote: "Church: the Encargado or the Suplente approves · Zone: the Zone Secretary · National and international: the Encargado and the Secretary, both.",
    newAnn: "New announcement", editAnn: "Edit announcement", annFor: "For", annOnlySoc: "Only for one society", everyone: "All members",
    title: "Title", body: "Announcement", expires: "Show until (optional)", saveDraft: "Save draft", sendApproval: "Send for approval",
    approve: "Approve", reject: "Send back", withdraw: "Take down", edit: "Edit", reason: "Reason", rejectTitle: "Send back with a reason", withdrawTitle: "Take the announcement down",
    an_draft: "Draft", an_pending: "To approve", an_published: "Published", an_rejected: "Sent back", an_withdrawn: "Taken down",
    need_church: "Needs: Encargado or Suplente", need_zone: "Needs: Zone Secretary", need_both: "Needs: Encargado and Secretary",
    approvedBy: "Approved by {list}", by: "By {name}", noAnns: "No announcements yet.", published: "Published!", sentForApproval: "Sent for approval.",
    annSaved: "Draft saved.", errTitle: "Write a title.", errBody: "Write the announcement.", errReason: "Write the reason.", noWriteOrgs: "Your jerarquía doesn't publish announcements.",
    tabPrayer: "Prayer", tabFix: "Corrections", noOpen: "No requests.", markPraying: "We're praying", close: "Close", noteOptional: "Note for the member (optional)",
    markDone: "I fixed it", decline: "Don't change", fixInSec: "Fix it in Secretaría, then mark “I fixed it”.", done: "Done",
    saved: "Saved", send: "Send", ageCol: "Age", pos_master: "Master Administrator", errNotAllowed: "You're not allowed to do this.", errorGeneric: "Something went wrong. Try again.",
    installApp: "Install app", installTitle: "Install IDDI Congregation",
    installHelp: "On Android or a computer: browser menu ⋮ → “Install app”. On iPhone: in Safari tap Share → “Add to Home Screen”.",
  },
};

export { getLang, languages };
export function setLang(l) { setSharedLang(l); }
export function t(key, vars) {
  const l = getLang();
  let s = (own[l] && own[l][key]) ?? own.es[key];
  if (s === undefined) return sharedT(key, vars);
  if (vars) for (const k of Object.keys(vars)) s = s.replaceAll("{" + k + "}", vars[k]);
  return s;
}

/** Turns a database or sign-in error into words a member can act on. */
export function friendly(err) {
  const m = (err && (err.message || err.error_description || err.msg)) || String(err || "");
  const map = [
    [/Database error saving new user|not been invited|Signups not allowed/i, "errNotRegistered"],
    [/blocked/i, "errBlocked"],
    [/expired|invalid.*(otp|token)|Token has expired/i, "errBadCode"],
    [/only request this after|rate limit|too many requests/i, "errWait"],
    [/Too many messages/i, "errTooMany"],
    [/Write your request/i, "errWriteRequest"], [/Write what needs to change/i, "errWriteFix"],
    [/Write a title/i, "errTitle"], [/Write the announcement/i, "errBody"], [/Enter the reason/i, "errReason"],
    [/record is not set up/i, "noRecordText"],
    [/Not allowed/i, "errNotAllowed"],
  ];
  for (const [re, key] of map) if (re.test(m)) return t(key);
  return m || t("errorGeneric");
}
