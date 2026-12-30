# Estado del agente revisor de código

**Última vuelta:** 2026-12-30 (área 1: acciones del servidor). Informe en `informes/2026-12-30-codigo.md`.
**Siguiente área:** 2 (dinero y cálculos).

## Rotación de áreas (una por vuelta)
| Orden | Área | Última vez |
|---|---|---|
| 1 | Acciones del servidor: permisos, validación, transacciones (`src/app/(app)/**/actions.ts`) | 2026-12-30 |
| 2 | Dinero y cálculos: `money.ts`, `invoices.ts`, `rates.ts`, calculadoras, redondeos | — |
| 3 | Fechas, zona horaria, días hábiles y feriados | — |
| 4 | Citas en video: señalización, grabación, presentación, limpieza | — |
| 5 | Consultas y rendimiento: N+1, índices, páginas pesadas | — |
| 6 | Asistente y aprendizaje (`assistant*.ts`) | — |
| 7 | Seguridad de entrada: subida de archivos, tokens, enlaces públicos | — |
| 8 | Componentes de cliente y estado; accesibilidad en el código | — |
| 9 | Pruebas: huecos en `src/lib`, pruebas frágiles | — |
| 10 | Dependencias y configuración (CI, Next, ESLint, tsconfig) | — |

## Hallazgos abiertos
- **C-1 (confirmado)**: dos registros de testimonio a la vez quedan los dos como primero (`notaria/actions.ts`, `addTestimonyAction`:
  el ordinal es «cuántos hay + 1», sin bloqueo ni índice único). Arreglo: bloquear la escritura (`for update`) y calcular dentro de
  la transacción. Se reproduce frenando la escritura con `lock table testimonies in exclusive mode` (ver `suites/codigo1.cjs`).
- **C-2 (sospecha)**: se puede cambiar el cliente de un expediente que ya tiene facturas; quedan a nombre del cliente anterior
  (`updateMatterAction`). Falta reproducir y decidir qué debe pasar.
- **C-3 (sospecha)**: pasar un expediente de «cerrado» a «archivado» reemplaza la fecha de cierre por la de hoy (`changeStatusAction`).
- **C-4 (menor)**: `new Date("2026-02-31T17:00")` no falla, corre la fecha a marzo (`tareas`, `escritos` y `herramientas` la
  aceptan por petición hecha a mano). Usar `isSaneISODate`.

## Sobre el parche del auditor (30 dic, sin subir)
Su corrección de permisos en series de la agenda no se vio en la primera lectura de `agenda/actions.ts`: al revisar acciones, mirar
también las escrituras **por lote** (series, «todos», «los siguientes»), no solo la comprobación de entrada.
`correr-suites.sh`: las suites de este agente se añaden con la línea aparte de antes del `for`, no en `TODAS`.

## Corregidos
| Fecha | Qué |
|---|---|
| 2026-12-30 | «Ya pagué» enviado dos veces a la vez creaba dos avisos |
| 2026-12-30 | Fechas que no existen (31 de febrero) daban error del servidor en cobros y datos del caso (misma validación en facturas, provisión, gastos, conciliación y asistente) |
| 2026-12-30 | Escrituras: la edición aceptaba folio final menor que el inicial; folio o número enorme daba error 500 |

## Deuda técnica conocida (para proponer, no para hacer de golpe)
- Archivos muy largos en `src/app/(app)/**` y `src/lib/assistant*.ts`.
- Las suites de navegador viven en `agente/suites/` con rutas absolutas a `/tmp/agente` (portables, pero sin tipos).

## 30 de diciembre (mediodía): propuestas cerradas por la sesión principal
Las filas V-3, V-4, V-9 a V-12, P-1, C-1 a C-3 y D-1 a D-5 de la pizarra quedaron en «hecho», con pruebas en `agente/suites/pizarra.cjs`, `ux.cjs` y `tests/demand-analysis.test.ts`. Quedan para una persona: V-6 (feriados y recesos) y D-6 (excepciones en la oposición a alimentos). No las repitas: revisa la pizarra antes de proponer algo nuevo.
