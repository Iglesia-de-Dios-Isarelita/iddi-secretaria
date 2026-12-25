// Obreros texts. Spanish first, English as the option. Words shared with Secretaría (church name, greeting,
// hermano, close…) come from the Secretaría dictionary.
import { t as sharedT, getLang, setLang as setSharedLang, languages } from "../../js/i18n.js";

const own = {
  es: {
    appShort: "Obreros IDDI", appName: "Obreros", loading: "Cargando…", mainMenu: "Menú principal", more: "Más",
    toDay: "Cambiar a día", toNight: "Cambiar a noche", toggleMenu: "Mostrar u ocultar el menú",
    signInHelp: "Para los obreros de la iglesia. Entre con su correo de la iglesia.", googleBtn: "Entrar con Google",
    practiceStart: "Probar con datos de ejemplo", practiceHelp: "¿Solo quiere conocer la app? Pruébela sin iniciar sesión: nada se guarda.",
    practiceBar: "Modo práctica: datos de ejemplo, nada se guarda.", practiceAs: "Ver como", practiceLeave: "Salir de práctica",
    prObrero: "Obrero (Daniel, Diácono)", prLaico: "Obrero nuevo (Luis, Laico)", prSuspended: "Obrero suspendido", prNone: "Correo sin registro de obrero",
    errNotRegistered: "Ese correo no está invitado. Entre con su correo de la iglesia o pida al Secretario local que revise su ficha.",
    errBlocked: "Su acceso está detenido. Hable con el Encargado de su iglesia.",
    notObreroTitle: "Todavía no está registrado como obrero",
    notObreroText: "Su correo no aparece en el registro de obreros. Si ya es obrero, pida al Secretario local de su iglesia que lo registre en Secretaría. Use siempre su correo de la iglesia.",
    suspendedTitle: "Su credencial está suspendida",
    suspendedText: "Mientras dure la suspensión no puede predicar ni usar la app. Cuando termine, todo vuelve a funcionar. Si tiene preguntas, hable con su zona.",
    signOut: "Cerrar sesión", signInError: "No se pudo entrar",
    nHome: "Inicio", nAgenda: "Agenda", nRequests: "Solicitudes", nFile: "Expediente", nMore: "Más",
    profileMenu: "Mi cuenta", appearance: "Apariencia", themeAuto: "Automática", themeLight: "Día", themeDark: "Noche", language: "Idioma",
    // credential
    credential: "Credencial de obrero", active: "Activo", suspended: "Suspendido", canPreach: "Puede predicar", since: "desde {d}",
    qrLabel: "Código de credencial", showCode: "Mostrar credencial",
    codeTitle: "Mi credencial", codeHelp: "Muéstrelo cuando visite otra iglesia. El Secretario puede buscar su nombre en «¿Puede predicar?» para ver que está activo.",
    rank_laico: "Laico", rank_ayuda: "Ayuda", rank_diacono: "Diácono", rank_ministro: "Ministro",
    // home
    nextPreaching: "Próxima predicación", noPreaching: "No tiene predicaciones asignadas por ahora.",
    accept: "Aceptar", decline: "No puedo", accepted: "Aceptada", pendingAnswer: "Por responder",
    acceptedNote: "Aceptada. La iglesia ya fue avisada.", declineTitle: "No puedo predicar", declineHelp: "Diga brevemente por qué. Le llega a quien lo asignó.",
    declineNote: "Motivo", declined: "Rechazada. Se avisó a quien lo asignó.",
    qSalida: "Notificar Salida", qMove: "Pedir traslado", qLibrary: "Biblioteca", qCheck: "¿Puede predicar?",
    notices: "Avisos", noNotices: "No tiene avisos.", markRead: "Marcar como leídos",
    calNote: "Las fechas que acepta se añaden a su Google Calendar de la iglesia, con avisos 1 semana y 3 días antes.",
    inCalendar: "En su calendario", addCalendar: "Añadir a mi calendario", calAdded: "Añadida a su Google Calendar.", calFailed: "Aceptada, pero no se pudo añadir a su calendario. Toque «Añadir a mi calendario» más tarde.",
    // agenda
    week: "Esta semana", upcoming: "Próximas fechas", nothingDay: "Nada asignado este día.", unavailableDays: "Días que no puede predicar",
    addUnavailable: "No disponible", unavailableHelp: "Marque los días que no puede predicar (viaje, trabajo, salud). Los secretarios no podrán asignarle esos días.",
    from: "Desde", to: "Hasta", note: "Nota (opcional)", save: "Guardar", remove: "Quitar", noUnavailable: "No ha marcado días.",
    removedOk: "Quitado.", savedOk: "Guardado.", at: "a las {t}", service: "Culto",
    // requests
    myRequests: "Mis solicitudes", noRequests: "No tiene solicitudes.", newRequest: "Nueva solicitud", whatToDo: "¿Qué desea hacer?",
    salidaHelp: "Avise a su Secretario local cuando sale de viaje, de vacaciones o a visitar otra iglesia.",
    moveHelp: "Pida cambiarse a otra iglesia, zona o país. Cada jerarquía firma en orden y usted ve dónde va.",
    kind: "Tipo", kind_viaje: "Viaje", kind_vacaciones: "Vacaciones", kind_visita: "Visita a otra iglesia",
    visiting: "Iglesia que visitará", destination: "Lugar (opcional)", chooseChurch: "Elija la iglesia", send: "Enviar",
    salidaSent: "Aviso enviado a su Secretario local.", moveSent: "Solicitud enviada. Puede seguirla en Solicitudes.",
    newChurch: "Nueva iglesia", reason: "Motivo", cancel: "Cancelar", cancelled: "Cancelada.", cancelAsk: "¿Cancelar esta salida?",
    st_pending: "Pendiente", st_approved: "Aprobada", st_rejected: "No aprobada", st_cancelled: "Cancelada",
    moveTo: "Traslado a {church}", step_local: "Iglesia actual", step_zone: "Zona actual", step_zone_new: "Zona nueva", step_national: "Nacional actual",
    step_national_new: "Nacional nueva", step_church_new: "Iglesia nueva", stepWaiting: "Esperando firma", stepAfter: "Después del paso anterior",
    signedBy: "Firmó {name}", literatureNote: "Los pedidos de literatura se hacen con su Secretario local.",
    // file
    myRank: "Mi jerarquía", rankSince: "{rank} desde {d}", rankHistory: "Historial", certificates: "Certificados", noCertificates: "Sin certificados todavía.",
    myDocs: "Mis documentos", noDocs: "No ha subido documentos.", upload: "Subir documento", docType: "Tipo de documento", file: "Archivo",
    doc_id: "Identificación", doc_birth: "Acta de nacimiento", doc_marriage: "Acta de matrimonio", doc_education: "Certificado de estudios",
    doc_baptism: "Certificado de bautismo", doc_other: "Otro",
    rev_pending: "En revisión", rev_approved: "Aprobado", rev_rejected: "No aprobado", uploaded: "Documento subido. Su Secretario local lo revisará.",
    docsNote: "Se guardan en el Google Drive de la iglesia. Solo los ven usted, su Secretario local y la zona.",
    academia: "Cursos de Academia", academiaSoon: "Aquí verá su avance en Academia IDDI cuando esté lista.",
    promotionNow: "Promoción en proceso", tooBig: "El archivo pesa más de 25 MB.", chooseFile: "Elija un archivo.",
    // more
    checkTitle: "¿Puede predicar?", checkHelp: "Busque a un obrero para ver si está activo.", searchPh: "Buscar por nombre o iglesia",
    noMatch: "Nadie coincide.", letters: "Cartas para los obreros", library: "Biblioteca", noLibrary: "Todavía no hay documentos publicados para su zona.",
    cat_all: "Todo", cat_acuerdo: "Acuerdos", cat_doctrinal: "Doctrinales", cat_leccion: "Lecciones", cat_reglamento: "Reglamentos", cat_otro: "Otros",
    open: "Abrir", vigente: "Vigente", derogado: "Derogado", apps: "Otras apps", toSecretaria: "Secretaría IDDI",
    errNotAllowed: "No tiene permiso para esto.", errorGeneric: "Algo salió mal. Intente de nuevo.",
    errDates: "Elija las fechas.", errFuture: "Las fechas deben ser hoy o después.", errVisit: "Elija la iglesia que visitará.", errNewChurch: "Elija la nueva iglesia.",
    errMoveOpen: "Ya tiene un traslado en camino.", errBusy: "Ya tiene una predicación ese día.", errSign: "Hace falta firmar.", errReason: "Escriba el motivo.",
    installApp: "Instalar app", installTitle: "Instalar Obreros IDDI",
    installHelp: "En Android o computadora: menú del navegador ⋮ → «Instalar app». En iPhone: en Safari toque Compartir → «Agregar a inicio».",
  },
  en: {
    appShort: "IDDI Obreros", appName: "Obreros", loading: "Loading…", mainMenu: "Main menu", more: "More",
    toDay: "Switch to day", toNight: "Switch to night", toggleMenu: "Show or hide the menu",
    signInHelp: "For the church's obreros. Sign in with your church email.", googleBtn: "Sign in with Google",
    practiceStart: "Try with sample data", practiceHelp: "Just looking? Try it without signing in: nothing is saved.",
    practiceBar: "Practice mode: sample data, nothing is saved.", practiceAs: "View as", practiceLeave: "Leave practice",
    prObrero: "Obrero (Daniel, Diácono)", prLaico: "New obrero (Luis, Laico)", prSuspended: "Suspended obrero", prNone: "Email without an obrero record",
    errNotRegistered: "That email isn't invited. Sign in with your church email or ask your Local Secretary to check your record.",
    errBlocked: "Your access is on hold. Talk to your church's Encargado.",
    notObreroTitle: "You're not registered as an obrero yet",
    notObreroText: "Your email isn't in the obreros register. If you're an obrero, ask your church's Local Secretary to register you in Secretaría. Always use your church email.",
    suspendedTitle: "Your credential is suspended",
    suspendedText: "While the suspension lasts you can't preach or use the app. When it ends, everything works again. For questions, talk to your zone.",
    signOut: "Sign out", signInError: "Couldn't sign in",
    nHome: "Home", nAgenda: "Agenda", nRequests: "Requests", nFile: "My file", nMore: "More",
    profileMenu: "My account", appearance: "Appearance", themeAuto: "Automatic", themeLight: "Day", themeDark: "Night", language: "Language",
    credential: "Obrero credential", active: "Active", suspended: "Suspended", canPreach: "May preach", since: "since {d}",
    qrLabel: "Credential code", showCode: "Show credential",
    codeTitle: "My credential", codeHelp: "Show it when visiting another church. The Secretary can search your name in “May they preach?” to see you're active.",
    rank_laico: "Laico", rank_ayuda: "Ayuda", rank_diacono: "Diácono", rank_ministro: "Ministro",
    nextPreaching: "Next preaching", noPreaching: "You have no preaching assigned right now.",
    accept: "Accept", decline: "I can't", accepted: "Accepted", pendingAnswer: "Waiting for your answer",
    acceptedNote: "Accepted. The church has been told.", declineTitle: "I can't preach", declineHelp: "Say briefly why. It goes to whoever assigned you.",
    declineNote: "Reason", declined: "Declined. Whoever assigned you was told.",
    qSalida: "Notify a trip", qMove: "Ask to move", qLibrary: "Library", qCheck: "May they preach?",
    notices: "Notices", noNotices: "No notices.", markRead: "Mark as read",
    calNote: "Dates you accept are added to your church Google Calendar, with reminders 1 week and 3 days before.",
    inCalendar: "In your calendar", addCalendar: "Add to my calendar", calAdded: "Added to your Google Calendar.", calFailed: "Accepted, but it couldn't be added to your calendar. Tap “Add to my calendar” later.",
    week: "This week", upcoming: "Coming dates", nothingDay: "Nothing assigned this day.", unavailableDays: "Days you can't preach",
    addUnavailable: "Not available", unavailableHelp: "Mark the days you can't preach (travel, work, health). Secretaries won't be able to assign you then.",
    from: "From", to: "To", note: "Note (optional)", save: "Save", remove: "Remove", noUnavailable: "No days marked.",
    removedOk: "Removed.", savedOk: "Saved.", at: "at {t}", service: "Service",
    myRequests: "My requests", noRequests: "No requests.", newRequest: "New request", whatToDo: "What would you like to do?",
    salidaHelp: "Let your Local Secretary know when you travel, go on vacation or visit another church.",
    moveHelp: "Ask to move to another church, zone or country. Each jerarquía signs in order and you see where it is.",
    kind: "Type", kind_viaje: "Trip", kind_vacaciones: "Vacation", kind_visita: "Visit to another church",
    visiting: "Church you'll visit", destination: "Place (optional)", chooseChurch: "Choose the church", send: "Send",
    salidaSent: "Notice sent to your Local Secretary.", moveSent: "Request sent. Follow it in Requests.",
    newChurch: "New church", reason: "Reason", cancel: "Cancel", cancelled: "Cancelled.", cancelAsk: "Cancel this trip notice?",
    st_pending: "Pending", st_approved: "Approved", st_rejected: "Not approved", st_cancelled: "Cancelled",
    moveTo: "Move to {church}", step_local: "Current church", step_zone: "Current zone", step_zone_new: "New zone", step_national: "Current national",
    step_national_new: "New national", step_church_new: "New church", stepWaiting: "Waiting for signature", stepAfter: "After the previous step",
    signedBy: "Signed by {name}", literatureNote: "Literature orders go through your Local Secretary.",
    myRank: "My jerarquía", rankSince: "{rank} since {d}", rankHistory: "History", certificates: "Certificates", noCertificates: "No certificates yet.",
    myDocs: "My documents", noDocs: "You haven't uploaded documents.", upload: "Upload document", docType: "Document type", file: "File",
    doc_id: "ID", doc_birth: "Birth certificate", doc_marriage: "Marriage certificate", doc_education: "Education certificate",
    doc_baptism: "Baptism certificate", doc_other: "Other",
    rev_pending: "Under review", rev_approved: "Approved", rev_rejected: "Not approved", uploaded: "Document uploaded. Your Local Secretary will review it.",
    docsNote: "Kept in the church's Google Drive. Only you, your Local Secretary and the zone see them.",
    academia: "Academia courses", academiaSoon: "Your progress in Academia IDDI will show here when it's ready.",
    promotionNow: "Promotion in progress", tooBig: "The file is larger than 25 MB.", chooseFile: "Choose a file.",
    checkTitle: "May they preach?", checkHelp: "Look up an obrero to see whether they're active.", searchPh: "Search by name or church",
    noMatch: "No one matches.", letters: "Letters for obreros", library: "Library", noLibrary: "Nothing published for your zone yet.",
    cat_all: "All", cat_acuerdo: "Agreements", cat_doctrinal: "Doctrinal", cat_leccion: "Lessons", cat_reglamento: "Regulations", cat_otro: "Other",
    open: "Open", vigente: "In force", derogado: "Repealed", apps: "Other apps", toSecretaria: "IDDI Secretaría",
    errNotAllowed: "You're not allowed to do this.", errorGeneric: "Something went wrong. Try again.",
    errDates: "Choose the dates.", errFuture: "Dates must be today or later.", errVisit: "Choose the church you'll visit.", errNewChurch: "Choose the new church.",
    errMoveOpen: "You already have a move in progress.", errBusy: "You already preach that day.", errSign: "A signature is needed.", errReason: "Write the reason.",
    installApp: "Install app", installTitle: "Install IDDI Obreros",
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

/** Turns a database or sign-in error into words an obrero can act on. */
export function friendly(err) {
  const m = (err && (err.message || err.error_description || err.msg)) || String(err || "");
  const map = [
    [/Database error saving new user|not been invited|Signups not allowed/i, "errNotRegistered"],
    [/blocked/i, "errBlocked"],
    [/Choose the dates/i, "errDates"], [/today or later/i, "errFuture"], [/church you will visit/i, "errVisit"], [/new church/i, "errNewChurch"],
    [/already a move/i, "errMoveOpen"], [/already has a preaching/i, "errBusy"], [/Sign first/i, "errSign"], [/Enter the reason/i, "errReason"], [/Check the dates/i, "errDates"],
    [/larger than 25 MB/i, "tooBig"],
    [/Not allowed/i, "errNotAllowed"],
  ];
  for (const [re, key] of map) if (re.test(m)) return t(key);
  return m || t("errorGeneric");
}
