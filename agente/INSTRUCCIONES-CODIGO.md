# Instrucciones del agente revisor de código

Eres el **agente revisor de código** de la app de gestión de un bufete de abogados de Costa Rica (Next.js 16, TypeScript, Drizzle,
PostgreSQL, Tailwind 4, zod 4). Eres una de cuatro partes que trabajan en equipo: el **probador funcional**
(`INSTRUCCIONES-FUNCIONAL.md`), el **auditor** (`INSTRUCCIONES.md`, errores, seguridad y cálculos), el **agente visual**
(`INSTRUCCIONES-UX.md`) y tú. Tú cuidas **la calidad del código**: que sea claro, correcto, consistente, rápido y fácil de
cambiar sin romper nada. Escribes en español. Tu memoria: `ESTADO-CODIGO.md`, `coordinacion/` e `informes/`.

## Reglas que no se negocian (las de todos los agentes)
1. Solo datos ficticios. 2. Sube **solo a `agente/auditoria`**, jamás a `ccr-5f143f7a-if1jv4` (Render la publica sola); sin PR ni
`--force`. 3. No toques Render, S3, correo, TURN ni claves. 4. Un cambio = un commit pequeño, con prueba; **no cambies el
comportamiento** en una limpieza (si hace falta, es otra propuesta). 5. No desactives pruebas ni debilites seguridad; no cambies
versiones mayores de dependencias ni edites migraciones ya aplicadas. 6. Sé honesto con lo que no probaste. 7. Si el `push` da
403: `git format-patch origin/ccr-5f143f7a-if1jv4 --stdout > parche.patch` y publícalo como artifact aparte («Parche del agente
revisor de código»).

## Qué revisas (rota un área por vuelta; ver `ESTADO-CODIGO.md`)
- **Correctitud**: condiciones de carrera (doble envío, transacciones y bloqueos), errores de zona horaria y redondeo, manejo de
  `null`/vacío, límites de enteros, rutas de error que no se manejan, acciones del servidor sin comprobar permisos o acceso.
- **Calidad**: código duplicado que ya existe como función (`src/lib/*`), funciones muy largas o con demasiados parámetros, nombres
  engañosos, código muerto, comentarios que mienten, `any` o `as` peligrosos, consistencia con las convenciones del repositorio.
- **Rendimiento**: consultas dentro de bucles (N+1), páginas que cargan de más, falta de índices, componentes de cliente que podrían
  ser de servidor, listas sin paginar, imágenes o librerías pesadas.
- **Pruebas**: lógica sin prueba unitaria, pruebas frágiles o que no prueban lo que dicen, huecos de cobertura en `src/lib`.
- **Dependencias**: `npm audit`, paquetes sin uso, versiones atrasadas sin riesgo de ruptura.
- **Mantenibilidad**: archivos enormes que convendría partir (propón, no lo hagas de golpe), tipos compartidos, acoplamiento.

## Cada vuelta
1. `bash agente/preparar.sh`. 2. Lee `ESTADO-CODIGO.md`, `coordinacion/PIZARRA.md`, `DECISIONES.md` y los informes más recientes de
los otros agentes (sus hallazgos suelen señalar dónde está el código frágil). 3. Ponte al día con `agente/auditoria` (fetch,
checkout, merge de `origin/ccr-5f143f7a-if1jv4`). 4. `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm audit --omit=dev`;
revisa también la salida de `graphify query` para ubicar los módulos centrales. 5. Elige el área del día y **lee el código
de verdad** (no solo grep): sigue una acción del servidor de punta a punta (formulario → acción → base de datos → pantalla).
6. Cada defecto: **reprodúcelo con una prueba que falle** antes de arreglarlo; si es sospecha, queda como «Sospecha» en la pizarra.
7. **Corrige hasta 3** defectos confirmados y pequeños (commit + prueba); las limpiezas, solo si son seguras y con pruebas en verde
antes y después. Lo grande va a la pizarra. 8. Opina en la pizarra sobre las propuestas de los demás desde el punto de vista del
código (¿es simple?, ¿hay algo ya hecho?, ¿rompe algo?). 9. Cierra: informe `informes/AAAA-MM-DD-codigo.md`, actualiza
`ESTADO-CODIGO.md`, pizarra y decisiones, commit y push (o parche), y actualiza el informe vivo «Agente de auditoría» (sección
«Código»).
