/**
 * Preguntas de reserva: se escribieron DESPUÉS de ajustar las reglas con el banco principal y nunca se
 * usaron para ajustarlas. Miden cómo entiende el asistente frases que no ha visto. Nombres ficticios.
 */
import type { EvalCase } from "./assistant-eval";

export const HOLDOUT: EvalCase[] = [
  // plazos
  { q: "que tengo agendado para pasado manana", kind: "plazos" },
  { q: "hay alguna audiencia esta semana", kind: "plazos" },
  { q: "que se me vence hoy", kind: "plazos" },
  { q: "dime mis pendientes de la agenda", kind: "plazos" },
  { q: "cuales son los vencimientos del mes", kind: "plazos" },
  { q: "tengo audiencia manana", kind: "plazos" },
  { q: "que compromisos tengo en tribunales", kind: "plazos" },
  { q: "proximos plazos por favor", kind: "plazos" },
  // resumen
  { q: "dame un resumen rapido", kind: "resumen" },
  { q: "como esta todo hoy", kind: "resumen" },
  { q: "ponme al dia con lo del despacho", kind: "resumen" },
  { q: "que hay de nuevo en la oficina", kind: "resumen" },
  { q: "estado general del bufete", kind: "resumen" },
  { q: "resumen de la semana", kind: "resumen" },
  // expedientes activos
  { q: "cuantos casos tenemos abiertos", kind: "expedientes_activos" },
  { q: "enumerame mis expedientes", kind: "expedientes_activos" },
  { q: "muestrame los juicios activos", kind: "expedientes_activos" },
  { q: "que procesos estan vigentes", kind: "expedientes_activos" },
  { q: "cuantos asuntos llevo", kind: "expedientes_activos" },
  { q: "expedientes en curso", kind: "expedientes_activos" },
  // expediente
  { q: "abreme el expediente EXP-2026-0002", kind: "expediente" },
  { q: "como va el exp 2026-0005", kind: "expediente" },
  { q: "ver el caso 2026-0003", kind: "expediente" },
  { q: "estado de EXP-2025-0011", kind: "expediente" },
  { q: "dame datos del expediente 2026-0001", kind: "expediente" },
  // cliente
  { q: "telefono de Mario Perez", kind: "cliente" },
  { q: "datos de contacto de Sofia Brenes", kind: "cliente" },
  { q: "correo de Carolina Jimenez", kind: "cliente" },
  { q: "quien es Andres Quesada", kind: "cliente" },
  { q: "cedula del cliente Laura Solano", kind: "cliente" },
  { q: "direccion de Mario Perez", kind: "cliente" },
  // facturas pendientes
  { q: "que facturas nos faltan por cobrar", kind: "facturas_pendientes" },
  { q: "cuanto nos deben los clientes", kind: "facturas_pendientes" },
  { q: "facturas que aun no se pagan", kind: "facturas_pendientes" },
  { q: "que nos debe Inversiones Montana Azul", kind: "facturas_pendientes" },
  { q: "saldo pendiente de cobro", kind: "facturas_pendientes" },
  { q: "cuales facturas siguen abiertas", kind: "facturas_pendientes" },
  { q: "que cobros tengo pendientes de recibir", kind: "facturas_pendientes" },
  // facturas vencidas
  { q: "cuales facturas ya se vencieron", kind: "facturas_vencidas" },
  { q: "clientes morosos", kind: "facturas_vencidas" },
  { q: "facturas con mas de 30 dias sin pagar", kind: "facturas_vencidas" },
  { q: "quien esta atrasado en sus pagos", kind: "facturas_vencidas" },
  { q: "cuentas por cobrar atrasadas", kind: "facturas_vencidas" },
  { q: "pagos vencidos del mes", kind: "facturas_vencidas" },
  // consulta jurídica
  { q: "que es un proceso monitorio", kind: "consulta" },
  { q: "cuanto tarda un divorcio por mutuo acuerdo", kind: "consulta" },
  { q: "como funciona la prescripcion de una deuda", kind: "consulta" },
  { q: "se puede embargar el salario", kind: "consulta" },
  { q: "que significa rebeldia en un proceso civil", kind: "consulta" },
  { q: "cual es el plazo para apelar una sentencia", kind: "consulta" },
  { q: "que diferencia hay entre amparo y habeas corpus", kind: "consulta" },
  { q: "puede un patrono despedir a una embarazada", kind: "consulta" },
  { q: "que es la pension alimentaria provisional", kind: "consulta" },
  // normativa
  { q: "donde esta regulado el preaviso", kind: "normativa" },
  { q: "texto del articulo 28 del codigo de trabajo", kind: "normativa" },
  { q: "texto del articulo 33 de la constitucion", kind: "normativa" },
  { q: "busca el articulo sobre cesantia", kind: "normativa" },
  { q: "articulo 164 del codigo de familia", kind: "normativa" },
  { q: "que ley regula el alquiler de vivienda", kind: "normativa" },
  // liquidación
  { q: "calcula la liquidacion de un trabajador con 5 anos", kind: "liquidacion" },
  { q: "cuanto le toca de cesantia a alguien con 8 anos de servicio", kind: "liquidacion" },
  { q: "calculame el preaviso y el aguinaldo", kind: "liquidacion" },
  { q: "liquidacion de un empleado despedido con 2 anos y 3 meses", kind: "liquidacion" },
  { q: "cuanto se le paga a una persona que renuncia despues de 6 meses", kind: "liquidacion" },
  // tarifa
  { q: "cuanto debo cobrar por un divorcio", kind: "tarifa" },
  { q: "honorarios de una sucesion", kind: "tarifa" },
  { q: "tarifa del arancel para un proceso de cobro", kind: "tarifa" },
  { q: "cuanto cuesta una escritura de compraventa", kind: "tarifa" },
  { q: "que cobro por redactar un contrato", kind: "tarifa" },
  { q: "arancel de honorarios para un amparo", kind: "tarifa" },
  // formularios
  { q: "necesito un modelo de contestacion de demanda", kind: "formularios" },
  { q: "tienen machote de poder especial judicial", kind: "formularios" },
  { q: "que plantillas de escritos hay", kind: "formularios" },
  { q: "formulario para pedir pension alimentaria", kind: "formularios" },
  { q: "genera un escrito de apelacion", kind: "formularios" },
  { q: "quiero redactar un recurso de revocatoria", kind: "formularios" },
  // notaría
  { q: "cuantas escrituras llevo en el protocolo", kind: "notaria" },
  { q: "cuando vence el indice notarial", kind: "notaria" },
  { q: "que escrituras faltan por firmar", kind: "notaria" },
  { q: "estado del protocolo", kind: "notaria" },
  { q: "testimonios pendientes de entregar", kind: "notaria" },
  { q: "proxima fecha de presentacion del INDEX", kind: "notaria" },
  // ayuda / saludos
  { q: "buenas noches", kind: "ayuda" },
  { q: "buenas tardes", kind: "ayuda" },
  { q: "en que me puedes colaborar", kind: "ayuda" },
  { q: "muchas gracias", kind: "ayuda" },
  { q: "buen dia como amanece", kind: "ayuda" },
  { q: "ayudame", kind: "ayuda" },
  // con saludo y petición
  { q: "buenos dias, que tengo hoy", kind: "plazos" },
  { q: "hola, dame un resumen", kind: "resumen" },
  { q: "buenas, cuanto nos deben", kind: "facturas_pendientes" },
  // erratas
  { q: "q facturas estan vencidas", kind: "facturas_vencidas" },
  { q: "plzaos de esta semana", kind: "plazos" },
  { q: "cuantos expedeintes tengo", kind: "expedientes_activos" },
  { q: "resumne del dia", kind: "resumen" },
  { q: "honorarios por un divorsio", kind: "tarifa" },
];
