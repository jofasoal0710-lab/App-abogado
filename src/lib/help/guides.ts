/**
 * Guía de uso de la aplicación: una sola fuente para el botón «?» de cada pantalla, los recorridos guiados
 * y el centro de ayuda (/ayuda). Contenido puro (sin base de datos), en el mismo tono que la app.
 *
 * Los recorridos señalan elementos reales de la pantalla con `data-tour="…"` (o un selector CSS). Si un
 * elemento no está (por permisos o por el tamaño de pantalla), ese paso se salta solo.
 */
import type { Permission } from "../permissions";

export type HowTo = { title: string; steps: string[] };
export type Faq = { q: string; a: string };
export type TourStep = { target: string | null; title: string; text: string };
export type Tour = { key: string; title: string; path: string; steps: TourStep[] };

export type Guide = {
  key: string;
  title: string;
  /** Grupo en el centro de ayuda. */
  group: "Primeros pasos" | "Trabajo diario" | "Escritos y documentos" | "Consulta" | "Notaría" | "Facturación" | "Administración";
  /** Pantallas a las que corresponde (ruta sin parámetros de búsqueda). */
  match: RegExp;
  /** Dónde está en la app (para el centro de ayuda). */
  href?: string;
  permission?: Permission;
  summary: string;
  howTo: HowTo[];
  tips?: string[];
  faq?: Faq[];
  tour?: string;
  /** Palabras con las que se busca esta guía. */
  keywords?: string;
};

/* ======================================================================================
 * Recorridos guiados
 * ==================================================================================== */

export const TOURS: Tour[] = [
  {
    key: "bienvenida",
    title: "Bienvenida: un paseo por la aplicación",
    path: "/",
    steps: [
      { target: null, title: "Te damos la bienvenida", text: "Este recorrido dura un minuto y te enseña dónde está cada cosa. Puedes salir cuando quieras con «Saltar» o la tecla Esc, y repetirlo desde el centro de ayuda." },
      { target: "[data-tour=saludo]", title: "Tu día de un vistazo", text: "Arriba ves cuántas cosas tienes hoy y si hay plazos vencidos sin completar. Los botones te llevan a tus tareas, a crear un plazo o a abrir un expediente nuevo." },
      { target: "[data-tour=widgets]", title: "Tu panel, a tu manera", text: "Debajo están los widgets: cifras, próximos plazos, tareas, calendario, horas… Cada persona ve los suyos." },
      { target: "[data-tour=personalizar]", title: "Personalizar el panel", text: "Con «Personalizar panel» puedes añadir, quitar, mover (arrastrando) y cambiar el tamaño de cada widget. Se guarda solo para ti." },
      { target: "[data-tour=menu]", title: "El menú", text: "Todo está agrupado: Trabajo diario (expedientes, clientes, «Agenda y plazos» y «Mi día», que junta hoy, semana, pendientes, tareas y horas, con «Recientes» debajo para volver a los últimos cinco expedientes), Escritos y documentos, Consulta (leyes, conocimiento, calculadoras) y, según tus permisos, Notaría, Facturación y Administración. Los grupos se pliegan con un clic." },
      { target: "[data-tour=buscar]", title: "Buscar cualquier cosa", text: "Pulsa aquí o Ctrl+K (⌘K en Mac) para buscar expedientes, clientes, documentos o ir a cualquier pantalla escribiendo su nombre." },
      { target: "[data-tour=ayuda]", title: "Ayuda en cada pantalla", text: "El botón «?» que verás junto al título de cada pantalla explica para qué sirve, cómo se hace cada cosa y trucos útiles. Algunas pantallas tienen además su propio recorrido." },
      { target: "[data-tour=asistente]", title: "El asistente", text: "Pregúntale por tus expedientes, plazos o cobros, dudas jurídicas o cálculos. También puede hacer cosas por ti, siempre con confirmación: «crea una tarea para mañana: revisar contrato», «registra 2 horas en el EXP-2026-0001…»." },
      { target: "[data-tour=cuenta]", title: "Tu cuenta", text: "Aquí está tu nombre: en «Mi cuenta» cambias la contraseña, activas la verificación en dos pasos, eliges el aspecto (claro u oscuro, colores) y conectas tu calendario. El botón de la luna cambia rápido entre modo claro y oscuro." },
      { target: null, title: "¡Listo!", text: "Un buen primer paso: abre «Expedientes» y crea tu primer expediente (te pedirá elegir o crear el cliente). Si te pierdes, busca el «?» o entra en Ayuda, en el menú." },
    ],
  },
  {
    key: "expedientes",
    title: "Expedientes: la lista",
    path: "/expedientes",
    steps: [
      { target: "[data-tour=titulo]", title: "Todos tus expedientes", text: "Aquí están los expedientes que puedes ver. Los restringidos y confidenciales solo aparecen a quien tiene acceso." },
      { target: "[data-tour=acciones]", title: "Abrir un expediente nuevo", text: "Con «Nuevo expediente» eliges el cliente, la materia, el responsable y cómo se cobra (por horas o por proceso). El número (EXP-AAAA-NNNN) se pone solo." },
      { target: "main form", title: "Filtrar", text: "Busca por número, título o cliente y filtra por estado, materia o responsable." },
      { target: "main table, main ul", title: "La lista", text: "Cada expediente muestra su etapa, quién lo lleva y su próximo plazo. Con «Tarjetas» arriba cambias a una vista más visual. Pulsa en uno para abrir su ficha: ahí están sus notas, escritos, documentos, plazos, horas, cobros y facturas." },
    ],
  },
  {
    key: "expediente",
    title: "Dentro de un expediente",
    path: "/expedientes",
    steps: [
      { target: "[data-tour=titulo]", title: "La ficha del expediente", text: "Arriba tienes el número, el título, el cliente y el estado. Desde aquí lo editas o cambias su estado." },
      { target: "[data-tour=pestanas]", title: "Las pestañas", text: "Resumen, Notas, Escritos, Documentos y Agenda son el trabajo del día a día; Horas, Cobro y Facturas, la parte económica. En «Más» están Normativa (leyes citadas), Registros (consultas registrales) y Acceso (quién lo ve). En el móvil es un desplegable." },
      { target: "[data-tour=pestanas]", title: "Escritos y documentos", text: "En «Escritos» generas escritos con los datos ya rellenos, o analizas una demanda recibida con «Contestar una demanda». En «Documentos» subes archivos o generas uno desde una plantilla Word." },
      { target: "[data-tour=pestanas]", title: "Cobro", text: "En «Cobro» ves lo pactado, las etapas, los gastos y la provisión de fondos del cliente (depósitos, gastos pagados con ella y devoluciones)." },
    ],
  },
  {
    key: "tareas",
    title: "Tareas del equipo",
    path: "/tareas",
    steps: [
      { target: "[data-tour=titulo]", title: "Tus tareas", text: "Un tablero con tres columnas: Pendiente, En curso y Hecha. El número del menú «Tareas» es cuántas tienes abiertas (en rojo si alguna está vencida)." },
      { target: "[data-tour=acciones]", title: "Crear una tarea", text: "Con «+ Nueva tarea» la creas en segundos: título, fecha límite, prioridad, expediente (opcional) y a quién se asigna. Si es otra persona, le llega un aviso por correo." },
      { target: "main form", title: "Ver las de otros", text: "Filtra por persona, expediente o prioridad: así ves la carga de trabajo del equipo." },
      { target: null, title: "Mover tareas", text: "Arrastra una tarjeta a otra columna (o usa sus flechas) para cambiar su estado. También puedes decirle al asistente: «marca como hecha la tarea revisar contrato»." },
    ],
  },
  {
    key: "agenda",
    title: "Control de plazos",
    path: "/agenda",
    steps: [
      { target: "[data-tour=titulo]", title: "Plazos, audiencias y reuniones", text: "Todo lo que tiene fecha: plazos procesales, audiencias, reuniones y tareas, con un semáforo según los días hábiles que quedan (se descuentan fines de semana y feriados de Costa Rica)." },
      { target: "[data-tour=acciones]", title: "Añadir un plazo", text: "Con «Nuevo evento» eliges el tipo (plazo, audiencia, reunión), la fecha y hora, el expediente y quién lo atiende. Las audiencias pueden llevar el enlace de la sala virtual." },
      { target: "main table, main ul", title: "Completar con un clic", text: "Marca un plazo como completado desde la lista. Los vencidos sin completar aparecen destacados y también en el panel." },
      { target: null, title: "Avisos por correo y tu calendario", text: "Si el despacho configuró el correo, llegan avisos antes del vencimiento. Y en «Mi cuenta» puedes conectar tus plazos con Google Calendar, Outlook o el iPhone." },
    ],
  },
  {
    key: "horas",
    title: "Horas y cronómetro",
    path: "/horas",
    steps: [
      { target: "[data-tour=titulo]", title: "Registro de horas", text: "Aquí anotas el tiempo trabajado en cada expediente. Las horas facturables se pasan luego a una factura." },
      { target: "main form", title: "Anotar horas a mano", text: "Elige el expediente, la fecha, la duración (por ejemplo 1:30, 90m o 1,5) y qué hiciste. La tarifa se toma sola del expediente o de tu tarifa por hora." },
      { target: null, title: "O con el cronómetro", text: "Desde la ficha de un expediente pulsa «Iniciar cronómetro»: verás una barra arriba con el tiempo corriendo. Al detenerlo, las horas se registran solas (redondeadas según la configuración)." },
    ],
  },
  {
    key: "facturas",
    title: "Facturación",
    path: "/facturas",
    steps: [
      { target: "[data-tour=titulo]", title: "Facturas y cobros", text: "Todas las facturas: borradores, emitidas, pagadas, vencidas y rectificativas, con lo pendiente de cobro." },
      { target: "[data-tour=acciones]", title: "Crear una factura", text: "Con «Nueva factura» eliges cliente y expediente; puedes traer las horas facturables pendientes, los gastos y las etapas del cobro por proceso." },
      { target: "main form", title: "Filtrar", text: "Por estado, cliente o fechas. Desde aquí también se exporta el libro de facturas (CSV) y se configura la factura electrónica de Hacienda." },
      { target: null, title: "Flujo de una factura", text: "Borrador (se puede cambiar) → Emitir (recibe número y ya no se modifica) → Registrar cobro (total o parcial) → Pagada. Si hay un error, se corrige con una factura rectificativa, nunca borrando." },
    ],
  },
  {
    key: "notaria",
    title: "Gestor notarial",
    path: "/notaria",
    steps: [
      { target: "[data-tour=titulo]", title: "Tu protocolo", text: "Cada notario ve solo su protocolo: escrituras numeradas, con su tomo y folio, otorgadas o que no pasaron." },
      { target: "[data-tour=acciones]", title: "Nueva escritura", text: "Con «Redactar con formulario» eliges un modelo notarial (poder, compraventa…) y el texto se redacta solo; con «Registrar escritura» la anotas directamente con su número. Ambos botones aparecen cuando tienes el perfil de notario." },
      { target: null, title: "Índice, testimonios y perfil", text: "En «Índice» preparas el índice quincenal para presentarlo en INDEX; en «Testimonios», los que expides; y en «Perfil», tus datos de notario, tomo y folio actuales." },
    ],
  },
  {
    key: "formularios",
    title: "Formularios y escritos",
    path: "/formularios",
    steps: [
      { target: "[data-tour=titulo]", title: "El catálogo", text: "Escritos de abogado (demandas, contestaciones, recursos, pensiones, amparos…) y escrituras notariales, con modelos pensados para Costa Rica." },
      { target: "main a[href^='/formularios/']", title: "Elegir un formulario", text: "Ábrelo, elige el expediente y los datos del cliente y del expediente se rellenan solos. Completas lo demás y ves el documento al momento." },
      { target: null, title: "Después", text: "El escrito queda guardado en el expediente (pestaña «Escritos»): puedes corregirlo, revisar la ortografía, imprimirlo o descargarlo en Word. Si el despacho tiene sus propios modelos en Word, están en «Plantillas Word»." },
    ],
  },
];

export function getTour(key: string): Tour | null {
  return TOURS.find((t) => t.key === key) ?? null;
}

/* ======================================================================================
 * Guías por pantalla
 * ==================================================================================== */

export const GUIDES: Guide[] = [
  {
    key: "panel",
    title: "Panel de inicio",
    group: "Primeros pasos",
    match: /^\/$/,
    href: "/",
    summary: "Tu resumen del día: lo que tienes hoy, plazos vencidos y los widgets que elijas (cifras, próximos plazos, tareas, calendario, horas, cobros…).",
    tour: "bienvenida",
    howTo: [
      { title: "Personalizar el panel", steps: ["Pulsa «Personalizar panel».", "Arrastra los widgets para cambiar el orden (o usa las flechas ↑ ↓).", "Cambia el tamaño: pequeño (un tercio), mediano (dos tercios) o ancho.", "Quita los que no uses con ✕ y añade otros en «Añadir widgets», abajo.", "Pulsa «Listo». Si quieres volver al diseño original, usa «Restaurar el panel original»."] },
      { title: "Saber qué atender primero", steps: ["El bloque «Para atender hoy» junta lo que no puede esperar: plazos y tareas vencidos, facturas vencidas y solicitudes sin responder.", "Cada aviso lleva directo a la pantalla donde se resuelve.", "Si no hay nada urgente, lo dice en una línea verde."] },
      { title: "Ver lo de esta semana", steps: ["Mira el widget «Mis próximos 14 días» o pulsa «Mis tareas» arriba.", "El aviso en amarillo de plazos vencidos te lleva directamente a ellos."] },
      { title: "Completar o posponer sin abrir nada", steps: ["Marca la casilla ✓ de un plazo o tarea para darlo por hecho.", "Si es de un expediente, la app pregunta «¿Cuánto tiempo te llevó?»: elige 15 min, 30 min, 1 h, 2 h u otra duración, o «No registrar».", "En tareas y reuniones, «Mañana» las pasa al día siguiente. Los plazos y las audiencias no se posponen."] },
      { title: "Crear algo desde cualquier pantalla", steps: ["Pulsa «+ Nuevo» (bajo el buscador; en el teléfono, el «+» de arriba).", "Dentro de un expediente, lo que crees queda ligado a él: notificación, plazo, tarea, nota u horas."] },
    ],
    tips: ["Cada persona tiene su propio panel: lo que personalices no cambia el de los demás.", "Los widgets de facturación solo los ve quien tiene permiso para ver facturas."],
    keywords: "inicio resumen widgets personalizar tablero",
  },
  {
    key: "expedientes",
    title: "Expedientes",
    group: "Trabajo diario",
    match: /^\/expedientes(\/nuevo)?$/,
    href: "/expedientes",
    summary: "La lista de asuntos del despacho que puedes ver, con su número, cliente, materia, estado y responsable.",
    tour: "expedientes",
    howTo: [
      { title: "Etiquetar un expediente", steps: ["Debajo del título pulsa «+ Etiqueta», escribe una (por ejemplo «urgente» o «prueba pendiente») y pulsa Enter; con la ✕ la quitas.", "En la lista de expedientes, filtra por etiqueta con el selector «Todas las etiquetas».", "Un administrador puede cambiarles el nombre o el color en «Equipo» → «Etiquetas»."] },
      { title: "Ponerle un presupuesto de honorarios", steps: ["En la pestaña «Cobro», escribe el presupuesto y pulsa «Guardar presupuesto».", "La barra compara el presupuesto con el valor de las horas facturables registradas.", "Al llegar al 80 % y al pasarte, el expediente aparece en «Pendientes»."] },
      { title: "Abrir un expediente nuevo", steps: ["Pulsa «Nuevo expediente».", "Elige el cliente (si no existe, créalo antes en «Mis clientes»).", "Escribe el título del asunto y elige la materia y el responsable.", "Indica cómo se cobra: por horas (con tarifa propia o la del abogado) o por proceso (monto total; el tarifario sugiere un precio).", "Si es delicado, elige la visibilidad: restringido o confidencial.", "Guarda: el número EXP-AAAA-NNNN se asigna solo y te propone generar el primer escrito."] },
      { title: "Aplicar una plantilla de proceso", steps: ["Dentro del expediente, usa «Aplicar plantilla de proceso».", "Elige el tipo de proceso: se crean de golpe sus tareas y plazos habituales, con fechas calculadas en días hábiles."] },
      { title: "Encontrar un expediente", steps: ["Escribe parte del número, título o cliente en el buscador y pulsa «Filtrar».", "O pulsa Ctrl+K desde cualquier pantalla y escribe."] },
      { title: "Ver la historia del caso", steps: ["Abre la pestaña «Línea de tiempo».", "Verás en orden de fecha las notas, notificaciones, plazos, escritos, documentos, horas y cobros.", "Usa los filtros de arriba para ver solo un tipo."] },
      { title: "Enviar un resumen de la semana al cliente", steps: ["Abre «Mensaje al cliente» y pulsa «Resumen de la semana».", "Trae lo que pasó en los últimos 7 días (audiencias, reuniones y notificaciones del juzgado) y lo que viene en los próximos 14. No incluye notas internas ni plazos del despacho.", "Revísalo, ajústalo y cópialo, o ábrelo en WhatsApp o el correo. La app no lo envía."] },
      { title: "Pedir documentos al cliente", steps: ["En la pestaña «Documentos», abre «Pedir documentos al cliente».", "Marca los de la lista sugerida para la materia o escribe otros, y pulsa «Crear pedido».", "Copia el mensaje y envíaselo; el cliente sube cada archivo desde su portal.", "Verás «X de Y recibidos» y los archivos aparecen en el expediente. El expediente debe estar compartido en el portal."] },
      { title: "Facturar las horas pendientes", steps: ["En la pestaña «Horas», si hay horas facturables sin facturar, pulsa «Facturar lo pendiente».", "Se abre el borrador de la factura con esas horas; revísalo antes de emitir."] },
    ],
    faq: [
      { q: "Abro un expediente de otra persona y dice «Solo lectura»", a: "Cada expediente lo lleva una persona. Los demás pueden verlo, pero no modificarlo ni descargar nada. Pulsa «Pedir acceso para editar»: a quien lo lleva le llega un aviso y decide por cuánto tiempo (24 horas, 7 días o hasta que lo retire). La administración entra con acceso completo, y queda registrado." },
      { q: "¿Qué diferencia hay entre abierto, restringido y confidencial?", a: "Abierto: lo ve todo el equipo. Restringido: solo el responsable, los miembros añadidos y quien tenga el permiso «ver restringidos». Confidencial: solo el responsable y los miembros, ni siquiera el administrador." },
      { q: "No encuentro un expediente que sé que existe", a: "Puede ser restringido o confidencial y no tener acceso. Pide al responsable que te añada como miembro en la pestaña «Acceso»." },
    ],
    keywords: "etiqueta etiquetar presupuesto honorarios tarifa caso asunto expediente nuevo crear abrir numero filtro buscar visibilidad confidencial restringido",
  },
  {
    key: "expediente",
    title: "Ficha del expediente",
    group: "Trabajo diario",
    match: /^\/expedientes\/\d+(\/editar|\/plantilla|\/notificacion|\/mensaje)?$/,
    summary: "Todo lo de un asunto en un solo sitio, organizado en pestañas: notas, escritos, documentos, agenda, leyes citadas, horas, cobro, facturas y acceso.",
    tour: "expediente",
    howTo: [
      { title: "Ver el estado de un vistazo", steps: ["Bajo el título, la franja muestra en qué etapa va el caso (seis pasos), lo próximo que vence o se celebra con su cuenta regresiva, y quién lo lleva.", "Para cambiar la etapa, usa el tablero por etapa.", "«Calcular», «Mensaje al cliente», «Firmas» y «Mensajes del portal» están en el menú «⋯», junto a «Editar»."] },
      { title: "Pedir una calificación al cerrar", steps: ["En un expediente cerrado o archivado aparece «Opinión». Pulsa «Pedir opinión» y copia el mensaje listo (o envíalo por WhatsApp): trae un enlace de un solo uso que vale 30 días.", "Quien lo recibe elige de 1 a 5 estrellas y puede dejar un comentario, sin ver nada del expediente. Ves la respuesta en la misma tarjeta, y el promedio del despacho en Equipo → Informe de uso."] },
      { title: "Añadir una nota", steps: ["Abre la pestaña «Notas».", "Escribe la nota y guarda. Queda con tu nombre y la fecha.", "O díselo al asistente: «añade una nota al EXP-2026-0001: llamó el cliente»."] },
      { title: "Generar un escrito con los datos ya puestos", steps: ["Pestaña «Escritos» → «Generar escrito».", "Elige el formulario: el cliente, el juzgado y el número de expediente se rellenan solos.", "Completa el resto y guarda. Puedes descargarlo en Word o PDF."] },
      { title: "Contestar una demanda recibida", steps: ["Sube la demanda en «Documentos» (PDF o Word).", "En «Escritos», pulsa «Contestar una demanda» y elige el documento.", "La app separa hechos, pretensiones y prueba, calcula el plazo y te avisa de lo que hay que vigilar.", "Responde cada hecho y pulsa «Redactar la contestación»."] },
      { title: "Subir documentos o generarlos desde Word", steps: ["Pestaña «Documentos» → elige el archivo (hasta 25 MB).", "Para usar un modelo del despacho, pulsa «Generar desde plantilla Word»."] },
      { title: "Registrar horas o usar el cronómetro", steps: ["Pestaña «Horas»: anota la duración y lo que hiciste.", "O pulsa «Iniciar cronómetro» y detenlo al terminar: las horas se registran solas."] },
      { title: "Provisión de fondos del cliente", steps: ["Pestaña «Cobro» → sección de provisión de fondos.", "Registra los depósitos del cliente, los gastos que pagas con ellos y las devoluciones.", "Puedes fijar un saldo mínimo para recibir aviso cuando baje y descargar el recibo de cada movimiento."] },
      { title: "Dar acceso a otra persona", steps: ["Pestaña «Acceso» (en «Más»).", "Cambia la visibilidad o añade miembros. Cada cambio queda en el historial."] },
      { title: "Llegó una notificación", steps: ["Pestaña «Agenda» → «Llegó una notificación» (o «+ Nuevo» en el menú).", "Elige qué se notificó y la fecha: la app propone los plazos que corren (revocatoria, apelación, contestación…) con su artículo, contados en días hábiles con feriados.", "Marca los que quieras, ajusta los títulos y guarda: quedan en Control de plazos a las 16:00 del último día."] },
      { title: "Datos para los cálculos", steps: ["En «Resumen», abre «Datos para los cálculos» y anota fechas de ingreso y salida, salario o cuota de pensión.", "Las calculadoras que abras con «Calcular» desde el expediente salen ya rellenadas; la última notificación registrada se usa como fecha de notificación."] },
      { title: "Mensaje al cliente", steps: ["Abre el menú «⋯» de la ficha y pulsa «Mensaje al cliente».", "La app redacta un texto con el estado del caso y la próxima audiencia; ajústalo y cópialo, o ábrelo en WhatsApp o en el correo. No se envía ni se guarda nada."] },
      { title: "Cambiar el estado", steps: ["Usa el selector de estado de la ficha: abierto, en curso, en espera, cerrado o archivado.", "O díselo al asistente: «pasa el EXP-2026-0001 a en espera»."] },
      { title: "Avisar a un compañero en una nota", steps: ["En «Notas», escribe la nota y marca a quién avisar en «Avisar a» (solo salen las personas que pueden ver el expediente).", "A esa persona le aparece en su panel «Te mencionaron»; al abrirlo va directo a las notas."] },
      { title: "Cita en video con el cliente", steps: ["Pulsa «Cita en video» en la ficha: creas una sala privada y un enlace para el cliente, que entra sin cuenta.", "La grabación solo es posible si el cliente la acepta durante la cita; queda como documento del expediente."] },
      { title: "Descargar el expediente completo", steps: ["Abre «⋯» → «Descargar expediente (ZIP)».", "Incluye los documentos, los escritos en PDF, las notas y la línea de tiempo en PDF. Queda registrado quién lo descargó."] },
    ],
    tips: ["El asistente recuerda el expediente del que hablas: después de preguntar por uno, puedes decir «registra 1 hora en ese expediente».", "La pestaña «Normativa» guarda las leyes citadas y se usan solas como fundamento de derecho en los escritos."],
    keywords: "ficha pestañas notas escritos documentos agenda horas cobro facturas acceso cronometro provision fondos estado notificacion plazos mensaje cliente whatsapp datos calculos salario mencion avisar zip descargar completo",
  },
  {
    key: "citas-video",
    title: "Citas en video con clientes",
    group: "Trabajo diario",
    match: /^\/(expedientes\/\d+\/video|video\/\d+)$/,
    permission: "videocitas.usar",
    summary: "Una sala privada de video para hablar con el cliente desde su teléfono o computadora, sin que instale nada. La grabación solo es posible si el cliente la acepta durante la cita, y queda como documento del expediente.",
    howTo: [
      { title: "Agendar la cita y enviar la invitación", steps: ["En el expediente, abre «Cita en video» y completa «Agendar una cita en video»: tema, fecha y hora, y duración (de 5 a 240 minutos). Sin fecha, la sala queda disponible de inmediato y eliges por cuántas horas vale el enlace.", "Al crearla se prepara el mensaje de invitación con el día, la hora y el enlace. Cópialo o envíalo por WhatsApp: si el cliente tiene teléfono registrado, el mensaje va directo a él.", "Con fecha, la cita aparece en tu agenda con el enlace de la sala y se puede ver en tu calendario del teléfono.", "Para empezar enseguida, incluso desde el teléfono, pulsa «Iniciar la cita ahora» (o «Entrar a la sala» en la lista de citas) y espera al cliente dentro de la sala.", "El enlace del cliente se abre 15 minutos antes de la hora y caduca poco después de que termine. Antes de la hora, el cliente ve una pantalla de espera que se abre sola."] },
      { title: "Confirmación, recordatorios y cambios de hora", steps: ["El cliente puede pulsar «Confirmo» o «Pedir otra hora» (con una nota) en su enlace, y también «Añadir a mi calendario». Su respuesta aparece como etiqueta en la lista de citas y en tu panel.", "En una cita programada tienes «Recordar el día antes» y «Recordar 1 hora antes»: preparan el mensaje de WhatsApp listo para enviar. La app no envía nada sola.", "«Cambiar la hora» mueve la cita y la agenda, mantiene el mismo enlace del cliente y le pide confirmar de nuevo.", "En el panel de Inicio aparece «Citas en video próximas» (las de las siguientes 48 horas) con el botón para entrar a la sala."] },
      { title: "Entrar a la sala", steps: ["Pulsa «Entrar» en la lista de citas, revisa tu cámara y tu micrófono y entra.", "Cuando el cliente abra su enlace y escriba su nombre, los dos se ven. Puedes silenciarte, apagar la cámara o cambiar de dispositivo.","Arriba del video, «Ver» elige qué mirar: al cliente, a los dos, o solo tu cámara. Es solo tu vista: no cambia lo que ve el cliente ni lo que se graba.","Si el cliente perdió el enlace, pulsa «Enlace de la cita»: ahí lo copias o lo envías por WhatsApp sin salir de la llamada. Si generas uno nuevo, el anterior deja de servir."] },
      { title: "Grabar con consentimiento", steps: ["Con el cliente en la sala, pulsa «Pedir permiso para grabar». A él le aparece una ventana que explica para qué se graba, quién la verá y que puede decir que no sin ninguna consecuencia.", "Solo si acepta empieza la grabación; los dos ven un aviso rojo mientras dure. Si dice que no, la cita sigue igual.", "Él puede detenerla cuando quiera con «Detener la grabación»; tú también. Cada grabación pide su propio permiso."] },
      { title: "Durante la cita: notas, silenciar y avisos", steps: ["«Notas» abre un panel lateral donde escribes durante la llamada; se guarda solo y, al terminar, queda dentro de la nota del expediente.", "«Silenciar al cliente» le apaga el micrófono una vez; él puede volver a activarlo.", "Suena un aviso cuando el cliente entra a la sala (se apaga con «Aviso sonoro»). Si la conexión se pone débil, aparece un aviso con la opción de apagar la cámara para mejorar el audio.", "Si tu navegador lo permite, aparece «Desenfocar fondo». El cliente espera en una sala de espera donde ve su cámara y el medidor de su micrófono."] },
      { title: "Terminar y ver la grabación", steps: ["Pulsa «Terminar la cita»: la grabación se guarda como documento del expediente (categoría «Cita en video») y queda una nota con la duración.", "Desde «Citas en video» → «Ver grabación» la reproduces. Cada vez que alguien la abre queda registrado."] },
      { title: "Mostrar un documento durante la cita", steps: ["Con la otra persona en la sala, pulsa «Presentar documento» y elige un PDF o una imagen del expediente de la cita (los Word y otros archivos no se pueden presentar).", "Ve ese documento completo, y nada más, debajo del video. En un PDF puedes cambiar de página con ‹ y › o escribiendo el número: va contigo.", "Pulsa «Dejar de presentar» para quitarlo. También se deja de presentar solo si sales de la pantalla de la cita (por ejemplo, entras a Clientes o a Facturas), si cierras la pestaña o si termina la cita. Quedan anotados qué documento se presentó y cuándo."] },
      { title: "Presentar el expediente en pantalla (como en Teams)", steps: ["Con el cliente en la sala, pulsa «Presentar expediente». Se abre una hoja a pantalla completa con el expediente de esta cita. Pulsa «Empezar a presentar» y, cuando el navegador pregunte, elige «Esta pestaña».", "El cliente ve solo el recuadro blanco de la hoja, en lugar de tu cámara. Navega dentro del expediente (resumen, documentos, escritos, agenda…) con total normalidad.", "Si por error abres otra cosa (otro expediente, Clientes, Facturas, el panel o un sitio externo), la pantalla se pausa sola: el cliente ve «Pantalla en pausa» y tú un aviso con «Volver al expediente». No ve nada de eso.", "Pulsa «Dejar de presentar» para volver a mostrar tu cámara. También se deja de presentar si sales de la sala o termina la cita. La pantalla en vivo solo funciona en Chrome o Edge desde una computadora, y lo presentado no queda en la grabación."] },
      { title: "Presentar el expediente desde el teléfono", steps: ["Los navegadores de teléfono no dejan compartir la pantalla. Por eso, desde el teléfono, «Presentar expediente» abre un selector con las partes que quieres mostrar: datos del caso, plazos y audiencias, lista de documentos y las notas que marques.", "Pulsa «Mostrar al cliente». El cliente ve una copia de solo lectura de lo que marcaste, a pantalla completa en su teléfono, y se actualiza sola. No ve nada más del expediente, ni facturas, ni otros clientes.", "Con «Cambiar» agregas o quitas partes sin que el cliente tenga que hacer nada, y con «Dejar de mostrar» vuelve a verse la sala. Si sales de la sala, o presentas un documento, deja de mostrarse sola."] },
      { title: "Al terminar: horas y resumen para el cliente", steps: ["Al terminar la cita aparece una tarjeta con los minutos reales: pulsa «Registrar horas» para guardarlos como tiempo facturable del expediente (puedes ajustar los minutos y la descripción).", "Debajo se arma un resumen para el cliente con tus notas, una viñeta por línea. Puedes editarlo, copiarlo, enviarlo por WhatsApp, descargarlo en PDF o enviarlo por correo (con el PDF adjunto) si hay correo en la ficha y el servidor lo tiene configurado. Antes de enviar, la app te muestra a qué correo irá."] },
      { title: "Dudas durante la cita y resumen en PDF", steps: ["Mientras presentas un documento, la otra persona puede escribirte una duda corta: la ves en una tarjeta de la sala y queda en la nota del expediente.", "En la lista de citas, cada cita terminada tiene un botón «Resumen PDF» con los datos de la cita, lo que se mostró y las dudas."] },
      { title: "Pedir una firma durante la cita", steps: ["Mientras presentas un PDF o una imagen, pulsa «Pedir firma». El cliente ve el aviso «Le piden firmar» y, con «Firmar ahora», la firma se abre a pantalla completa sin salir de la llamada.", "No necesita contraseña: ya entró con su enlace. Firma con el dedo, y tú ves «Esperando la firma» y luego quién firmó. La firma queda en la pestaña Firmas del expediente, como cualquier otra.", "«Retirar solicitud» la cancela. Al terminar la cita, un enlace de firma pendiente deja de abrir."] },
      { title: "Tareas y próxima cita al terminar", steps: ["En la tarjeta de cierre, «¿Crear tareas de seguimiento?» convierte cada línea de tus notas en una tarea del expediente, a tu nombre. Marca las que quieras y elige la fecha.", "«¿Agendar la próxima cita?» propone la misma hora una semana después: ajusta la fecha y la duración y se crea la cita, con la invitación lista para copiar o enviar por WhatsApp.", "Si el cliente entra a la sala antes que tú, te llega un aviso al teléfono (si activaste los avisos)."] },
      { title: "Quitar citas que no funcionaron", steps: ["En «Citas de este expediente», pulsa «Eliminar» en la cita que no se hizo, o «Quitar las N que no se hicieron» para limpiar de una vez todas las que nunca tuvieron a nadie.", "No se puede eliminar una cita con una grabación guardada, ni una que esté en marcha en este momento."] },
      { title: "Dejar que el cliente vea la grabación", steps: ["Abre la grabación y, debajo del video, usa «Compartir con el cliente»: escribe para quién es, por cuántos días (1 a 30) y deja marcada la contraseña.", "Copia el enlace y la contraseña: se muestran una sola vez. Mándalos por medios distintos (por ejemplo, el enlace por correo y la contraseña por WhatsApp).", "El cliente ve solo esa grabación, sin cuenta y sin nada más del expediente. En la misma lista ves cuántas veces la vio y puedes «Revocar» el enlace cuando quieras: deja de funcionar al instante."] },
    ],
    tips: ["La imagen y el sonido van directo entre los dos navegadores; el servidor de la app solo ayuda a que se encuentren.", "La grabación guarda la imagen de las dos personas, lado a lado, y el audio de ambos, a calidad moderada (unos 5 a 6 MB por minuto). Tiene un tope de tamaño; si se alcanza, puedes pedir permiso otra vez y se guarda otra parte.", "El consentimiento queda anotado: qué texto se mostró, cuándo respondió y desde qué dispositivo."],
    faq: [
      { q: "El cliente no logra conectarse", a: "Pídele que pruebe con otra red (datos móviles en lugar de wifi), que use Chrome o Safari actualizados y que permita la cámara y el micrófono cuando el navegador se lo pida. En algunas redes muy restringidas hace falta un servidor TURN (lo configura quien administre la app)." },
      { q: "¿Qué pasa si se cae la conexión mientras se graba?", a: "Se guarda lo grabado hasta ese momento. Si vuelven a conectarse a tiempo, la grabación sigue en una parte nueva; si el cliente no vuelve, el permiso se agota." },
      { q: "¿Se ve mi pantalla completa al presentar el expediente?", a: "No. Solo se comparte el recuadro de la hoja de presentación, que muestra únicamente el expediente de esta cita. Tu escritorio, otras pestañas y el resto de la app nunca se transmiten; si sales de ese expediente, la pantalla se pausa." },
      { q: "¿Qué se ve cuando presento un documento?", a: "Solo ese documento, mientras lo presentes y mientras tú sigas en la sala. No se ve tu pantalla ni nada más de la app. Por ser un archivo que se muestra en su navegador, técnicamente podría guardarlo; presenta solo lo que estés dispuesto a que vea completo." },
      { q: "¿Cómo ve el documento quien se conecta desde el teléfono?", a: "Cuando presentas un documento o el expediente, en un teléfono se abre solo a pantalla completa. Con «Salir» vuelve a la sala y con «Pantalla completa» regresa al documento. Tú también puedes ampliarlo en tu pantalla con el mismo botón. En los documentos la página la sigues cambiando tú." },
      { q: "La cámara se ve con zoom o muy cerca", a: "La app ya no recorta la imagen: se ve completa, y si el teléfono está en vertical el recuadro se vuelve vertical. Si aun así se ve muy cerca, suele ser el teléfono: que lo sostenga en vertical, que se aleje un poco y que cierre otras aplicaciones que usen la cámara. Cambiar de cámara desde «Revise su cámara» también ayuda." },
      { q: "El cliente dice que la contraseña no funciona", a: "No distingue mayúsculas ni guiones (abcde-fghjk, ABCDE FGHJK y abcdefghjk valen igual). Tras varios intentos fallidos se frena unos minutos. Si la perdió, crea un enlace nuevo y revoca el anterior: la contraseña no se puede volver a ver." },
      { q: "¿Se puede grabar sin que el cliente lo sepa?", a: "No. El servidor rechaza cualquier trozo de grabación si el cliente no tiene el permiso vigente en ese momento, y los dos ven el aviso rojo mientras se graba." },
    ],
    keywords: "cita video videollamada llamada zoom meet reunion virtual grabar grabacion consentimiento enlace camara microfono agendar programar calendario invitacion recordatorio confirmar reprogramar notas silenciar horas resumen sala espera",
  },
  {
    key: "contestar",
    title: "Contestar una demanda",
    group: "Escritos y documentos",
    match: /^\/expedientes\/\d+\/contestar/,
    summary: "Lee la demanda que presentó la otra parte (PDF, Word o texto pegado), la desglosa y te guía para contestarla hecho por hecho, sin enviar nada fuera de la app.",
    howTo: [
      { title: "Analizar la demanda", steps: ["Sube la demanda a los documentos del expediente: PDF, Word (.docx o el antiguo .doc), RTF o texto.", "Elige el documento y pulsa «Analizar la demanda». Si es un escaneo sin texto, pega el texto.", "Revisa «Lo que entendí»: tipo de proceso, partes, hechos, pretensiones, prueba y estimación."] },
      { title: "Análisis punto por punto", steps: ["Cada hecho lleva una etiqueta: «Sin controversia» (datos del Registro, conviene admitirlos), «Confirmar con el cliente», «Controversia parcial», «Controvertido» o «No es un hecho» (citas de normas).", "Abre «Qué afirma, punto por punto» para ver cada afirmación del hecho clasificada: dato registral, valoración, imputación a tu cliente, bienes…", "En «Opciones de respuesta» tienes respuestas ya redactadas; la recomendada va marcada. Pulsa «Usar esta respuesta» y completa los [PENDIENTE].", "Haz lo mismo con las pretensiones (te dice si cada una te favorece) y con las advertencias sobre la prueba (testigos con posible parentesco, prueba genérica).", "«Aplicar las respuestas recomendadas a lo que falta» rellena de golpe lo que aún no respondiste, sin tocar lo ya hecho."] },
      { title: "Responder y redactar", steps: ["Indica la fecha de notificación: se calcula el vencimiento en días hábiles y puedes añadirlo al Control de plazos.", "Responde cada hecho (lo admito, con variantes, lo rechazo, lo desconozco, no es un hecho) y explica por qué.", "Marca tu posición sobre las pretensiones (me opongo, me opongo en parte, me allano), las excepciones y la prueba.", "Pulsa «Redactar la contestación»: los hechos sin responder salen como [PENDIENTE]."] },
      { title: "Ayuda para escribir", steps: ["Pulsa «✍ Ayuda para escribir» en la barra superior y haz clic en el cuadro donde quieres escribir.", "«Frases»: fórmulas habituales (es cierto, no le consta, me allano sin aceptar los hechos, testigos…). «Insertar» las pone donde está el cursor.", "«Pendientes»: cada [PENDIENTE] de tus respuestas; «Ir» lo deja seleccionado para escribir encima.", "«Revisar»: ortografía y estilo de todas las respuestas, con la corrección a un clic."] },
      { title: "Descargar la contestación en Word", steps: ["Tras «Redactar la contestación», se abre el escrito. También está en la pestaña «Escritos» del expediente.", "Arriba ves cuántos puntos faltan por completar; en el Word van resaltados en amarillo.", "Pulsa «Descargar Word (.docx)»: tamaño carta, Times New Roman 12, márgenes de 2,5 cm y páginas numeradas, listo para revisar, firmar y presentar.", "Si cambias respuestas, pulsa «Actualizar la contestación» y vuelve a descargarlo."] },
    ],
    tips: ["Todo se guarda solo mientras trabajas.", "Las citas a artículos que no existen en la ley vigente se marcan en rojo.", "Las propuestas son un punto de partida: la app no conoce la versión de tu cliente. Revisa cada [PENDIENTE] antes de presentar.", "Si analizaste la demanda antes de una mejora, pulsa «Volver a leer la demanda»: tus respuestas se conservan."],
    faq: [{ q: "¿Cómo decide si un hecho es controvertido?", a: "Divide el hecho en frases y busca señales: datos con tomo, folio o certificación son objetivos; palabras como «insoportable» o «perdimos el respeto» son valoraciones; «medidas de protección» o «agresión» son imputaciones a tu cliente; las leyes y artículos citados son fundamento jurídico. Todo es lectura por reglas, sin enviar nada fuera." }],
    keywords: "demanda contestacion contestar analizar hechos pretensiones excepciones plazo controversia controvertido punto por punto allanamiento",
  },
  {
    key: "cerrar-expediente",
    title: "Cerrar un expediente",
    group: "Trabajo diario",
    match: /^\/expedientes\/\d+\/cerrar$/,
    summary: "Antes de cerrar, la app revisa lo que queda pendiente (plazos, horas sin facturar, facturas sin cobrar, fondos del cliente y pedidos de documentos) y te deja una carta de cierre para el cliente.",
    howTo: [
      { title: "Cerrar o archivar", steps: ["En la ficha del expediente, abre «⋯» → «Cerrar expediente…», o elige «Cerrado» o «Archivado» en el estado.", "Revisa la lista de control: cada punto pendiente tiene un botón que lleva a la pestaña donde se resuelve.", "Elige «Cerrado» (terminado, sigue a mano) o «Archivado» (sale de las listas de trabajo) y, si quieres, anota el resultado del caso.", "Si aún queda algo pendiente, marca «Cerrar de todos modos». El cierre queda anotado en las notas con lo que quedó pendiente."] },
      { title: "Carta de cierre", steps: ["La carta viene redactada con el saldo pendiente y los fondos del cliente, si los hay.", "Corrígela en el cuadro, cópiala o imprímela. Marca «Guardar la carta como nota» para conservarla en el expediente."] },
    ],
    tips: ["Las comprobaciones de dinero (horas, facturas, fondos) solo las ve quien tiene permiso de facturación.", "Para reabrir un expediente cerrado, cambia su estado a «En curso»."],
    keywords: "cerrar archivar expediente terminar lista control carta cierre pendientes finalizar",
  },
  {
    key: "escanear",
    title: "Fotografiar un documento",
    group: "Escritos y documentos",
    match: /^\/expedientes\/\d+\/escanear$/,
    summary: "Desde el teléfono, toma fotos de las páginas de un documento y la app las une en un solo PDF dentro del expediente.",
    howTo: [
      { title: "Escanear con la cámara", steps: ["En la pestaña «Documentos» del expediente, pulsa «Fotografiar documento».", "Pulsa «Tomar fotos»: en el teléfono se abre la cámara. Toma una foto por página (hasta 20).", "Cambia el orden con ↑ ↓ o quita una página con ✕.", "Ponle nombre y pulsa «Guardar PDF»: queda en los documentos del expediente con la categoría «Escaneo»."] },
    ],
    tips: ["Con buena luz y el papel sobre una superficie oscura se lee mejor.", "Las fotos se reducen en el propio teléfono antes de enviarse, así que no gastan muchos datos."],
    keywords: "escanear foto fotografiar camara telefono movil pdf paginas unir documento",
  },
  {
    key: "cobros",
    title: "Avisos de cobro",
    group: "Facturación",
    match: /^\/cobros$/,
    href: "/cobros",
    permission: "facturacion.ver",
    summary: "Todas las facturas emitidas con saldo, agrupadas por cliente y por antigüedad (sin vencer, 1–30, 31–60, 61–90 y más de 90 días), con mensajes de cobro listos para enviar.",
    howTo: [
      { title: "Enviar un recordatorio de pago", steps: ["Abre «Avisos de cobro» en el menú de Facturación.", "En el cliente, pulsa «Preparar mensaje de cobro».", "Elige el tono: «Amable», «Firme» o «Último aviso» (la app sugiere uno según el atraso).", "Corrige el texto si hace falta y pulsa «Enviar por WhatsApp», «Enviar por correo» o «Copiar». No se envía nada sin que tú lo hagas."] },
      { title: "Estado de cuenta en PDF", steps: ["Pulsa «Estado de cuenta (PDF)» en el cliente, aquí o en su ficha.", "Incluye cada factura emitida con lo pagado, el saldo y si está vencida."] },
    ],
    keywords: "cobro cobrar morosos deudas vencidas antiguedad recordatorio pago whatsapp estado cuenta saldo",
  },
  {
    key: "hoy",
    title: "Hoy",
    group: "Trabajo diario",
    match: /^\/hoy$/,
    href: "/hoy",
    summary: "Lo que tienes asignado para hoy, una tarjeta por cosa y con botones grandes para usar con el pulgar: Hecho, Llamar, WhatsApp, Abrir expediente, Hoja de audiencia y Entrar a la sala.",
    howTo: [
      { title: "Ver tu día", steps: ["Abre «Mi día» en el menú (o escribe g y luego o); arriba aparecen las pestañas Hoy, Mi semana, Pendientes, Tareas y Horas.", "Arriba aparece lo atrasado; debajo, lo de hoy por hora."] },
      { title: "Hacer algo desde la tarjeta", steps: ["«Hecho» completa la tarea o el plazo y pregunta cuánto tiempo te llevó.", "«Llamar» y «WhatsApp» usan el teléfono del cliente del expediente.", "En una audiencia, «Hoja de audiencia» abre lo que necesitas en el juzgado."] },
    ],
    keywords: "hoy dia telefono celular llamar whatsapp hecho audiencia plazo tarea reunion sala",
  },
  {
    key: "semana",
    title: "Mi semana",
    group: "Trabajo diario",
    match: /^\/semana$/,
    href: "/semana",
    summary: "Lo que tienes asignado en los próximos 7 días, día por día: plazos, audiencias, reuniones y tareas, con lo atrasado arriba.",
    howTo: [
      { title: "Ver tu semana", steps: ["Abre «Mi semana» en el menú.", "Arriba aparece lo atrasado; debajo, cada día con sus pendientes."] },
      { title: "Marcar o posponer", steps: ["En cada línea pulsa «Hecho» para completarla o «Mañana» para pasarla al día siguiente."] },
    ],
    keywords: "semana agenda plazos audiencias tareas proximos dias atrasado hecho posponer",
  },
  {
    key: "papelera",
    title: "Papelera",
    group: "Trabajo diario",
    match: /^\/papelera$/,
    href: "/papelera",
    summary: "Lo que borraste en los últimos 30 días (plazos, notas, documentos, escritos, clientes, horas y expedientes completos), para recuperarlo.",
    howTo: [
      { title: "Deshacer un borrado", steps: ["Justo después de borrar, arriba aparece «Se borró…» con el botón «Deshacer»: tienes unos minutos.", "Pasado ese tiempo, entra en «Papelera» y pulsa «Recuperar»."] },
      { title: "Recuperar un expediente", steps: ["Un expediente borrado aparece aquí con la etiqueta «Expediente».", "Al recuperarlo vuelven sus notas, plazos, documentos, escritos, horas, gastos y fondos. Si su cliente también se borró, recupera primero al cliente."] },
      { title: "Quién puede recuperar", steps: ["Quien lo borró, y quien administra el equipo. Los expedientes solo los recupera quien puede borrarlos."] },
    ],
    faq: [
      { q: "¿Qué no vuelve al recuperar un expediente?", a: "Las citas en video, los pedidos de documentos, las menciones de las notas y el cronómetro: la app no guarda copia de esas partes. Todo lo demás sí." },
      { q: "¿Y si el expediente tenía facturas?", a: "Un expediente con facturas no se puede borrar: se archiva." },
    ],
    keywords: "papelera recuperar borrado deshacer eliminado restaurar",
  },
  {
    key: "pendientes",
    title: "Pendientes",
    group: "Trabajo diario",
    match: /^\/pendientes$/,
    href: "/pendientes",
    summary: "Lo que está parado y se puede estar olvidando: expedientes sin movimiento, plazos sin responsable, pedidos de documentos sin respuesta, facturas sin emitir y horas sin facturar.",
    howTo: [
      { title: "Expedientes cerca del presupuesto", steps: ["Aparecen los que llegaron al 80 % de su presupuesto de honorarios o lo pasaron.", "Abre el expediente → «Cobro» para ver la barra, subir el presupuesto o cobrar lo trabajado."] },
      { title: "Revisar lo parado", steps: ["Abre «Pendientes» en el menú: cada bloque trae su cantidad y un botón para resolverlo.", "Quien no ve facturación no ve los bloques de facturas ni de horas."] },
      { title: "Registrar un movimiento", steps: ["En un expediente sin movimiento (30 días sin notas, documentos, plazos ni horas), escribe qué pasó y pulsa «Registrar movimiento».", "Queda como nota en el expediente y deja de aparecer aquí."] },
    ],
    keywords: "pendientes olvidado parado sin movimiento sin responsable pedidos documentos borradores horas sin facturar",
  },
  {
    key: "tablero",
    title: "Tablero de expedientes",
    group: "Trabajo diario",
    match: /^\/expedientes\/tablero$/,
    href: "/expedientes/tablero",
    summary: "Los expedientes activos por etapa del proceso (admisión, trámite, prueba, sentencia, recursos y ejecución).",
    howTo: [
      { title: "Mover un expediente de etapa", steps: ["Arrastra la tarjeta a otra columna.", "En el teléfono o con teclado, usa el selector de la tarjeta."] },
      { title: "Ver solo los tuyos", steps: ["Pulsa «Solo los míos» arriba a la derecha."] },
    ],
    faq: [{ q: "¿Qué es «Sin etapa»?", a: "Los expedientes a los que todavía no les pusiste etapa. Aparecen todos ahí hasta que los muevas." }],
    keywords: "tablero etapa kanban arrastrar admision tramite prueba sentencia recursos ejecucion",
  },
  {
    key: "demanda-recibida",
    title: "Analizar una demanda recibida",
    group: "Trabajo diario",
    match: /^\/expedientes\/analizar-demanda(\/\d+)?$/,
    href: "/expedientes/analizar-demanda",
    summary: "Sube una demanda que llegó de afuera (PDF o Word) aunque no tengas expediente: la app lee las partes y el juzgado, busca si ya son clientes y si ya existe el expediente, y tú confirmas antes de crear nada.",
    howTo: [
      { title: "Analizar una demanda nueva", steps: ["En Expedientes pulsa «Analizar una demanda» y sube el archivo (o pega el texto).", "Revisa lo que se leyó: partes, cédulas, juzgado y número de expediente judicial.", "Marca cuál parte es nuestro cliente. Si ya existe por cédula, se usa; si no, se crea.", "Elige agregar la demanda a un expediente existente o crear uno nuevo, y pulsa «Confirmar y continuar»."] },
      { title: "Cuando nuestro cliente es la parte actora", steps: ["Marca a la parte actora como nuestro cliente.", "Se crea o se usa el expediente y se adjunta el documento; no se abre la contestación."] },
    ],
    faq: [
      { q: "¿Se crea algo antes de confirmar?", a: "No. Hasta que pulsas «Confirmar y continuar» solo existe la demanda en espera, que se borra sola a los 7 días." },
      { q: "¿Y si la demanda es un escaneo?", a: "Las imágenes no se pueden leer: copia el texto de la demanda y pégalo en el cuadro «O pegar el texto»." },
      { q: "¿La app puede equivocarse con la cédula?", a: "Sí. Por eso aparece editable en la pantalla de revisión: corrígela antes de confirmar." },
    ],
    keywords: "demanda recibida analizar subir pdf word cliente expediente cedula contestar notificacion",
  },
  {
    key: "pedidos-acceso",
    title: "Pedidos de acceso",
    group: "Trabajo diario",
    match: /^\/expedientes\/solicitudes$/,
    href: "/expedientes/solicitudes",
    summary: "Quien abre el expediente de otra persona lo ve en solo lectura (sin editar ni descargar). Aquí decides quién puede editar los tuyos y por cuánto tiempo.",
    howTo: [
      { title: "Pedir acceso a un expediente ajeno", steps: ["Abre el expediente: arriba verás «Solo lectura» y quién lo lleva.", "Escribe un mensaje (opcional) y pulsa «Pedir acceso para editar».", "A la otra persona le llega un aviso; cuando responda, la pantalla del expediente cambia sola."] },
      { title: "Responder a un pedido", steps: ["Los pedidos aparecen en «Para atender hoy» del panel y en esta pantalla.", "Elige por cuánto tiempo (24 horas, 7 días o hasta que lo retires) y pulsa «Aprobar», o «Rechazar».", "En «Permisos vigentes» puedes quitar un permiso cuando quieras con «Quitar permiso»."] },
    ],
    faq: [
      { q: "¿Qué puede hacer alguien en solo lectura?", a: "Ver el expediente y abrir los documentos en pantalla. No puede cambiar nada, descargar documentos, exportar el expediente ni bajar los escritos en PDF o Word." },
      { q: "¿La administración también pide permiso?", a: "No: entra con acceso completo, pero cada vez que abre el expediente de otra persona queda registrado y se le avisa arriba. Un expediente confidencial sigue necesitando ser miembro." },
      { q: "¿Qué pasa cuando vence el permiso?", a: "El expediente vuelve a solo lectura y puede volver a pedirse. Todo lo que se pidió, aprobó, rechazó o retiró queda en el historial del expediente." },
    ],
    keywords: "solo lectura acceso permiso pedir aprobar rechazar expediente ajeno otro abogado descargar editar",
  },
  {
    key: "firmas",
    title: "Firmas del cliente",
    group: "Trabajo diario",
    match: /^\/expedientes\/\d+\/firmas$/,
    href: "/expedientes",
    summary: "Pide al cliente que firme un poder, un contrato o una constancia desde su teléfono, con un enlace y una contraseña.",
    howTo: [
      { title: "Pedir una firma", steps: ["En el expediente, pulsa «Firmas del cliente».", "Escribe qué se firma, elige el PDF o la imagen (opcional) y los días de validez.", "Copia el enlace y la contraseña (se muestran una sola vez) y mándalos por canales distintos."] },
      { title: "Ver lo firmado", steps: ["Abajo aparece cada firma con el nombre, los últimos 4 dígitos de la cédula, la fecha, el trazo y la huella del documento.", "Con «Revocar el enlace» un enlace sin usar deja de funcionar."] },
    ],
    faq: [
      { q: "¿Esto es una firma digital?", a: "No. Es una firma manuscrita capturada: guarda quién, cuándo y qué documento, pero no es una firma digital certificada (Ley 8454). Si el trámite la exige, usa la firma digital del despacho." },
      { q: "¿Y si cambio el documento después de mandar el enlace?", a: "El cliente no podrá firmar: la huella ya no coincide. Crea un enlace nuevo." },
    ],
    keywords: "firma firmar poder contrato constancia telefono cliente enlace contraseña huella",
  },
  {
    key: "mensajes-portal",
    title: "Mensajes del portal",
    group: "Trabajo diario",
    match: /^\/expedientes\/\d+\/mensajes$/,
    href: "/expedientes",
    summary: "Lo que el cliente escribió desde su portal sobre este expediente, y tus respuestas.",
    howTo: [
      { title: "Responder", steps: ["Abre «Mensajes del portal» en el expediente (o desde «Pendientes»).", "Escribe la respuesta y pulsa «Enviar respuesta»: el cliente la ve en su portal."] },
    ],
    faq: [{ q: "¿Por qué no puedo responder?", a: "El expediente tiene que estar compartido con el cliente en su portal; si no, él no vería la respuesta." }],
    keywords: "mensajes cliente portal responder consulta sin leer",
  },
  {
    key: "mensajes",
    title: "Mensajes del despacho",
    group: "Administración",
    match: /^\/mensajes$/,
    href: "/mensajes",
    permission: "plantillas.gestionar",
    summary: "El texto de los mensajes que la app arma para WhatsApp y correo (estado del caso, citas en video, cobros). Se pueden escribir con el tono del despacho.",
    howTo: [
      { title: "Cambiar un mensaje", steps: ["Abre «Mensajes» en el menú de Administración.", "Edita el texto. Toca un campo, como {nombre}, para ponerlo donde está el cursor: se llena solo con los datos de cada caso.", "Revisa «Así se vería» y pulsa «Guardar»."] },
      { title: "Volver al original", steps: ["Pulsa «Volver al original» en ese mensaje."] },
    ],
    keywords: "mensajes plantillas texto whatsapp correo tono cobro invitacion cita estado caso campos",
  },
  {
    key: "carga",
    title: "Carga de trabajo del equipo",
    group: "Administración",
    match: /^\/equipo\/carga$/,
    href: "/equipo/carga",
    permission: "equipo.gestionar",
    summary: "Cuántos plazos, audiencias, tareas y reuniones pendientes tiene cada persona esta semana y la próxima, y cuántos ya vencieron, para repartir el trabajo antes de que algo se pase.",
    howTo: [
      { title: "Repartir el trabajo", steps: ["Abre «Carga de trabajo» en Administración (o desde «Equipo»).", "Las personas con mucho más que el promedio llevan la etiqueta «Sobrecargado».", "Pulsa el nombre de una persona para ver su semana en Control de plazos y cambia el responsable de los eventos que quieras pasar a otra."] },
    ],
    keywords: "carga trabajo equipo repartir semana sobrecargado plazos audiencias tareas abogados",
  },
  {
    key: "clientes",
    title: "Mis clientes",
    group: "Trabajo diario",
    match: /^\/clientes/,
    href: "/clientes",
    summary: "Las fichas de tus clientes (personas o empresas) con su identificación, datos de contacto, expedientes y facturas.",
    howTo: [
      { title: "Pactar una tarifa por hora con el cliente", steps: ["Al crear o corregir el cliente, escribe «Tarifa por hora pactada» (solo la ve quien tiene acceso a facturación).", "Se usa al registrar horas de sus expedientes. Orden: la tarifa del expediente (si cobra por horas), luego la del cliente y por último la de cada abogado."] },
      { title: "Dar de alta un cliente", steps: ["Pulsa «Nuevo cliente».", "Elige persona física o empresa y escribe el número de identificación.", "Pulsa «Buscar en Hacienda» para traer el nombre (si está inscrito).", "Completa los datos obligatorios (*) y guarda."] },
      { title: "Darle acceso a su portal", steps: ["Abre la ficha del cliente → sección «Portal del cliente».", "Crea un enlace (dura hasta 90 días) y envíaselo por correo o WhatsApp.", "Marca qué expedientes y documentos quieres compartir. El cliente solo ve eso, nunca la app del despacho.", "Puedes revocar el enlace en cualquier momento."] },
      { title: "Cliente confidencial", steps: ["Al crearlo, elige «Confidencial» (necesitas el permiso para gestionar clientes).", "Solo lo verán tú y quien tenga acceso a sus expedientes."] },
      { title: "Importar desde Excel", steps: ["Pulsa «Importar desde Excel» y sube el archivo (.xlsx o .csv, hasta 500 filas).", "Revisa qué columna corresponde a cada dato; la app lo adivina por el encabezado.", "Mira la vista previa: avisa de cédulas inválidas, filas repetidas y clientes que ya existen (esos se reutilizan).", "Pulsa «Importar»: se guarda todo o nada. Si una fila trae título de expediente, se crea el expediente a tu nombre."] },
    ],
    faq: [
      { q: "«Buscar en Hacienda» no encuentra el nombre", a: "Hacienda solo responde por quien está inscrito como contribuyente. Si no aparece, escribe el nombre a mano." },
      { q: "¿Puedo borrar un cliente?", a: "Solo si no tiene expedientes ni facturas. Si los tiene, ciérralos o archívalos." },
    ],
    keywords: "cliente alta nuevo cedula hacienda identificacion portal enlace confidencial importar excel csv hoja calculo",
  },
  {
    key: "solicitudes",
    title: "Solicitudes de nuevos clientes",
    group: "Trabajo diario",
    match: /^\/solicitudes/,
    href: "/solicitudes",
    permission: "solicitudes.gestionar",
    summary: "Las consultas que llegan por el formulario público. Se revisan los conflictos de interés y se convierten en cliente y expediente con un clic.",
    howTo: [
      { title: "Activar el formulario público", steps: ["Abre «Ajustes del formulario», marca «Recibir solicitudes» y guarda.", "Copia el enlace y compártelo en tu web, redes o WhatsApp."] },
      { title: "Revisar y aceptar una solicitud", steps: ["Abre la solicitud: verás el caso, los documentos y la revisión de conflictos.", "Si hay coincidencias, compruébalas (pueden ser homónimos).", "Pulsa «Aceptar: crear cliente y expediente», completa los datos y confirma."] },
      { title: "Descartar", steps: ["Escribe el motivo (interno) y pulsa «Descartar solicitud». Se borra sola a los 6 meses."] },
    ],
    keywords: "solicitud consulta formulario publico conflicto interes aceptar descartar nuevo cliente",
  },
  {
    key: "agenda",
    title: "Control de plazos",
    group: "Trabajo diario",
    match: /^\/agenda/,
    href: "/agenda",
    summary: "Plazos procesales, audiencias, reuniones y tareas con su semáforo de días hábiles restantes.",
    tour: "agenda",
    howTo: [
      { title: "Añadir un plazo o una audiencia", steps: ["Pulsa «Nuevo evento».", "Elige el tipo, el título, la fecha y la hora.", "Asócialo a un expediente y elige quién lo atiende.", "En audiencias puedes indicar el tipo, la modalidad y el enlace de la sala virtual."] },
      { title: "Calcular un vencimiento", steps: ["En «Herramientas» → «Vencimiento de un plazo procesal» indicas la fecha de notificación y los días.", "O pregúntale al asistente: «me notificaron el 20/11, ¿cuándo vence la apelación?»."] },
      { title: "Repetir un evento", steps: ["Al crear el evento, abre «Repetir» y elige cada cuánto (diaria, días hábiles, semanal, quincenal, mensual o anual).", "Indica cuántas veces o hasta qué fecha (máximo 60 repeticiones y 3 años).", "Al corregir uno, marca «Aplicar también a los siguientes» para cambiar el resto de la serie; «Borrar este y los siguientes» quita lo que queda."] },
      { title: "Ver lo de todo el equipo", steps: ["Pulsa «Calendario del equipo».", "Verás la semana con las audiencias y reuniones de todos; las que chocan (la misma persona a la misma hora) llevan la marca «Choca».", "Con «Anterior» y «Siguiente» cambias de semana."] },
      { title: "Verlos en tu calendario", steps: ["En «Mi cuenta» → calendario, crea tu enlace privado y añádelo en Google Calendar, Outlook o el iPhone."] },
      { title: "Preparar una audiencia", steps: ["En la audiencia, pulsa «Hoja de audiencia».", "Tienes el juzgado, las partes, los últimos movimientos, los plazos abiertos y las normas citadas en una sola hoja; puedes imprimirla.", "Copia el recordatorio para el cliente y envíalo por WhatsApp o correo el día anterior.", "Al volver, escribe los apuntes y pulsa «Guardar en el expediente»: quedan como nota."] },
      { title: "Llevar la hoja al juzgado sin señal", steps: ["Con la hoja abierta, pulsa «Guardar para usar sin conexión». Se guarda una copia en este teléfono.", "Sin conexión, abre la misma hoja (desde «Hoy» o la agenda) y verás la copia con un aviso de «solo lectura». Abajo dice a qué hora son los datos.", "«Quitar del teléfono» la borra. Al cerrar sesión se borran todas las copias."] },
    ],
    tips: ["El semáforo cuenta días hábiles: no incluye fines de semana ni feriados de Costa Rica.", "Los avisos por correo salen solo si el despacho configuró el correo en «Recordatorios»."],
    keywords: "repetir recurrente serie equipo choque plazo plazos audiencia reunion agenda calendario vencimiento semaforo dias habiles feriado hoja recordatorio cliente",
  },
  {
    key: "tareas",
    title: "Tareas",
    group: "Trabajo diario",
    match: /^\/tareas/,
    href: "/tareas",
    summary: "El tablero de tareas del equipo: pendientes, en curso y hechas, con prioridad, fecha límite y persona asignada.",
    tour: "tareas",
    howTo: [
      { title: "Crear y asignar una tarea", steps: ["Pulsa «+ Nueva tarea».", "Escribe qué hay que hacer, la fecha límite y la prioridad.", "Elige el expediente (opcional) y a quién se asigna. Si es otra persona, recibe un aviso por correo."] },
      { title: "Con el asistente", steps: ["Escribe en el chat: «crea una tarea urgente para el viernes asignada a Lucía: revisar contrato».", "Revisa la tarjeta y confirma."] },
      { title: "Cambiar el estado", steps: ["Arrastra la tarjeta a otra columna o usa sus flechas."] },
    ],
    keywords: "tarea tareas tablero asignar prioridad pendiente hecha equipo",
  },
  {
    key: "horas",
    title: "Horas",
    group: "Trabajo diario",
    match: /^\/horas/,
    href: "/horas",
    summary: "El registro del tiempo trabajado por expediente, a mano o con el cronómetro: la base de la facturación por horas.",
    tour: "horas",
    howTo: [
      { title: "Registrar horas", steps: ["Elige el expediente, la fecha y la duración (1:30, 90m, 1h 15m o 1,5).", "Describe el trabajo y marca si es facturable.", "La tarifa se toma del expediente o de tu tarifa por hora."] },
      { title: "Usar el cronómetro", steps: ["En la ficha del expediente pulsa «Iniciar cronómetro» (o dile al asistente «inicia el cronómetro en el EXP-…»).", "Puedes pausarlo y reanudarlo desde la barra superior.", "Al detenerlo, describe el trabajo: las horas se registran redondeadas al tramo configurado."] },
      { title: "Corregir o borrar", steps: ["Pulsa «Editar» en la entrada. Solo se pueden cambiar las horas que aún no están en una factura."] },
    ],
    keywords: "horas tiempo cronometro registrar facturable tarifa",
  },
  {
    key: "formularios",
    title: "Formularios y escritos",
    group: "Escritos y documentos",
    match: /^\/(formularios(?!\/plantillas)|escritos)/,
    href: "/formularios",
    summary: "Modelos de escritos de abogado y escrituras notariales que se rellenan con los datos del expediente y del cliente.",
    tour: "formularios",
    howTo: [
      { title: "Comentar un escrito con el equipo", steps: ["Abajo del escrito, en «Comentarios del equipo», selecciona un párrafo del documento y pulsa «Usar el texto seleccionado».", "Escribe el comentario y pulsa «Agregar comentario».", "Cuando se atienda, «Marcar como resuelto»: pasa a la lista de resueltos y se puede reabrir."] },
      { title: "Elegir el sexo y las causales", steps: ["En los datos del cliente, escoge «Mujer» u «Hombre»: el escrito pone soltera o soltero, vecina o vecino, portadora o portador sin que tengas que corregirlo.", "En la demanda de divorcio, la causal se escoge de una lista con los incisos del artículo 48 del Código de Familia; el matrimonio, los hijos, la separación y los bienes se redactan solos a partir de los datos que llenes."] },
      { title: "Mejorar los hechos con IA (si el despacho la activó)", steps: ["Escribe la idea de cada hecho en una línea, aunque sea corta.", "Pulsa «✨ Mejorar con IA»: aparece una propuesta aparte, redactada en lenguaje de demanda y sin datos inventados.", "Elige «Reemplazar mi texto», «Agregar al final» o «Descartar». Nada cambia hasta que eliges."] },
      { title: "Generar un escrito", steps: ["Abre el formulario que necesitas.", "Elige el expediente: los datos se rellenan solos.", "Completa el resto, revisa la vista previa y pulsa «Generar».", "Desde el escrito puedes «Corregir», revisar la ortografía, imprimir o descargar en Word o PDF."] },
      { title: "Citar leyes en el fundamento de derecho", steps: ["En el campo de fundamento, pulsa «+ Buscar y agregar artículos de ley».", "Busca o recorre las leyes y pulsa «+ Agregar» en cada artículo: se juntan en la bandeja.", "En la bandeja, «Insertar en el escrito» (marca «Con el texto de cada artículo» si quieres citarlos completos).", "Las leyes citadas en el expediente (pestaña «Normativa») se añaden solas."] },
      { title: "Ver versiones anteriores y volver a una", steps: ["En el escrito, pulsa «Versiones». Cada vez que lo corriges se guarda cómo estaba antes.", "Elige una versión: lo agregado después sale en verde y lo quitado en rojo tachado.", "Pulsa «Restaurar esta versión» para volver a ella; la versión actual también se guarda, así que puedes deshacerlo."] },
    ],
    faq: [
      { q: "No me aparece «Mejorar con IA»", a: "Es opcional y viene apagada. La activa quien administra la app configurando la clave del servicio de IA. Antes de enviar nada, los nombres de las partes, las cédulas, los correos y los teléfonos se reemplazan por marcas y se vuelven a poner al recibir la respuesta. Los testigos nunca se envían." },
      { q: "¿La IA puede equivocarse?", a: "Sí. Siempre es un borrador: revísalo antes de generar el escrito. Si falta un dato, deja la marca [COMPLETAR]." },
    ],
    keywords: "formulario escrito modelo demanda contestacion recurso redactar generar word pdf ortografia version versiones historial comparar restaurar cambios ia inteligencia artificial hechos sexo causal divorcio",
  },
  {
    key: "plantillas-word",
    title: "Plantillas Word propias",
    group: "Escritos y documentos",
    match: /^\/formularios\/plantillas|^\/expedientes\/\d+\/plantilla-word/,
    href: "/formularios/plantillas",
    summary: "Los modelos .docx del despacho, con campos entre llaves ({cliente}, {expediente}, {fecha}…) que se rellenan solos.",
    howTo: [
      { title: "Preparar una plantilla", steps: ["En Word, escribe los campos entre llaves donde quieras los datos: {cliente}, {cliente_cedula}, {expediente}, {juzgado}, {fecha}… (la lista completa está en la pantalla).", "También puedes inventar campos propios ({monto_reclamado}): se preguntan al generar.", "Guárdalo como .docx (sin macros) y súbelo en «Plantillas Word»."] },
      { title: "Generar un documento", steps: ["En el expediente → «Documentos» → «Generar desde plantilla Word».", "Elige la plantilla, completa los campos propios y genera: el Word queda en los documentos del expediente."] },
    ],
    faq: [{ q: "Me da error al subir la plantilla", a: "Suele ser una llave sin cerrar o un campo con espacios. El mensaje te indica cuál. Escribe los campos solo con letras, números y guion bajo." }],
    keywords: "plantilla word docx campos llaves modelo propio",
  },
  {
    key: "documentos",
    title: "Documentos",
    group: "Escritos y documentos",
    match: /^\/documentos/,
    href: "/documentos",
    summary: "Todos los documentos de los expedientes que puedes ver, con visor integrado para PDF, Word e imágenes.",
    howTo: [
      { title: "Etiquetar y filtrar documentos", steps: ["En cada documento, «+ Etiqueta» para marcarlo (por ejemplo «prueba» o «firmado»).", "Arriba, el selector «Todas las etiquetas» deja solo los que la llevan."] },
      { title: "Subir un documento", steps: ["Pulsa «Subir documento», elige el expediente y el archivo (hasta 25 MB).", "Ponle una categoría si quieres (prueba, notificación, contrato…)."] },
      { title: "Subir varios a la vez", steps: ["En «Archivos», elige varios (o toma fotos desde el teléfono).", "La app propone una categoría según el nombre («Cédula», «Poder», «Sentencia»…) y un nombre claro si el del teléfono no dice nada (IMG_0042).", "Corrige lo que quieras en cada fila y pulsa «Subir»."] },
      { title: "Compartirlo con el cliente", steps: ["En la ficha del expediente, marca el documento como compartido en el portal (el expediente también debe estar compartido)."] },
      { title: "Buscar dentro de los documentos", steps: ["Escribe una palabra o frase en el buscador (por ejemplo «cláusula penal» o un número de finca).", "Aparecen también los documentos que la contienen en su texto, con el fragmento resaltado.", "Ctrl+K también busca dentro del texto."] },
    ],
    tips: ["La app lee el texto de PDF, Word y archivos de texto. Los PDF escaneados (solo imagen) y las fotos (JPG, PNG, WebP) solo se leen si el administrador activó el reconocimiento de texto (OCR); de un PDF escaneado se leen las primeras 6 páginas."],
    keywords: "etiqueta etiquetar ocr foto documento archivo subir varios multiple fotos pdf word visor compartir buscar texto contenido",
  },
  {
    key: "normativa",
    title: "Normativa",
    group: "Consulta",
    match: /^\/normativa/,
    href: "/normativa",
    summary: "Las leyes de Costa Rica cargadas en la app (texto vigente de SINALEVI), con buscador por artículo o tema.",
    howTo: [
      { title: "Buscar un artículo", steps: ["Escribe el tema o «artículo 29 código de trabajo» y pulsa «Buscar».", "Abre la ley para leerla completa, por títulos y capítulos."] },
      { title: "Citar en un expediente", steps: ["Pulsa «+ Agregar» en los artículos que quieras (de una o de varias leyes): se juntan en tu bandeja, que no se pierde al cambiar de pantalla.", "Abre la bandeja: añade una nota a cada artículo, ordénalos o quita los que sobren.", "Elige el expediente y pulsa «Citar»: quedan en su pestaña «Normativa» y en el fundamento de los escritos. También puedes copiarlos."] },
      { title: "Cargar otra ley", steps: ["En «Cargar», pega el texto de SINALEVI: se separa en artículos solo."] },
    ],
    keywords: "ley leyes codigo articulo normativa sinalevi citar fundamento",
  },
  {
    key: "conocimiento",
    title: "Base de conocimiento",
    group: "Consulta",
    match: /^\/conocimiento/,
    href: "/conocimiento",
    summary: "Guías y criterios del despacho (plazos, procedimientos, jurisprudencia). El asistente las usa para responder.",
    howTo: [
      { title: "Añadir una entrada", steps: ["Pulsa «Nueva entrada», escribe el título, el contenido y las referencias (artículos, sentencias).", "Márcala como revisada cuando alguien del despacho la confirme."] },
    ],
    tips: ["Lo que escribas aquí lo usa el asistente para responder dudas jurídicas, indicando la fuente."],
    keywords: "conocimiento guia criterio jurisprudencia entrada",
  },
  {
    key: "herramientas",
    title: "Herramientas y calculadoras",
    group: "Consulta",
    match: /^\/herramientas/,
    href: "/herramientas",
    summary: "Calculadoras: liquidación laboral, vencimiento de plazos procesales, prescripción (civil, penal y de la pena), pensión alimentaria y plazo del amparo.",
    howTo: [
      { title: "Abrir solo la calculadora que necesitas", steps: ["Escribe en «¿Qué necesitas calcular?» (por ejemplo «cesantía» o «boleta») o filtra por materia.", "Pulsa la tarjeta: la calculadora se abre sola. «← Todas las herramientas» te devuelve a las tarjetas.", "También puedes abrirla desde Ctrl+K escribiendo su nombre."] },
      { title: "Favoritas y recientes", steps: ["Marca con ☆ las que más usas: quedan arriba en «Mis favoritas» y las demás se pliegan en «Más herramientas».", "«Usadas recientemente» muestra las tres últimas que abriste."] },
      { title: "Calcular un vencimiento", steps: ["En «Plazos procesales», indica la fecha de notificación y el plazo.", "El resultado explica cómo se contó (día hábil siguiente, feriados que se saltaron)."] },
      { title: "Llevar el resultado al expediente", steps: ["Desde el expediente, «Calcular» abre la calculadora de su materia (o «Calcular un plazo» en la pestaña Agenda) con el expediente ya elegido.", "Bajo el resultado: «Agregar a Control de plazos» crea el plazo ese día a las 16:00, a tu nombre; «Guardar como nota» lo guarda en las notas del expediente; «Copiar resultado» lo copia para un escrito o un correo.", "Si abriste la calculadora sin expediente, elige uno en la lista antes de guardar."] },
    ],
    keywords: "calculadora liquidacion prescripcion pension plazo vencimiento amparo favorita tarjeta",
  },
  {
    key: "reportes",
    title: "Reportes",
    group: "Consulta",
    match: /^\/reportes/,
    href: "/reportes",
    summary: "Estadísticas del despacho: expedientes por materia, horas, facturación por cliente, cartera pendiente por antigüedad, rentabilidad y provisiones de fondos.",
    howTo: [
      { title: "Ver un reporte", steps: ["Elige el periodo y pulsa «Ver reporte».", "Solo se incluyen los expedientes a los que tienes acceso."] },
      { title: "Ver qué casos dejan dinero", steps: ["Pulsa «Rentabilidad por cliente y expediente».", "Compara el valor de las horas con lo facturado y cobrado. La realización baja del 60 % en rojo.", "Para un caso largo, usa un periodo amplio como «Últimos 12 meses»."] },
    ],
    keywords: "reporte estadistica cartera rentabilidad facturacion realizacion tarifa efectiva cliente expediente",
  },
  {
    key: "notaria",
    title: "Gestor notarial",
    group: "Notaría",
    match: /^\/notaria/,
    href: "/notaria",
    permission: "notaria.usar",
    summary: "Tu protocolo notarial: escrituras con número, tomo y folio, comparecientes, testimonios e índice quincenal.",
    tour: "notaria",
    howTo: [
      { title: "Configurar tu perfil de notario", steps: ["En «Perfil», escribe tus datos, el tomo actual y el próximo folio."] },
      { title: "Registrar una escritura", steps: ["Pulsa «Redactar con formulario» (la escritura se anota sola en el protocolo con el siguiente número) o «Registrar escritura» para anotarla a mano.", "Añade los comparecientes y marca si se otorgó o no pasó."] },
      { title: "Índice quincenal", steps: ["En «Índice», revisa las escrituras de la quincena y copia los datos para presentarlos en INDEX.", "Anota la fecha de presentación: el panel te avisa si queda alguno pendiente."] },
    ],
    keywords: "notario notaria escritura protocolo tomo folio indice testimonio index",
  },
  {
    key: "facturas",
    title: "Facturas",
    group: "Facturación",
    match: /^\/facturas/,
    href: "/facturas",
    permission: "facturacion.ver",
    summary: "Facturas y cobros: borradores, emitidas, pagadas, vencidas y rectificativas; PDF, factura electrónica de Hacienda y exportación.",
    tour: "facturas",
    howTo: [
      { title: "Conciliar cobros con el estado de cuenta", steps: ["Pulsa «Conciliar cobros» y sube el CSV que descargas del banco. Solo se leen los depósitos y el archivo no se guarda.", "La app propone a qué factura corresponde cada depósito: «Coincide» si el monto y el número de factura o el nombre del cliente cuadran. Los dudosos o repetidos no se marcan.", "Revisa, deja marcados los que sí y pulsa «Registrar». Cada uno queda como un cobro por transferencia con la referencia del banco."] },
      { title: "Hacer una factura", steps: ["Pulsa «Nueva factura» y elige cliente y expediente.", "Añade las horas facturables pendientes, los gastos o las etapas del cobro por proceso, o líneas libres.", "Revisa el IVA y pulsa «Emitir factura»: recibe número y ya no se puede modificar."] },
      { title: "Cobrar todos los meses (iguala)", steps: ["Pulsa «Cobros recurrentes» y programa el cliente, el servicio, el importe y el día del mes.", "Cada mes la app deja un BORRADOR (nunca la emite sola); aparece en Pendientes como «Facturas sin emitir».", "Revísalo y emítelo. Con «Pausar» detienes el cobro y con «Quitar» lo eliminas sin tocar los borradores ya hechos."] },
      { title: "Registrar un cobro", steps: ["En la factura, «Registrar cobro»: monto, fecha y forma de pago (también desde la provisión de fondos del cliente).", "Cuando se cobra todo, pasa a «Pagada»."] },
      { title: "Corregir una factura emitida", steps: ["Pulsa «Rectificar esta factura»: se crea un borrador de rectificativa con el motivo.", "Emítela. La original queda como «Rectificada»."] },
      { title: "Factura electrónica (Hacienda)", steps: ["En «Factura electrónica», configura los datos del emisor y la llave criptográfica.", "En cada factura emitida, «Enviar a Hacienda» y consulta su estado."] },
    ],
    faq: [{ q: "¿Por qué no puedo borrar una factura emitida?", a: "Por ley y por control interno, una factura emitida no se borra ni se modifica: se corrige con una rectificativa." }],
    keywords: "recurrente iguala mensual factura facturar cobro pago emitir rectificativa pdf iva hacienda electronica exportar csv",
  },
  {
    key: "tarifario",
    title: "Tarifario",
    group: "Facturación",
    match: /^\/tarifario/,
    href: "/tarifario",
    summary: "Los precios del despacho por servicio, comparados con los mínimos del arancel oficial del Colegio de Abogados.",
    howTo: [{ title: "Añadir un servicio", steps: ["Pulsa «Añadir»: nombre, forma de cobro (fijo, por horas, porcentaje de la cuantía con mínimo) y etapas de pago si las hay.", "Si queda por debajo del arancel, verás un aviso."] }],
    keywords: "tarifario precio honorarios arancel servicio cobrar",
  },
  {
    key: "recordatorios",
    title: "Recordatorios por correo",
    group: "Administración",
    match: /^\/recordatorios/,
    href: "/recordatorios",
    permission: "recordatorios.gestionar",
    summary: "La configuración de los avisos por correo de plazos, audiencias y tareas, y su historial.",
    howTo: [{ title: "Activar los avisos", steps: ["Hay que configurar el servidor de correo (SMTP) en el alojamiento de la app.", "Aquí ves si está configurado, los avisos pendientes y el historial de envíos."] }],
    keywords: "recordatorio aviso correo email smtp",
  },
  {
    key: "aprendizaje",
    title: "Aprendizaje del asistente",
    group: "Administración",
    match: /^\/asistente\/aprendizaje/,
    href: "/asistente/aprendizaje",
    permission: "equipo.gestionar",
    summary: "Lo que el asistente ha aprendido de las correcciones del despacho y cuántas respuestas resultan útiles. Todo queda dentro de la app.",
    howTo: [
      { title: "Enseñar al asistente", steps: ["En el chat, pulsa 👎 debajo de una respuesta que no era lo que buscabas.", "Elige qué buscabas: el asistente responde de nuevo y lo recuerda para la próxima vez que alguien pregunte algo parecido."] },
      { title: "Enseñarle lo que no entendió", steps: ["En «Preguntas que no entendió» aparecen, sin nombres ni números, las frases que el asistente no supo responder, de la más repetida a la menos.", "Elige «¿Qué era?» y pulsa «Enseñar»: pasa a ser un ejemplo y desde ese momento lo entiende. «Descartar» la quita de la lista."] },
      { title: "Resolver frases que se contradicen", steps: ["Si dos frases casi iguales se enseñaron con tipos distintos, aparecen en «Frases que se contradicen».", "Pulsa «Dejar esta» en la correcta: la otra se borra."] },
      { title: "Ver si mejora", steps: ["En «Valoraciones» se ve el porcentaje de respuestas útiles por semana, por tipo de pregunta y por cómo se entendió."] },
      { title: "Corregir u olvidar algo aprendido", steps: ["En la lista «Lo aprendido», cambia el tipo de pregunta con «Cambiar» o quítalo con «Olvidar».", "«Olvidar todo lo aprendido» deja el asistente como al principio."] },
    ],
    keywords: "asistente aprender aprendizaje machine learning inteligencia correccion pulgar valoracion chatbot preguntas sin entender etiquetar contradicen",
  },
  {
    key: "equipo",
    title: "Equipo y roles",
    group: "Administración",
    match: /^\/equipo/,
    href: "/equipo",
    permission: "equipo.gestionar",
    summary: "Las personas con acceso a la app y lo que puede hacer cada rol.",
    howTo: [
      { title: "Ver qué se usa y dónde falla", steps: ["Pulsa «Uso de la app»: las pantallas más usadas, cuántas personas las usan y dónde apareció un error.", "Solo se guarda la ruta genérica (por ejemplo /expedientes/:id), nunca el contenido ni datos de clientes."] },
      { title: "Ordenar las etiquetas", steps: ["Pulsa «Etiquetas»: puedes cambiarles el nombre o el color, o borrarlas (se quitan de todo)."] },
      { title: "Añadir a una persona", steps: ["Pulsa «Añadir usuario», escribe su nombre, correo y rol.", "Dale la contraseña provisional: deberá cambiarla al entrar."] },
      { title: "Crear un rol a medida", steps: ["Pulsa «Crear un rol» y marca los permisos (ver facturas, emitir, notaría, gestionar clientes…)."] },
      { title: "Si alguien pierde el móvil", steps: ["En su ficha: «Quitar su verificación en dos pasos». Y si sospechas de un acceso, «Cerrar sus sesiones»."] },
    ],
    keywords: "uso etiquetas equipo usuario rol permiso añadir contraseña desactivar",
  },
  {
    key: "seguridad",
    title: "Seguridad",
    group: "Administración",
    match: /^\/seguridad/,
    href: "/seguridad",
    permission: "seguridad.ver",
    summary: "El registro de seguridad (entradas, intentos fallidos, cambios de permisos), los cambios y borrados de datos y las copias de seguridad.",
    howTo: [
      { title: "Revisar la actividad", steps: ["Filtra por tipo de evento o persona. Los eventos importantes aparecen destacados."] },
      { title: "Salud de la app", steps: ["«Salud de la app» muestra en verde, amarillo o rojo la base de datos, el almacenamiento, la última copia y su restauración de prueba, el correo, el video, los avisos al teléfono, el índice del notario y el OCR.", "Cada punto en amarillo o rojo dice qué hacer. No muestra claves ni direcciones internas."] },
      { title: "Copias de seguridad", steps: ["En «Copias de seguridad» ves las copias diarias y puedes descargar una.", "Una vez a la semana la app restaura sola la última copia en un espacio temporal para comprobar que sirve; no toca los datos reales. Si falla, avisa por correo y muestra un aviso rojo. También puedes pulsar «Probar la restauración ahora»."] },
    ],
    keywords: "seguridad registro auditoria copia respaldo backup cambios borrados",
  },
  {
    key: "cuenta",
    title: "Mi cuenta",
    group: "Primeros pasos",
    match: /^\/cuenta/,
    href: "/cuenta",
    summary: "Tu contraseña, la verificación en dos pasos, el aspecto de la app, tus sesiones abiertas y el enlace a tu calendario.",
    howTo: [
      { title: "Activar la verificación en dos pasos", steps: ["Pulsa «Activar la verificación en dos pasos».", "Escanea el código con una app autenticadora (Google Authenticator, Microsoft Authenticator…).", "Escribe el código de 6 cifras y guarda los códigos de recuperación en un lugar seguro."] },
      { title: "Cambiar el aspecto", steps: ["En «Apariencia», elige modo claro, oscuro o automático, la paleta de colores y el estilo del menú."] },
      { title: "Ver tus plazos en Google Calendar u Outlook", steps: ["Crea tu enlace privado de calendario y sigue «Cómo añadirlo». Si lo compartiste por error, revócalo."] },
      { title: "Recibir avisos en el teléfono", steps: ["En «Avisos al teléfono», pulsa «Activar avisos en este aparato» y acepta el permiso del navegador.", "Te llegará un aviso de prueba. Cada aparato se activa por separado.", "Recibirás los plazos que vencen hoy, las audiencias y reuniones de la próxima hora y las menciones en notas. No se avisa entre las 9 p. m. y las 7 a. m."] },
    ],
    keywords: "cuenta contraseña dos pasos mfa verificacion apariencia oscuro tema calendario sesion avisos telefono notificaciones push movil",
  },
  {
    key: "asistente",
    title: "El asistente",
    group: "Primeros pasos",
    match: /^$/,
    summary: "El chat de abajo a la derecha: responde sobre tus expedientes, plazos y cobros, dudas jurídicas y cálculos, y puede hacer cosas por ti con tu confirmación.",
    howTo: [
      { title: "Preguntar", steps: ["«Resumen», «plazos de esta semana», «¿cuánto debe Gerson?», «estado del EXP-2026-0001».", "Dudas jurídicas: «¿cuánto tengo para apelar una sentencia?», «artículo 29 del código de trabajo».", "Cálculos: «liquidación de 3 años con salario de 600 000»."] },
      { title: "Pedirle que haga algo", steps: ["«Crea una tarea urgente para mañana a las 3 pm asignada a Lucía: revisar contrato».", "«Agenda una audiencia preliminar el 5/12 a las 9 en el EXP-2026-0001».", "«Registra hora y media en ese expediente: redacción de demanda».", "«Inicia el cronómetro…», «añade una nota…», «marca como hecha la tarea…», «pasa el EXP… a en espera».", "Te muestra lo que entendió: corrige lo que haga falta y confirma."] },
    ],
    tips: ["Respeta tus permisos: no ve ni toca lo que tú no puedes ver.", "Entiende faltas de ortografía y fechas como «pasado mañana» o «el próximo viernes».", "La conversación se conserva al recargar la página, mientras no cierres la pestaña. «Nueva» (arriba) la borra.", "Aprende: lo que no entiende se anota, sin nombres ni números, y un administrador lo enseña desde Aprendizaje."],
    keywords: "asistente chat preguntar comando accion",
  },
];

/** Guía de la pantalla actual (la más concreta que encaje). */
export function guideFor(pathname: string): Guide | null {
  const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  return GUIDES.find((g) => g.match.test(path)) ?? null;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Búsqueda en todas las guías (título, resumen, pasos, preguntas y palabras clave). */
export function searchGuides(query: string, guides: Guide[] = GUIDES): { guide: Guide; score: number; match?: string }[] {
  const words = fold(query).split(/\s+/).filter((w) => w.length >= 3);
  if (!words.length) return [];
  const out: { guide: Guide; score: number; match?: string }[] = [];
  for (const g of guides) {
    let score = 0;
    let match: string | undefined;
    for (const w of words) {
      if (fold(g.title).includes(w)) score += 5;
      if (fold(g.keywords ?? "").includes(w)) score += 3;
      if (fold(g.summary).includes(w)) score += 2;
      for (const h of g.howTo) {
        if (fold(h.title).includes(w)) {
          score += 4;
          match ??= h.title;
        }
      }
      for (const f of g.faq ?? []) {
        if (fold(f.q).includes(w)) {
          score += 3;
          match ??= f.q;
        }
      }
    }
    if (score > 0) out.push({ guide: g, score, match });
  }
  return out.sort((a, b) => b.score - a.score);
}
