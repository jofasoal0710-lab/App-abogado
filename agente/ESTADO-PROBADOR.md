# Estado del agente probador funcional

**Última vuelta:** 2026-12-30 (nivel 1). **Siguiente:** nivel 2.
**Rotación de niveles del catálogo:** 1 → 2 → 3 → 4 → 5 → 6 → 7 (los niveles 1–2 se repiten cada 3 días)

| Nivel | Última vez | Resultado |
|---|---|---|
| 1 Básico | 2026-12-30 | 3 fallos en la verificación en dos pasos, corregidos; suite `nivel1` 86/86; smoke, lote9, lote12, lote13 y portal-resumen en verde |
| 2 Registros | — | — |
| 3 Plazos y agenda | — | — |
| 4 Documentos y legal | — | — |
| 5 Cobro y dinero | — | — |
| 6 Cliente externo | — | — |
| 7 Complejo | — | — |

## Funciones del catálogo sin prueba (—) por cubrir
Contestar demanda (solo hay prueba básica: falta generar el escrito, excepciones y prueba) · Base de conocimiento · Fondos del cliente · Reportes y rentabilidad · Notaría ·
Bitácora de cambios · Exportar expediente (ZIP).

## Hallazgos abiertos
- (Bajo, sin corregir) Si pasan más de 5 minutos en «Verificación en dos pasos», la app vuelve al inicio de sesión sin decir por qué (visto en el código, no reproducido).

## Notas para la próxima vuelta
- No hay herramienta `add_repo` en esta sesión: el repositorio se clonó directamente con `git clone`.
- `nivel1.cjs` borra sesiones, contadores de intentos y segundos factores de la base de prueba: no correrla a la vez que otra suite.
