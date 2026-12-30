# Estado del agente especialista en derecho

**Última vuelta:** 2026-12-30 (área 1: análisis de demandas). Próxima: área 2 (contestación: excepciones y respuestas), empezando por D-1.

## Rotación de áreas (una por vuelta)
| Orden | Área | Última vez |
|---|---|---|
| 1 | Análisis de demandas: tipo de proceso, plazo para contestar, partes, cuantía, hechos, pretensiones | 2026-12-30 |
| 2 | Contestación de demanda: excepciones previas y de fondo, respuesta hecho por hecho | — |
| 3 | Normativa: carga, parseo de artículos, buscador, rangos y citas | — |
| 4 | Plazos procesales: días hábiles, feriados, cierre colectivo, notificación | — |
| 5 | Prescripciones y caducidades (civil, mercantil, laboral, penal, tributaria, amparo) | — |
| 6 | Escritos y poderes: requisitos de forma, normas citadas, campos y concordancia | — |
| 7 | Contratos y cartas (honorarios, arrendamiento, cierre): cláusulas y normas | — |
| 8 | Laboral: liquidación (preaviso, cesantía, vacaciones, aguinaldo), salarios mínimos | — |
| 9 | Familia: pensión alimentaria, convenios, unión de hecho | — |
| 10 | Notaría: escrituras, testimonios, índice | — |
| 11 | Modelos que faltan por área y mejoras que serían de uso diario | — |

## Fuentes permitidas desde esta red
`sinalevi.go.cr` (leyes y reglamentos vigentes), `pgrweb.go.cr` (Procuraduría, normativa y dictámenes), `www.tse.go.cr`. Lo demás, no accesible.

## Hallazgos abiertos
D-1 (Alto, contencioso), D-2, D-3, D-4, D-5, V-3, V-4. Detalle en `coordinacion/PIZARRA.md`.

## «Verificar» (dudas que debe confirmar una persona)
D-6 (excepciones en la oposición de alimentos), V-6 (feriados y recesos).

## Verificado en el texto cargado (SINALEVI) el 2026-12-30
CPC 35.1, 37, 102.1, 103.2, 110-112 · CT 437, 440, 497-500, 504, 506 · CPF 221, 223, 224, 269-273 · CPCA 63-67.

## Notas
- `bash agente/correr-suites.sh demanda` (no está en la batería por defecto). Tras recompilar, reiniciar `agente/servidor.sh 3100 smtp`.
- El texto pegado en la pantalla necesita 40 palabras o más.

## 30 de diciembre (mediodía): propuestas cerradas por la sesión principal
Las filas V-3, V-4, V-9 a V-12, P-1, C-1 a C-3 y D-1 a D-5 de la pizarra quedaron en «hecho», con pruebas en `agente/suites/pizarra.cjs`, `ux.cjs` y `tests/demand-analysis.test.ts`. Quedan para una persona: V-6 (feriados y recesos) y D-6 (excepciones en la oposición a alimentos). No las repitas: revisa la pizarra antes de proponer algo nuevo.
