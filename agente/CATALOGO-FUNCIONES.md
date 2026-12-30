# Catálogo de funciones de la app (de lo más básico a lo más complejo)

Lista viva que usa el **agente probador** para no dejar nada sin probar. Cada función tiene un nivel y una columna de cobertura.
Al probar algo, anota la fecha y el resultado en `ESTADO-PROBADOR.md`; lo que no tenga prueba automática, propón crearla.
Cobertura: **A** = prueba automática (suite de `agente/suites/`), **M** = probada a mano/por el robot, **—** = sin probar.

## Nivel 1 · Básico (si esto falla, la app no se puede usar)
| Función | Ruta | Roles | Cobertura |
|---|---|---|---|
| Entrar y salir; contraseña equivocada; sesión caducada | /login, /cambiar-contrasena | todos | A (smoke, nivel1) |
| Verificación en dos pasos | /login/verificacion, /cuenta | todos | A (nivel1) |
| Menú, buscador (Ctrl K) y atajos | todas | todos | A (lote12/13) |
| Panel de inicio y «Mi día» (Hoy, semana, pendientes, tareas, horas) | /, /hoy, /semana, /pendientes, /tareas, /horas | todos | A (lote13) |
| Ayuda de cada pantalla | /ayuda | todos | A (lote9) |
| Modo oscuro, paleta, densidad | /cuenta | todos | A (lote13-dark) |
| Salud de la app | /api/health, /seguridad/salud | admin | A (lote12) |

## Nivel 2 · Registros (crear, ver, editar, borrar, recuperar)
| Función | Ruta | Roles | Cobertura |
|---|---|---|---|
| Clientes: alta, edición, importar CSV, estado de cuenta | /clientes/* | admin, abogada | A (lote10b/lote5) |
| Expedientes: alta, edición, estado, etapa, tablero, tarjetas, cierre con lista de control | /expedientes/* | admin, abogada, asistente | A (lote5/13) |
| Papelera y «Deshacer» | /papelera | admin, abogada | A (mejoras4) |
| Etiquetas | /equipo/etiquetas | admin | A (lote6) |
| Notas del expediente con @menciones | /expedientes/[id] | todos | A (lote5) |
| Tareas y tablero de pendientes | /tareas, /pendientes | todos | A (lote5/13) |
| Equipo y permisos por rol | /equipo | admin | A (lote9) |

## Nivel 3 · Plazos, agenda y notificaciones
| Función | Ruta | Roles | Cobertura |
|---|---|---|---|
| Control de plazos (mes/semana/audiencias), calendario del equipo | /agenda/* | todos | A (lote5) |
| Crear/editar/borrar evento, series recurrentes, «aplicar a los siguientes» | /agenda/nuevo, /agenda/[id]/editar | todos | A (lote6) |
| Plazos desde una notificación (días hábiles + feriados de Costa Rica) | /expedientes/[id]/notificacion | abogada | A (lote5) |
| Hoja de audiencia | /agenda/[id]/hoja | abogada | A (lote7) |
| Suscripción al calendario y archivo .ics | /api/agenda/feed, /api/agenda/[id]/ics | todos | A (lote5) |
| Recordatorios por correo y avisos al teléfono | /recordatorios, /api/push | todos | A (lote12) |

## Nivel 4 · Documentos, escritos y consulta legal
| Función | Ruta | Roles | Cobertura |
|---|---|---|---|
| Subir, ver, descargar, buscar dentro del texto (OCR) | /documentos/* | todos | A (lote6/7/10) |
| Escritos desde plantilla con datos del expediente, versiones, PDF/Word | /formularios, /escritos/* | abogada | A (lote5/10) |
| Normativa: buscar, leer, carrito de normas y citar | /normativa/* | todos | A (lote9) |
| Herramientas: 9 calculadoras, favoritas, guardar el resultado, crear plazo | /herramientas | todos | A (lote8) |
| Contestar demanda (análisis de la demanda) | /expedientes/[id]/contestar | abogada | A (demanda, básica) |
| Base de conocimiento | /conocimiento/* | todos | — |
| Asistente (chat) y su aprendizaje | /asistente/aprendizaje | todos | A (lote9) |

## Nivel 5 · Cobro y dinero
| Función | Ruta | Roles | Cobertura |
|---|---|---|---|
| Registrar horas (a mano, cronómetro, dictado, asistente) | /horas | todos | A (lote6/video11) |
| Tarifas: abogado, cliente, expediente, tarifario | /tarifario/*, /equipo | admin | A (lote6) |
| Factura: borrador → emitida → cobros → anulación/rectificativa | /facturas/* | admin | A (cobro2/lote5) |
| Facturas recurrentes, presupuesto por expediente | /facturas/recurrentes | admin | A (cobro2/lote6) |
| Conciliar con el estado de cuenta del banco | /facturas/conciliar | admin | A (lote12) |
| Fondos del cliente (provisión) | /expedientes/[id]/provision/[mov] | admin | — |
| Factura electrónica (Hacienda, XML, estados) | /facturas/electronica, /api/hacienda | admin | A (simulador) |
| Reportes y rentabilidad | /reportes/* | admin | — |

## Nivel 6 · Cliente externo (sin sesión)
| Función | Ruta | Roles | Cobertura |
|---|---|---|---|
| Portal del cliente (documentos, facturas, mensajes, pago) | /portal/* | cliente | A (portal-resumen/lote5) |
| Solicitud pública y bandeja de solicitudes | /solicitud, /solicitudes/* | público/admin | A (lote8) |
| Firma del cliente (enlace) | /firmar/* | cliente | A (lote5) |
| Opinión al cerrar el expediente | /opinion | cliente | A (lote12) |

## Nivel 7 · Complejo (varias piezas a la vez)
| Función | Ruta | Cobertura |
|---|---|---|
| Cita en video: agendar, invitar, sala de espera, entrar, presentar documento/expediente, grabar, firmar dentro de la cita | /expedientes/[id]/video, /video/[id], /cita/* | A (video2–14) |
| Resumen de la cita en PDF y por correo, horas y próxima cita | /api/resumen-cita/[id] | A (lote11) |
| Notaría: escrituras, índice, testimonios, perfil | /notaria/* | — |
| Respaldos, verificación y restauración | /seguridad/respaldos | A (lote11) |
| Bitácora de cambios y seguridad | /seguridad/cambios | — |
| Importación masiva, exportar expediente completo (ZIP) | /api/expedientes/[id]/exportar | — |

## Cómo se prueba cada nivel
1. **Camino feliz** con datos normales.  2. **Vacío** (sin datos), **límites** (muy largo, 0, negativo, fechas absurdas, `%00`).
3. **Permisos**: lo que cada rol puede y no puede ver o hacer; un expediente ajeno no debe abrirse.  4. **Teléfono** y modo oscuro.
5. **Repetir/volver atrás**: doble clic, recargar, botón «atrás», dos pestañas.  6. **Errores**: qué dice la pantalla cuando algo falla.
