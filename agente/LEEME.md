# Agente de auditoría continua

Carpeta con todo lo que usa el agente que revisa la app cada día. Los datos son **siempre ficticios**.

| Archivo | Para qué |
|---|---|
| `INSTRUCCIONES.md` | Lo que el agente debe hacer en cada vuelta y las reglas que no puede romper |
| `ESTADO.md` | Su memoria: rotación de áreas, hallazgos abiertos, suites intermitentes |
| `INSTRUCCIONES-UX.md` / `ESTADO-UX.md` | El agente visual (diseño y uso) y su memoria |
| `INSTRUCCIONES-FUNCIONAL.md` / `ESTADO-PROBADOR.md` / `CATALOGO-FUNCIONES.md` | El agente probador funcional, su memoria y el catálogo de todas las funciones |
| `INSTRUCCIONES-CODIGO.md` / `ESTADO-CODIGO.md` | El agente revisor de código y su memoria |
| `INSTRUCCIONES-LEGAL.md` / `ESTADO-LEGAL.md` | El agente especialista en derecho (normativa, documentos, demandas, plazos) y su memoria |
| `coordinacion/` | Pizarra y decisiones compartidas entre los dos agentes |
| `informes/` | Un informe por vuelta (`AAAA-MM-DD.md`) |
| `preparar.sh` | Deja listo el entorno: base `abogado_agente` limpia con datos de demostración, app compilada, servidores en 3100 (con correo de prueba) y 3101 (sin correo) |
| `servidor.sh` | Arranca o reinicia uno de esos servidores |
| `correr-suites.sh` | Corre las 30 suites de navegador; repite una vez las que fallan para distinguir fallos reales de intermitentes |
| `suites/` | Las pruebas de navegador (Playwright) y `robot.cjs`, el robot que actúa como un usuario |
| `fixtures/` | Archivos de ejemplo (PDF, imagen) que usan las pruebas |

## Uso manual

```bash
bash agente/preparar.sh                 # 1–2 minutos
bash agente/correr-suites.sh            # todas (≈ 40 min) o: bash agente/correr-suites.sh lote13 video2
set -a; . /tmp/agente/env.sh; set +a
export CHROMIUM_PATH=/opt/pw-browsers/chromium NODE_PATH="$PWD/node_modules" BASE_URL=http://localhost:3100
(cd agente/suites && xvfb-run -a node robot.cjs 15)    # robot usuario, 15 minutos
```

Resultados en `/tmp/agente/out/` (`resumen.txt`, un `.log` por suite, `robot.jsonl`).
Requisitos: PostgreSQL 16, Node 22, Chromium (el del sistema o `npx playwright install chromium`), `xvfb-run`.
