// Spanish is the primary language; English is the option.
import { SHARED } from "./i18n-shared.js";

const own = {
  es: {
    errNoRecord: "Su ficha de miembro todavía no está creada.", errTooMany: "Demasiados mensajes seguidos. Intente más tarde.",
    practiceBar: "Modo práctica: datos de ejemplo, nada se guarda.", practiceAs: "Ver como", practiceLeave: "Salir de práctica",
    practiceStart: "Probar con datos de ejemplo", practiceHelp: "¿Solo quiere conocer la app? Pruébela sin iniciar sesión: nada de lo que haga se guarda.",
    prLocal: "Secretario local", prEnc: "Encargado local", prSociety: "Secretaria de sociedad", prZone: "Secretario de zona", prMaster: "Administrador general",
    toggleMenu: "Mostrar u ocultar el menú", toDay: "Cambiar a día", toNight: "Cambiar a noche", usa: "Estados Unidos", more: "Más", gServicesShort: "Cultos",
    // account menu
    profileMenu: "Mi perfil y preferencias", myProfile: "Mi nombre", preferences: "Preferencias", appearance: "Apariencia", screenColor: "Color de la pantalla",
    themeAuto: "Automática", themeLight: "Día", themeDark: "Noche", accent_blue: "Azul", accent_green: "Verde", accent_purple: "Morado",
    treatment: "Trato", hermanoCap: "Hermano", hermanaCap: "Hermana", sFeedback: "Comentarios",
    fbOpen: "Enviar comentario", fbTitle: "Comentarios y problemas", fbIntro: "¿Algo no funciona, tiene una idea o una pregunta? Escríbanos: llega a la administración internacional.",
    fbKind: "Tipo de mensaje", fbIssue: "Problema", fbIdea: "Idea", fbQuestion: "Pregunta", fbOther: "Otro",
    fbSubject: "Asunto", fbSubjectPh: "Por ejemplo: No puedo guardar un miembro", fbMessage: "Cuéntenos", fbMessagePh: "¿Qué hizo, qué esperaba y qué pasó?",
    fbTech: "Incluir la pantalla y el tipo de equipo (ayuda a resolverlo)", fbSend: "Enviar", fbThanks: "¡Gracias! Su mensaje fue enviado.",
    fbNeedSubject: "Escriba un asunto corto.", fbNeedMessage: "Describa en unas palabras qué pasó.",
    fbInboxIntro: "Mensajes enviados desde «Enviar comentario». Los nuevos aparecen primero.", fbInboxEmpty: "No hay comentarios todavía.",
    fb_new: "Nuevo", fb_seen: "Visto", fb_done: "Resuelto", fbMarkSeen: "Marcar visto", fbMarkDone: "Resuelto",
    appName: "Sistema de Gestión Secretarial y Ministerial", appShort: "Secretaría IDDI",
    noAccessTitle: "Sin acceso", noAccessApp: "Su cuenta todavía no tiene un cargo en Secretaría. Pida a su Secretario de Zona que le asigne uno.",
    roleMaster: "Administrador Maestro", mainMenu: "Menú principal", subMenu: "Submenú", chooseChurch: "Elegir iglesia",
    churchOf: "Iglesia de {name}", churchWord: "Iglesia", zoneWord: "Zona", releaseShort: "entrega {n}",
    soonText: "Esta sección llega en la entrega {n}. Ya está en el plan (PRD).",
    gHome: "Inicio", gPeople: "Personas", gObreros: "Obreros", gServices: "Cultos y actividades", gLetters: "Correspondencia", gReports: "Informes y portal",
    sMembers: "Miembros y familias", sSocieties: "Sociedades y departamentos", sBoard: "Directiva local", sDirectory: "Directorio de responsables", sStructure: "Iglesias y estructura",
    sEncargados: "Encargados y suplentes", sObreroDir: "Directorio de obreros", sPromotions: "Promociones", sSuspensions: "Suspensiones", sDocuments: "Documentos por aprobar", sSalidas: "Salidas y traslados",
    sServices: "Cultos y predicaciones", sCalendar: "Calendario de predicadores", sAskObrero: "Pedir a Obrero", sMeetings: "Reuniones", sCeremonies: "Bautismos y presentaciones",
    sLetters: "Cartas y anuncios", sCirculars: "Circulares", sLibrary: "Biblioteca", sLiterature: "Pedido de Literatura",
    sTrends: "Tendencias", sStats: "Estadísticas", sPortal: "Portal público",
    pos_encargado: "Encargado", pos_suplente: "Segundo a cargo / Suplente", pos_secretario: "Secretario", pos_tesorero: "Tesorero", pos_lider: "Líder", pos_otro: "Otro cargo",
    st_active: "Activo", st_inactive: "Inactivo", st_moved: "Trasladado", st_deceased: "Fallecido",
    fr_cabeza: "Cabeza de familia", fr_conyuge: "Cónyuge", fr_hijo: "Hijo", fr_hija: "Hija", fr_padre: "Padre", fr_madre: "Madre", fr_otro: "Otro",
    // members
    newMember: "Nuevo miembro", membersCount: "{n} personas en {church}", societyOnlyNote: "Miembros de {name}", search: "Buscar", searchPh: "Nombre o apellido",
    society: "Sociedad", age: "Edad", phone: "Teléfono", name: "Nombre", noMatches: "No hay resultados con estos filtros.", noMembers: "Todavía no hay miembros.",
    mayMove: "Puede pasar de sociedad", suggestionNote: "{n} joven(es) cumplen 30 años o más: pueden pasar a Varonil o Femenil (sugerencia, no obligatorio).",
    requiredNote: "Los campos con * son obligatorios.", fsPerson: "Datos personales", fsFamily: "Familia", fsSocieties: "Sociedades y departamentos", fsChurch: "Vida en la iglesia", fsOther: "Contacto de emergencia y servicio", fsPhoto: "Foto (solo la ven los administradores)",
    sex: "Sexo", male: "Masculino", female: "Femenino", choose: "Elegir…", birthDate: "Fecha de nacimiento", birthHint: "Sirve para sugerir el paso a otra sociedad.",
    emailHint: "Con su correo de la iglesia podrá entrar cuando tenga un cargo.", address: "Dirección",
    family: "Familia", newFamily: "+ Nueva familia", newFamilyName: "Nombre de la nueva familia", newFamilyPh: "Familia Pérez", noFamily: "Sin familia", familyRole: "Lugar en la familia",
    baptismDate: "Fecha de bautismo", baptismPlace: "Lugar de bautismo", presentationDate: "Fecha de presentación (niños)", joinedDate: "Fecha de llegada", cameFrom: "Iglesia de donde vino",
    emergencyName: "Contacto de emergencia", emergencyPhone: "Teléfono de emergencia", abilities: "Dones o servicio", abilitiesPh: "Música, enseñanza…",
    adminNotes: "Notas privadas", adminNotesHint: "Solo las ven los administradores.", currentPhoto: "Foto actual", photo: "Foto", photoHint: "JPG, PNG o WebP, hasta 5 MB. Para personas con cargo.",
    photoConsent: "La persona dio su permiso para guardar esta foto.", errConsent: "Marque que la persona dio su permiso para la foto.", errPhotoSize: "La foto pesa más de 5 MB.", errFamilyName: "Escriba el nombre de la nueva familia.",
    // societies
    societiesHelp: "Toque una sociedad o departamento para ver o cambiar quién pertenece.", newDepartment: "Nuevo departamento", departmentPh: "Departamento de Música",
    societyWord: "Sociedad", edit: "Editar", departmentWord: "Departamento", membersN: "{n} miembros", addPerson: "Agregar persona", choosePerson: "Elegir persona…", add: "Agregar", remove: "Quitar",
    chooseChurchFirst: "Elija una iglesia arriba.",
    // board
    vacant: "Vacante", filled: "Asignado", change: "Cambiar", assign: "Asignar", endPosition: "Terminar cargo", otherPosition: "Otro cargo",
    namedByZone: "lo nombra la zona", financeLater: "el acceso a Finanzas llega en la entrega 6",
    boardReadOnly: "Solo el Encargado local (o la zona) nombra la directiva. Usted puede verla.",
    assignTitle: "{pos} · {org}", person: "Persona", personHint: "Agregue primero a la persona en Miembros si no aparece.",
    positionName: "Nombre del cargo", positionNamePh: "Vocal", positionEmail: "Correo del cargo (opcional)", positionEmailHint: "El correo de la iglesia para este cargo; aparece en el directorio.",
    showOnPortal: "Mostrar en el portal público", nationalNotified: "La administración nacional recibirá un aviso.", reason: "Motivo",
    // directory
    directoryHelp: "Encuentre a quien tiene el mismo cargo en otras iglesias, zonas o países.", department: "Departamento", allPositions: "Todos los cargos", where: "Dónde",
    myZone: "Mi zona", myCountry: "Mi país", allCountries: "Todos los países", position: "Cargo",
    // encargados
    encargadosHelpZone: "Nombre al Encargado y al Suplente de cada iglesia; la administración nacional recibe un aviso.",
    encargadosHelp: "Encargados y suplentes de las iglesias que usted ve.", manage: "Administrar", noChurches: "No hay iglesias para mostrar.",
    // structure
    noZones: "No administra ninguna zona.", newChurch: "Nueva iglesia", noAddress: "Sin dirección", onPortal: "en el portal", locality: "Localidad",
    city: "Ciudad", state: "Estado / departamento", churchEmail: "Correo de la iglesia", serviceTimes: "Horarios de culto", serviceTimesPh: "Sábado 10:00 a. m. y 5:00 p. m.",
    showChurchOnPortal: "Mostrar esta iglesia en el portal público", newChurchNote: "Se crean sus cuatro sociedades: Femenil, Varonil, Juvenil e Infantil.",
    // home
    membersWord: "Miembros", activeWord: "activos", youthWord: "Jóvenes", positionsFilled: "Cargos asignados", vacantN: "{n} vacantes", allFilled: "todos asignados",
    noticesWord: "Avisos", recent: "recientes", needsAttention: "Pendientes", vacantPos: "Falta {pos}", review: "Revisar", allGood: "Todo al día.", noNotices: "Sin avisos.",
    societyHomeNote: "Usted ve a los miembros de su sociedad o departamento y el directorio de responsables.",
    // errors
    errDomain: "Ese dominio de correo no está aprobado.", signInNotApproved: "Esta cuenta no ha sido invitada a Secretaría. Pida a su Secretario de Zona que le asigne un cargo.",
    errNotAllowed: "No tiene permiso para esto.", errEmailTaken: "Ese correo ya pertenece a otra persona.", errFamilyOther: "Esa familia es de otra iglesia.",
    errAlreadyHolds: "Esa persona ya tiene este cargo.", errReason: "Escriba el motivo.", errNames: "Escriba nombre y apellido.", errValidEmail: "Escriba un correo válido.",
  },
  en: {
    errNoRecord: "Your member record is not set up yet.", errTooMany: "Too many messages in a row. Try again later.",
    practiceBar: "Practice mode: sample data, nothing is saved.", practiceAs: "View as", practiceLeave: "Leave practice",
    practiceStart: "Try it with sample data", practiceHelp: "Just want to see the app? Try it without signing in: nothing you do is saved.",
    prLocal: "Local secretary", prEnc: "Local Encargado", prSociety: "Society secretary", prZone: "Zone secretary", prMaster: "General administrator",
    toggleMenu: "Show or hide the menu", toDay: "Switch to day", toNight: "Switch to night", usa: "United States", more: "More", gServicesShort: "Services",
    // account menu
    profileMenu: "My profile and preferences", myProfile: "My name", preferences: "Preferences", appearance: "Appearance", screenColor: "Screen colour",
    themeAuto: "Automatic", themeLight: "Day", themeDark: "Night", accent_blue: "Blue", accent_green: "Green", accent_purple: "Purple",
    treatment: "Form of address", hermanoCap: "Brother", hermanaCap: "Sister", sFeedback: "Feedback",
    fbOpen: "Send feedback", fbTitle: "Feedback and problems", fbIntro: "Something not working, an idea or a question? Write to us: it goes to the international administration.",
    fbKind: "Kind of message", fbIssue: "Problem", fbIdea: "Idea", fbQuestion: "Question", fbOther: "Other",
    fbSubject: "Subject", fbSubjectPh: "For example: I can't save a member", fbMessage: "Tell us", fbMessagePh: "What did you do, what did you expect and what happened?",
    fbTech: "Include the screen and device type (helps solve it)", fbSend: "Send", fbThanks: "Thank you! Your message was sent.",
    fbNeedSubject: "Write a short subject.", fbNeedMessage: "Describe in a few words what happened.",
    fbInboxIntro: "Messages sent from \"Send feedback\". New ones come first.", fbInboxEmpty: "No feedback yet.",
    fb_new: "New", fb_seen: "Seen", fb_done: "Solved", fbMarkSeen: "Mark seen", fbMarkDone: "Solved",
    appName: "Secretarial and Ministerial Management System", appShort: "Secretaría IDDI",
    noAccessTitle: "No access", noAccessApp: "Your account has no position in Secretaría yet. Ask your Zone Secretary to assign you one.",
    roleMaster: "Master Administrator", mainMenu: "Main menu", subMenu: "Sub-menu", chooseChurch: "Choose church",
    churchOf: "{name} church", churchWord: "Church", zoneWord: "Zone", releaseShort: "release {n}",
    soonText: "This section arrives in release {n}. It's already in the plan (PRD).",
    gHome: "Home", gPeople: "People", gObreros: "Obreros", gServices: "Services and activities", gLetters: "Correspondence", gReports: "Reports and portal",
    sMembers: "Members and families", sSocieties: "Societies and departments", sBoard: "Local board", sDirectory: "Directory of leaders", sStructure: "Churches and structure",
    sEncargados: "Leaders and deputies", sObreroDir: "Obrero directory", sPromotions: "Promotions", sSuspensions: "Suspensions", sDocuments: "Documents to approve", sSalidas: "Departures and moves",
    sServices: "Services and sermons", sCalendar: "Preaching calendar", sAskObrero: "Request a preacher", sMeetings: "Meetings", sCeremonies: "Baptisms and presentations",
    sLetters: "Letters and announcements", sCirculars: "Circulars", sLibrary: "Library", sLiterature: "Literature order",
    sTrends: "Trends", sStats: "Statistics", sPortal: "Public portal",
    pos_encargado: "Encargado (leader)", pos_suplente: "Deputy (Suplente)", pos_secretario: "Secretary", pos_tesorero: "Treasurer", pos_lider: "Leader", pos_otro: "Other position",
    st_active: "Active", st_inactive: "Inactive", st_moved: "Moved", st_deceased: "Deceased",
    fr_cabeza: "Head of family", fr_conyuge: "Spouse", fr_hijo: "Son", fr_hija: "Daughter", fr_padre: "Father", fr_madre: "Mother", fr_otro: "Other",
    newMember: "New member", membersCount: "{n} people in {church}", societyOnlyNote: "Members of {name}", search: "Search", searchPh: "First or last name",
    society: "Society", age: "Age", phone: "Phone", name: "Name", noMatches: "No results with these filters.", noMembers: "No members yet.",
    mayMove: "May move society", suggestionNote: "{n} young people are 30 or older: they may move to Varonil or Femenil (a suggestion, not a rule).",
    requiredNote: "Fields marked * are required.", fsPerson: "Personal details", fsFamily: "Family", fsSocieties: "Societies and departments", fsChurch: "Church life", fsOther: "Emergency contact and service", fsPhoto: "Photo (administrators only)",
    sex: "Sex", male: "Male", female: "Female", choose: "Choose…", birthDate: "Date of birth", birthHint: "Used to suggest a move to another society.",
    emailHint: "With a church email they can sign in once they hold a position.", address: "Address",
    family: "Family", newFamily: "+ New family", newFamilyName: "New family name", newFamilyPh: "Pérez family", noFamily: "No family", familyRole: "Place in the family",
    baptismDate: "Baptism date", baptismPlace: "Baptism place", presentationDate: "Presentation date (children)", joinedDate: "Date joined", cameFrom: "Church they came from",
    emergencyName: "Emergency contact", emergencyPhone: "Emergency phone", abilities: "Gifts or service", abilitiesPh: "Music, teaching…",
    adminNotes: "Private notes", adminNotesHint: "Only administrators see these.", currentPhoto: "Current photo", photo: "Photo", photoHint: "JPG, PNG or WebP, up to 5 MB. For people with a position.",
    photoConsent: "The person gave permission to keep this photo.", errConsent: "Check that the person gave permission for the photo.", errPhotoSize: "The photo is larger than 5 MB.", errFamilyName: "Enter the new family's name.",
    societiesHelp: "Tap a society or department to see or change who belongs.", newDepartment: "New department", departmentPh: "Music Department",
    societyWord: "Society", edit: "Edit", departmentWord: "Department", membersN: "{n} members", addPerson: "Add person", choosePerson: "Choose person…", add: "Add", remove: "Remove",
    chooseChurchFirst: "Choose a church at the top.",
    vacant: "Vacant", filled: "Assigned", change: "Change", assign: "Assign", endPosition: "End position", otherPosition: "Other position",
    namedByZone: "named by the zone", financeLater: "Finance access arrives in release 6",
    boardReadOnly: "Only the local Encargado (or the zone) names the board. You can view it.",
    assignTitle: "{pos} · {org}", person: "Person", personHint: "Add the person in Members first if they don't appear.",
    positionName: "Position name", positionNamePh: "Board member", positionEmail: "Position email (optional)", positionEmailHint: "The church email for this position; shown in the directory.",
    showOnPortal: "Show on the public portal", nationalNotified: "The national administration will be notified.", reason: "Reason",
    directoryHelp: "Find whoever holds the same position in other churches, zones or countries.", department: "Department", allPositions: "All positions", where: "Where",
    myZone: "My zone", myCountry: "My country", allCountries: "All countries", position: "Position",
    encargadosHelpZone: "Name each church's Encargado and Deputy; the national administration is notified.",
    encargadosHelp: "Leaders and deputies of the churches you can see.", manage: "Manage", noChurches: "No churches to show.",
    noZones: "You don't administer any zone.", newChurch: "New church", noAddress: "No address", onPortal: "on the portal", locality: "Locality",
    city: "City", state: "State", churchEmail: "Church email", serviceTimes: "Service times", serviceTimesPh: "Saturday 10:00 a.m. and 5:00 p.m.",
    showChurchOnPortal: "Show this church on the public portal", newChurchNote: "Its four societies are created: Femenil, Varonil, Juvenil and Infantil.",
    membersWord: "Members", activeWord: "active", youthWord: "Youth", positionsFilled: "Positions filled", vacantN: "{n} vacant", allFilled: "all filled",
    noticesWord: "Notices", recent: "recent", needsAttention: "To do", vacantPos: "{pos} missing", review: "Review", allGood: "All up to date.", noNotices: "No notices.",
    societyHomeNote: "You see your society's or department's members and the directory of leaders.",
    errDomain: "That email domain isn't approved.", signInNotApproved: "This account hasn't been invited to Secretaría. Ask your Zone Secretary to assign you a position.",
    errNotAllowed: "You're not allowed to do this.", errEmailTaken: "That email already belongs to another person.", errFamilyOther: "That family belongs to another church.",
    errAlreadyHolds: "That person already holds this position.", errReason: "Enter the reason.", errNames: "Enter first and last name.", errValidEmail: "Enter a valid email.",
  },
};

const dict = { es: { ...SHARED.es, ...own.es }, en: { ...SHARED.en, ...own.en } };

let current = "es";
try {
  const saved = localStorage.getItem("iddi.lang");
  if (saved === "es" || saved === "en") current = saved;
} catch (e) { /* storage may be unavailable */ }

export const getLang = () => current;
export function setLang(l) {
  if (!dict[l]) return;
  current = l;
  try { localStorage.setItem("iddi.lang", l); } catch (e) { /* ignore */ }
  document.documentElement.lang = l;
}
export const languages = Object.keys(dict);
export const hasKey = (key) => key in dict.es;

export function t(key, vars) {
  let s = (dict[current] && dict[current][key]) ?? dict.es[key] ?? key;
  if (vars) for (const k of Object.keys(vars)) s = s.replaceAll("{" + k + "}", vars[k]);
  return s;
}
