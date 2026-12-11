/**
 * Banco de preguntas del asistente: formas reales de preguntar (con erratas, sin tildes, modismos de
 * Costa Rica, nombres y números), cada una con el tipo de respuesta que se espera. Ninguna está en los
 * ejemplos de partida del modelo (src/lib/assistant-learning.ts). Todos los nombres son ficticios.
 *
 * «ayuda» = saludo o frase que no pide nada concreto: el asistente no debe inventar una respuesta.
 */
import type { LearnableKind } from "../../src/lib/assistant-learning";

export type EvalKind = LearnableKind | "ayuda";
export type EvalCase = { q: string; kind: EvalKind };

const by = (kind: EvalKind, qs: string[]): EvalCase[] => qs.map((q) => ({ q, kind }));

export const EVAL: EvalCase[] = [
  ...by("plazos", [
    "que tengo que entregar estos dias", "hay algo que se venza el viernes", "mis compromisos de la semana", "cuando me toca ir al juzgado",
    "que audiencias tengo manana", "dime lo que vence hoy", "plazos de hoy", "cuales son mis proximas diligencias", "tengo alguna audiencia esta semana",
    "que me vence en el mes", "ocupo saber que tengo pendiente para hoy", "mis terminos de esta semana", "algun vencimiento cerca",
    "que citas tengo", "que actividades tengo programadas", "pendientes de manana", "que hay para la semana que viene en la agenda",
    "esta semana que tengo", "fechas limite proximas", "que debo presentar esta semana", "que plazos corren", "plazos que se me vencen",
    "recordame lo que tengo hoy", "tengo audiencias hoy", "que tengo en agenda", "que se vence primero", "proximos vencimientos",
  ]),
  ...by("resumen", [
    "como anda la oficina", "ponme al tanto", "que novedades tenemos hoy", "dame el resumen", "como va el dia", "un resumen por favor",
    "que esta pasando en el despacho", "como estamos hoy", "resumen general", "dame un reporte rapido", "cual es la situacion actual",
    "buenos dias, que hay de nuevo", "como va la cosa", "ponme al dia con todo", "como amanecio el despacho", "dame el panorama general",
    "resumi como vamos", "estado general del despacho", "que tal el trabajo hoy",
  ]),
  ...by("expedientes_activos", [
    "cuantos casos llevo", "procesos en tramite", "que asuntos tengo abiertos", "mis casos activos", "lista de mis expedientes",
    "cuantos expedientes tengo", "que juicios llevo ahora", "casos que estoy llevando", "mis procesos", "expedientes abiertos",
    "cuantos casos tengo en curso", "que casos manejo", "muestrame mis asuntos", "mis juicios vigentes", "que expedientes estan en tramite",
    "cuales son mis causas", "casos que tengo asignados", "en cuantos procesos estoy", "cuantos asuntos activos hay",
  ]),
  ...by("expediente", [
    "como va el EXP-2026-0003", "estado del expediente EXP-2026-0001", "que paso con el EXP-2026-0004", "informacion del proceso 2026-0002",
    "detalle del expediente 2026-0005", "abreme el EXP-2026-0002", "dime del caso EXP-2026-0003", "datos del expediente EXP-2026-0001",
    "como esta el asunto 2026-0004", "que hay del EXP-2026-0005", "resumen del expediente EXP-2026-0002", "quiero ver el EXP-2026-0004",
    "en que va el proceso EXP-2026-0001", "muestrame el caso 2026-0003", "ficha del expediente EXP-2026-0005",
  ]),
  ...by("cliente", [
    "telefono de Carolina Jimenez", "correo del cliente Inversiones Montana Azul", "datos de Mario Perez Ejemplo", "como contacto a Sofia Brenes",
    "ficha de Carolina Jimenez Ejemplo", "donde vive Mario Perez", "quien es Distribuidora del Valle", "buscame al cliente Carolina",
    "cedula de Mario Perez Ejemplo", "numero de telefono de Inversiones Montana Azul Ficticia", "informacion de contacto de Carolina Jimenez",
    "direccion del cliente Mario Perez", "tienen a Sofia Brenes como cliente", "cual es el correo de Carolina Jimenez",
  ]),
  ...by("facturas_pendientes", [
    "quien nos debe plata", "que nos falta cobrar", "saldo por cobrar", "quien no ha pagado", "cuanto nos deben en total",
    "que facturas estan pendientes de pago", "cuanto debe Carolina Jimenez", "cobros pendientes", "dinero que nos deben", "facturas sin pagar",
    "quienes no nos han cancelado", "tenemos pagos pendientes", "que clientes tienen saldo", "cuanto falta por recibir", "deudas de clientes",
    "cuanto nos adeuda Mario Perez", "ocupo ver lo que nos deben", "facturas por cobrar", "que se nos debe", "cuentas pendientes de cobro",
  ]),
  ...by("facturas_vencidas", [
    "quienes estan atrasados en el pago", "cuentas morosas", "facturas que ya vencieron", "clientes con pagos atrasados", "cobros que ya pasaron de fecha",
    "quien esta atrasado con la factura", "facturas fuera de plazo", "lista de morosos", "deudas que ya vencieron", "pagos vencidos",
    "facturas con mora", "cuales facturas pasaron su fecha de pago", "clientes en mora", "cobros atrasados", "que facturas estan vencidas",
  ]),
  ...by("consulta", [
    "puedo apelar una resolucion de un juez de familia", "en cuanto prescribe un cheque", "que pasa si el demandado no contesta",
    "cuantos dias tengo para contestar una demanda ordinaria", "cuando vence el plazo de apelacion de una sentencia", "que es el abandono de trabajo",
    "como se calcula una pension alimentaria provisional", "cual es el plazo de prescripcion en materia laboral", "se puede despedir a una embarazada",
    "que requisitos pide un divorcio por mutuo consentimiento", "cuanto tarda un proceso de sucesion", "que es una medida cautelar",
    "puede el patrono bajar el salario", "que diferencia hay entre apelacion y casacion", "como se interpone un recurso de amparo",
    "cuando procede el desahucio", "que derechos tiene el inquilino", "que significa rebeldia", "hasta cuando puedo presentar prueba",
    "cuantos dias hay para impugnar una boleta", "como funciona el proceso monitorio", "que es la cosa juzgada",
  ]),
  ...by("normativa", [
    "texto del codigo de comercio", "que norma regula los alquileres", "articulo 29 del codigo de trabajo", "que dice la constitucion sobre el debido proceso",
    "busca el codigo de familia", "ley de arrendamientos urbanos", "articulo 18 del codigo civil", "donde esta regulada la usucapion",
    "dame el articulo 153 del codigo de trabajo", "ley de transito articulo 5", "que establece el codigo procesal civil sobre las notificaciones",
    "codigo penal articulo 71", "norma sobre prescripcion en el codigo civil", "quiero leer la ley de la jurisdiccion constitucional",
    "ley organica del poder judicial", "que dice el articulo 51 de la constitucion",
  ]),
  ...by("liquidacion", [
    "cuanto le corresponde a un trabajador despedido con 4 anos", "calcular el preaviso y la cesantia", "liquidacion con 6 anos y salario de 600000",
    "cuanto le toca de cesantia a alguien con 3 anos", "calculame la liquidacion de un empleado con 8 anos", "prestaciones de un trabajador de 2 anos y medio",
    "cuanto paga el patrono por despido sin causa con 5 anos", "aguinaldo y vacaciones de un empleado que se va", "calculo de cesantia para 10 anos de servicio",
    "preaviso y cesantia de 1 ano 8 meses", "cuanto seria la liquidacion con salario de 450000 y 7 anos", "cuanto recibe un empleado despedido a los 3 anos",
    "derechos laborales calculados para 12 anos", "calcular prestaciones por renuncia de 5 anos",
  ]),
  ...by("tarifa", [
    "cuanto deberia cobrar por un divorcio", "precio de una escritura de compraventa", "cuanto cobro por una sucesion", "honorarios por un proceso monitorio",
    "arancel para un amparo", "cuanto cobrar por una consulta", "tarifa de un poder especial", "que cobro por constituir una sociedad",
    "cuanto es el arancel de un traspaso de vehiculo", "honorarios minimos de un juicio ordinario", "cuanto cobrar por una escritura de donacion",
    "cuanto sale una escritura de hipoteca", "tarifa para un proceso de pension alimentaria", "cuanto cobrarle al cliente por un divorcio por mutuo consentimiento",
    "arancel de abogados para una demanda laboral", "precio de un testamento",
  ]),
  ...by("formularios", [
    "tienen machote de poder especial", "modelos de recursos", "plantilla de demanda", "formato para un escrito de apersonamiento",
    "que formularios hay", "necesito un modelo de contestacion", "tienen ejemplo de recurso de apelacion", "modelo de poder generalisimo",
    "machotes de escritos laborales", "tienen plantillas de notaria", "formato de denuncia", "que modelos de escritos tienen disponibles",
    "ejemplo de solicitud de medidas de proteccion", "plantilla de amparo", "tienen formato de revocatoria",
  ]),
  ...by("notaria", [
    "en que folio del protocolo voy", "indice de la quincena", "cual es la proxima escritura", "cuantas escrituras he hecho este mes",
    "que testimonios debo emitir", "numero de escritura que sigue", "en que tomo estoy", "mis escrituras recientes",
    "indice notarial pendiente", "escrituras sin testimonio", "que escritura sigue en el protocolo", "muestrame el protocolo", "ultimas escrituras del protocolo",
    "numero del siguiente instrumento",
  ]),
  ...by("ayuda", [
    "hola", "buenas", "gracias", "ok", "que puedes hacer", "ayuda", "no entiendo", "buenos dias", "hola como estas", "para que sirves", "adios",
    "asdfgh", "que mas",
  ]),
];

/** Preguntas con erratas y sin tildes: el modelo debe aguantar cómo se escribe de verdad. */
export const TYPOS: EvalCase[] = [
  { q: "quien nos deve plata", kind: "facturas_pendientes" },
  { q: "q tengo pa hoy", kind: "plazos" },
  { q: "cuanto cobrro por un divorsio", kind: "tarifa" },
  { q: "clientes morososs", kind: "facturas_vencidas" },
  { q: "reumen del dia", kind: "resumen" },
  { q: "mis esxpedientes activos", kind: "expedientes_activos" },
  { q: "plasos de la semana", kind: "plazos" },
  { q: "liquidacion de un trabajdor con 5 anos", kind: "liquidacion" },
  { q: "machote de pode especial", kind: "formularios" },
  { q: "indise notarial", kind: "notaria" },
  { q: "facturas vensidas", kind: "facturas_vencidas" },
  { q: "que dise el codigo de trabajo", kind: "normativa" },
];
