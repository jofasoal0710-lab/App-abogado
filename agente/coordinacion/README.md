# Coordinación entre el agente auditor y el agente de mejoras

Los dos agentes comparten la rama `agente/auditoria` y corren de noche en turnos distintos (mejoras primero, auditor después).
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
- El auditor decide sobre **riesgo** (datos, permisos, cálculos, regresiones); el agente de mejoras sobre **uso** (claridad,
  pasos, estética). Si chocan, manda la seguridad de los datos; si no hay riesgo, manda la claridad para quien usa la app.
- La persona dueña del proyecto desempata y puede cambiar cualquier decisión.
