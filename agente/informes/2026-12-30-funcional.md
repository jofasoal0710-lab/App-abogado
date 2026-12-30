# Vuelta del 2026-12-30 — probador funcional

**Nivel probado:** 1 (básico)   **Versión de partida:** `c7a9d0d`   **Rama:** `agente/auditoria`

## Resumen
Se probó el nivel 1 con administrador, abogada (Lucía) y asistente (Marcos). La verificación en dos pasos, que no tenía
prueba de navegador, mostró 3 fallos: los 3 reproducidos y corregidos. El resto no mostró fallos.

## Red de seguridad
| Comprobación | Resultado |
|---|---|
| Tipos | sin errores |
| ESLint | 0 errores, 6 avisos |
| Unitarias | 6 587 pasan |
| `npm audit` | no se corrió en esta vuelta |

## Batería de navegador (nivel 1)
smoke 57/57 · lote9 36/36 · lote12 smtp 98/98 · lote12 nosmtp 98/98 · lote13 60/60 · lote13-dark 36/36 ·
portal-resumen 20/20 · **nivel1 (nueva) 86/86**. Sin intermitentes.

## Hallazgos (confirmados y corregidos)
| # | Gravedad | Qué pasaba | Commit |
|---|---|---|---|
| 1 | Medio | El código de recuperación lleva letras, pero el campo abría teclado numérico: desde un teléfono no se podía escribir. | `922a5f0` |
| 2 | Bajo | Al activar, un código escrito «123 456» se cortaba a «123 45» y se rechazaba. | `53b6feb` |
| 3 | Bajo | Tras demasiados códigos incorrectos se volvía al inicio de sesión sin ningún aviso. | `fe8e881` |

El 1 se comprobó por el atributo del campo (`inputmode="numeric"`), no en un teléfono real.

## Qué se probó sin hallar fallos
Entrar y salir, contraseña equivocada, bloqueo tras 5 fallos, sesión caducada o cerrada (incluida una cookie copiada),
`?next=` externo, contraseña provisional y su caducidad, cambio de contraseña, cerrar otras sesiones, restablecer el
segundo factor desde Equipo, buscador (con `%`, `_`, `\`, `%00`, textos largos), enlaces del menú por rol, teléfono a
360 px sin desbordes ni errores de consola, `/api/health`.

## Lo que NO se probó
Teléfonos reales, Safari, apps de autenticación reales (los códigos se calcularon en la prueba), Turnstile real,
correo real. Pantalla por pantalla del panel y «Mi día» se cubrió con las suites existentes, no a mano.

## Entrega
El `push` a `agente/auditoria` dio 403 (el repositorio no está autorizado para escribir en la sesión). Los commits van en
el artifact privado «Parche del agente probador»; se aplican con `git am parche.patch` sobre `c7a9d0d`.
