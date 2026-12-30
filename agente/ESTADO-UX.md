# Estado del agente de mejoras (memoria entre vueltas)

**Última vuelta:** 2026-12-29 (área 1: primer día). Informe en `informes/2026-12-29-ux.md`. La siguiente: área 2 (cobro).
**Rama de trabajo:** `agente/auditoria` (compartida con el auditor; nunca `ccr-5f143f7a-if1jv4`)

## Rotación de áreas (una por vuelta; marcar la fecha)
| Orden | Área / flujo real | Última vez |
|---|---|---|
| 1 | Primer día: entrar, ver Mi día, abrir un caso nuevo con su cliente y primer plazo | 2026-12-29 |
| 2 | Cobro de punta a punta: horas → factura → cobro → recordatorio | — |
| 3 | Agenda y plazos: crear, mover, recibir aviso, marcar hecho | — |
| 4 | Cita en video: agendar, invitar, entrar, presentar, cerrar y facturar | — |
| 5 | Documentos y escritos: subir, buscar, generar un escrito desde plantilla | — |
| 6 | Cliente y portal: lo que ve el cliente y lo que le pedimos | — |
| 7 | Teléfono: lo que se hace de pie en un juzgado | — |
| 8 | Accesibilidad, modo oscuro y rendimiento percibido | — |
| 9 | Textos: mensajes de error, vacíos, confirmaciones y ayuda | — |

## Ideas en cola (detalle en la pizarra)
V-9 (crear cliente sin salir), V-10 (formulario de plazo más corto), V-11 (identificadores sin partir), V-12 («Mi semana» vacía). Pendiente la opinión del auditor sobre V-6b, V-7 y V-8.

## Hecho
- 2026-12-29: tablas sin palabras ni montos partidos; «Añadir el primer plazo» al crear un expediente; enlace para crear el cliente (suite `ux`).

## Lo que este agente NO puede ver
Teléfonos reales, Safari, lectores de pantalla reales, personas reales usando la app.

## 30 de diciembre (mediodía): propuestas cerradas por la sesión principal
Las filas V-3, V-4, V-9 a V-12, P-1, C-1 a C-3 y D-1 a D-5 de la pizarra quedaron en «hecho», con pruebas en `agente/suites/pizarra.cjs`, `ux.cjs` y `tests/demand-analysis.test.ts`. Quedan para una persona: V-6 (feriados y recesos) y D-6 (excepciones en la oposición a alimentos). No las repitas: revisa la pizarra antes de proponer algo nuevo.
