# Coordinación entre los cinco agentes

Los cinco agentes comparten la rama `agente/auditoria` y corren de noche, uno después de otro (nunca a la vez):

| Hora (Costa Rica) | Agente | Instrucciones | Qué mira |
|---|---|---|---|
| 23:23 | **Visual** (mejoras de diseño y de uso) | `INSTRUCCIONES-UX.md` | Cómo se ve y cuántos pasos cuesta cada tarea |
| 00:35 | **Probador funcional** | `INSTRUCCIONES-FUNCIONAL.md` | Cada función, de lo básico a lo complejo, con los tres roles |
| 01:47 | **Auditor** | `INSTRUCCIONES.md` | Errores, seguridad, cálculos y regresiones |
| 03:03 | **Revisor de código** | `INSTRUCCIONES-CODIGO.md` | Calidad, rendimiento, pruebas y mantenibilidad |
| 04:21 | **Especialista en derecho** | `INSTRUCCIONES-LEGAL.md` | Normativa, redacción de documentos, análisis de demandas, plazos y cálculos jurídicos |

Cada vuelta empieza leyendo lo que dejaron los otros tres; el siguiente día el ciclo se repite con lo decidido.
No se hablan directamente: se leen y escriben estos archivos.

| Archivo | Para qué |
|---|---|
| `PIZARRA.md` | Propuestas e ideas con su estado y la postura de cada agente |
| `DECISIONES.md` | Registro de lo decidido en conjunto (fecha, quién, motivo) |

## Estados de una propuesta
`propuesta` → `revisión` (la otra parte debe opinar) → `aprobada` (las dos partes de acuerdo) → `hecha` (con commit y prueba)
· `discrepancia` (no se ponen de acuerdo: la decide la persona) · `descartada` (con motivo).

## Reglas
- Una propuesta nueva la escribe quien la ve, con: **qué**, **por qué**, **a quién ayuda**, **riesgo**, **cómo se prueba**.
- La otra parte opina en su próxima vuelta: «de acuerdo», «de acuerdo con cambios: …» o «reparos: …» (siempre con razones).
- Se implementa solo lo `aprobada` por las dos partes. Lo `discrepancia` se explica con los argumentos de ambas.
- Cada agente decide sobre lo suyo: el auditor sobre **riesgo** (datos, permisos, cálculos), el probador sobre **si la función hace lo que
  promete**, el revisor de código sobre **simplicidad y mantenimiento**, el visual sobre **uso** (claridad, pasos, estética). Una
  propuesta aprobada necesita el «de acuerdo» de **todos los que se ven afectados** (como mínimo, quien la propone y el auditor).
  Si chocan, manda la seguridad de los datos; si no hay riesgo, manda la claridad para quien usa la app.
- La persona dueña del proyecto desempata y puede cambiar cualquier decisión.
