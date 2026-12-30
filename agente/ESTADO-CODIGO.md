# Estado del agente revisor de código

**Última vuelta:** ninguna todavía

## Rotación de áreas (una por vuelta)
| Orden | Área | Última vez |
|---|---|---|
| 1 | Acciones del servidor: permisos, validación, transacciones (`src/app/(app)/**/actions.ts`) | — |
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
(ninguno)

## Deuda técnica conocida (para proponer, no para hacer de golpe)
- Archivos muy largos en `src/app/(app)/**` y `src/lib/assistant*.ts`.
- Las suites de navegador viven en `agente/suites/` con rutas absolutas a `/tmp/agente` (portables, pero sin tipos).
