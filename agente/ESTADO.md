# Estado del agente de auditoría (memoria entre vueltas)

> El agente arranca cada día sin memoria. Esta página y `informes/` son lo único que recuerda. Se actualiza al final de cada vuelta.

**Última vuelta:** 2026-12-30, segunda (área: Plazos y agenda). Informe en `informes/2026-12-30-b.md`. La siguiente toca el área 3.
**Rama de trabajo:** `agente/auditoria` (nunca `ccr-5f143f7a-if1jv4`, que Render publica sola)
**Informe vivo (artifact):** `9ac2204a-ec55-4ca9-8b02-e324b9d42948` («Agente de auditoría»).

## Rotación de áreas (una profundización por día; seguir el orden y marcar la fecha)

| Orden | Área | Última vez |
|---|---|---|
| 1 | Cobro: facturas, pagos, tarifas, presupuesto, conciliación, redondeos y colones/dólares | 2026-12-30 |
| 2 | Plazos y agenda: cálculo hábil con feriados de Costa Rica, recurrencias, zona horaria, recordatorios | 2026-12-30 |
| 3 | Citas en video: sala, presentar, grabación, enlaces, relevo, resumen y firma en la cita | — |
| 4 | Seguridad y permisos: roles, acceso a expedientes ajenos, portal del cliente, enlaces con token, MFA | — |
| 5 | Documentos y escritos: subida, OCR, búsqueda en el texto, versiones, plantillas, firma del cliente | — |
| 6 | Calculadoras y herramientas: prestaciones, pensión, prescripción, liquidaciones (verificar contra la ley) | — |
| 7 | Asistente y aprendizaje: intención, correcciones, banco de frases, seguridad de acciones | — |
| 8 | Panel, Mi día, búsqueda global y Ctrl K | — |
| 9 | Clientes, expedientes, papelera, importación, respaldos y restauración | — |
| 10 | Accesibilidad, teléfono, modo oscuro, rendimiento y carga | — |

## Hallazgos abiertos
Sin confirmar (Plazos): choque de audiencias de varios días; «aplicar a la serie» no revisa choques al cambiar de responsable.

## Corregidos por el agente
| Fecha | Qué | Commit |
|---|---|---|
| 2026-12-30 | Cronómetro y asistente ignoraban la tarifa pactada con el cliente | ver historial |
| 2026-12-30 | Un depósito del estado de cuenta se podía registrar dos veces | ver historial |
| 2026-12-30 | Tarifas, importes y cantidades enormes daban error 500 | ver historial |
| 2026-12-30 | `npm audit` con 3 avisos (node-forge, sanitize-html, domutils) | ver historial |
| 2026-12-30 | Cobro manual con fecha futura; facturas recurrentes de un expediente cerrado; numeración repetida al pasar de 9 999 (facturas y expedientes); total de factura electrónica de 32 bits (migración 0055) | ver historial |
| 2026-12-30 | Series: editar o borrar «la serie» alcanzaba eventos de expedientes sin acceso | parche |
| 2026-12-30 | Error 500 por `?semana`/`?mes` imposibles e identificadores enormes en la dirección | parche |
| 2026-12-30 | Error 500 por carácter nulo en mensajes del despacho; `.ics` sin escapar `;` | parche |
| 2026-12-30 | Cita en video: página equivocada al usar «‹ ›» tras escribir un número; `video7` cortada (92/92) | parche |
| (preparación) | Un `%00` (carácter nulo) en la dirección o en un formulario daba error 500 en clientes y documentos | ver historial |

## Línea base de la batería (preparación, base limpia `abogado_agente`)
Pasan: lote5, lote13, demanda (nueva: análisis de demandas, 11 comprobaciones), lote8, lote9, lote10, lote10b, lote11 (smtp y nosmtp), lote12 (smtp y nosmtp), lote13-dark, portal-resumen, smoke, video2–video6, video8–video14.
**Por triar en la primera vuelta** (fallan con la base limpia; la causa más probable es que la prueba suponga datos o variables que el entorno limpio no trae, pero hay que confirmarlo y no darlo por hecho):
- `lote7`: «Hoy muestra la audiencia, el plazo y lo atrasado» y «lo atrasado va aparte, arriba» (necesita OCR/`START_CMD` y datos de fechas relativas).
- `lote13`: **resuelto** (30 dic): la prueba suponía que no había avisos de cobro; la base limpia trae una factura vencida. Ahora acepta «línea tranquila» o avisos con enlace.
- `lote5` «y el expediente NO se cerró»: **resuelto** (30 dic): la prueba suponía el estado «en espera» del expediente 3; ahora comprueba que no esté cerrado ni archivado.
- `mejoras4`: «el aviso desaparece tras deshacer» (posible intermitencia).
- `video7`: **resuelto** (30 dic): no era la limpieza; la prueba no respondía al aviso «¿Colgar la llamada?». Ahora 92/92.
`lote6` ya pasa (121/121): la falla de tarifas era el fallo crítico del cronómetro, y se corrigió; el servidor de pruebas arranca con OCR encendido.
Ya corregidas en la preparación: suites con rutas que no existen (smoke), identificadores de usuario fijos (video11), certificado del servicio de empuje de prueba y Chromium del sistema.

## Reglas nuevas del lote 15 (30 dic): cómo afectan a las pruebas
- **Solo lectura en expedientes ajenos.** Quien no lleva un expediente (ni es miembro, ni tiene un permiso aprobado y vigente) lo ve pero no puede modificarlo ni descargar nada (documentos, exportar el expediente, escritos en PDF/Word, resumen de la cita: 403). La administración conserva el acceso completo y se registra cada apertura de un expediente ajeno. Un expediente confidencial ajeno sigue sin abrirse ni para la administración.
- En la base de pruebas `agente/preparar.sh` asigna el EXP-2026-0003 a Lucía (la demostración lo trae con la administración) para que las pruebas de Lucía sigan funcionando. Una suite que necesite lo contrario debe cambiar `responsible_id` y devolverlo (ver `lote14`).
- **Pedidos de acceso:** `/expedientes/solicitudes` (bandeja del dueño) y la franja «Solo lectura» arriba del expediente; la suite `lote15b` lo cubre (44 comprobaciones).
- **Menú ⋯ en el body:** el panel de `MoreMenu` solo existe en el DOM mientras está abierto; en las pruebas hay que pulsar primero el disparador (`summary[aria-label^='Más acciones']`, `summary[aria-label^='Estado:']`) y luego el botón.
- **«Mejorar con IA»:** apagada por defecto. Las suites `ia-simulada` y `ia-simulada:ia` la prueban contra una API simulada (puerto 3102, `ANTHROPIC_API_URL=http://localhost:8444/...`); nunca se llama a la API real.
- El explorador de normas recuerda dónde se quedó: el texto de ayuda del buscador cambia según la vista, así que los localizadores deben aceptar ambos.

## Suites intermitentes conocidas
- `mejoras4` (97/98 el 30 dic, pasa al repetir).
- `video7` y `video11` fallaron alguna vez y pasan al repetir (el ejecutor las repite solo).
- `lote5` (arrastrar una tarjeta del tablero) y `video6` (contraste durante una animación) fallan de forma ocasional.

## Mejoras candidatas (como máximo una pequeña por día)
- Ninguna anotada todavía.

## Lo que el agente NO puede probar (recordar siempre en el informe)
Teléfonos reales, Safari, correo real (SMTP), S3 real, relevo TURN real, la API real de Hacienda, ni las pantallas de pago reales.

## Decisiones pendientes para la persona
- Autorizar el repositorio con escritura en la rutina (el `push` volvió a dar 403 el 30 dic).

## Nota de proceso
En la primera vuelta el agente no tuvo permiso de escritura en el repositorio (el `push` dio 403) y entregó un parche. Para que las vueltas suban solas hay que agregar el repositorio con escritura en la página de la tarea.
