# Estado del agente de auditoría (memoria entre vueltas)

> El agente arranca cada día sin memoria. Esta página y `informes/` son lo único que recuerda. Se actualiza al final de cada vuelta.

**Última vuelta:** ninguna todavía (preparación inicial del agente)
**Rama de trabajo:** `agente/auditoria` (nunca `ccr-5f143f7a-if1jv4`, que Render publica sola)
**Informe vivo (artifact):** pendiente de crear en la primera vuelta; anotar aquí su identificador.

## Rotación de áreas (una profundización por día; seguir el orden y marcar la fecha)

| Orden | Área | Última vez |
|---|---|---|
| 1 | Cobro: facturas, pagos, tarifas, presupuesto, conciliación, redondeos y colones/dólares | — |
| 2 | Plazos y agenda: cálculo hábil con feriados de Costa Rica, recurrencias, zona horaria, recordatorios | — |
| 3 | Citas en video: sala, presentar, grabación, enlaces, relevo, resumen y firma en la cita | — |
| 4 | Seguridad y permisos: roles, acceso a expedientes ajenos, portal del cliente, enlaces con token, MFA | — |
| 5 | Documentos y escritos: subida, OCR, búsqueda en el texto, versiones, plantillas, firma del cliente | — |
| 6 | Calculadoras y herramientas: prestaciones, pensión, prescripción, liquidaciones (verificar contra la ley) | — |
| 7 | Asistente y aprendizaje: intención, correcciones, banco de frases, seguridad de acciones | — |
| 8 | Panel, Mi día, búsqueda global y Ctrl K | — |
| 9 | Clientes, expedientes, papelera, importación, respaldos y restauración | — |
| 10 | Accesibilidad, teléfono, modo oscuro, rendimiento y carga | — |

## Hallazgos abiertos
(ninguno)

## Corregidos por el agente
| Fecha | Qué | Commit |
|---|---|---|
| (preparación) | Un `%00` (carácter nulo) en la dirección o en un formulario daba error 500 en clientes y documentos | ver historial |

## Suites intermitentes conocidas
- `video7` y `video11` fallaron alguna vez y pasan al repetir (el ejecutor las repite solo).
- `lote5` (arrastrar una tarjeta del tablero) y `video6` (contraste durante una animación) fallan de forma ocasional.

## Mejoras candidatas (como máximo una pequeña por día)
- Ninguna anotada todavía.

## Lo que el agente NO puede probar (recordar siempre en el informe)
Teléfonos reales, Safari, correo real (SMTP), S3 real, relevo TURN real, la API real de Hacienda, ni las pantallas de pago reales.

## Decisiones pendientes para la persona
(ninguna)
