#!/bin/bash
# Corre la batería de pruebas de navegador. Uso: correr-suites.sh [suite ...]   (sin argumentos, todas)
# Cada suite que falla se repite una vez: si la segunda pasa, se anota como «intermitente» (no cuenta como error de la app).
# Resultado en /tmp/agente/out/resumen.txt (una línea por suite) y el detalle en /tmp/agente/out/<suite>.log
W=/tmp/agente
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
set -a; . "$W/env.sh"; set +a
export NODE_PATH="$(npm root -g 2>/dev/null):$ROOT/node_modules"
export CHROMIUM_PATH=${CHROMIUM_PATH:-$([ -x /opt/pw-browsers/chromium ] && echo /opt/pw-browsers/chromium)}
export START_CMD="bash $ROOT/agente/servidor.sh 3100 smtp"
export DATABASE_URL
OUT="$W/out"; mkdir -p "$OUT"
# ANADIR=1 conserva el resumen anterior (para continuar una batería interrumpida).
[ -n "${ANADIR:-}" ] || : > "$OUT/resumen.txt"
asegurar_pg() { pg_isready -q || { service postgresql start >/dev/null 2>&1; for i in $(seq 1 20); do pg_isready -q && break; sleep 1; done; }; }
asegurar_pg
pgrep -f smtp-sink.cjs >/dev/null || (nohup node "$ROOT/agente/suites/smtp-sink.cjs" 2525 "$W/sink-mail" > "$W/logs/sink.log" 2>&1 &)
pgrep -f fake-push.cjs >/dev/null || (nohup node "$ROOT/agente/suites/fake-push.cjs" 8443 > "$W/logs/push.log" 2>&1 &)
curl -s -o /dev/null http://localhost:3100/login || bash "$ROOT/agente/servidor.sh" 3100 smtp >/dev/null
curl -s -o /dev/null http://localhost:3101/login || bash "$ROOT/agente/servidor.sh" 3101 nosmtp >/dev/null

# nombre:modo (smtp = servidor 3100; nosmtp = servidor 3101). Las de «lote7» reinician el servidor, por eso va al final.
TODAS="ia-simulada ia-simulada:ia lote5 lote6 lote8 lote9 lote10 lote10b lote11:smtp lote11:nosmtp cobro2 lote12:smtp lote12:nosmtp lote13 lote13-dark lote15 lote15b lote16 mejoras4 smoke portal-resumen ux video2 video3 video4 video5 video6 video7 video8 video9 video10 video11 video12 video13 video14 nivel1 serie-acceso nulos codigo1 demanda pizarra lote14 lote7"
LISTA=${*:-$TODAS}

correr() { # $1 suite  $2 modo  $3 intento
  local base=http://localhost:3100; [ "$2" = "nosmtp" ] && base=http://localhost:3101
  # Modo «ia»: servidor del puerto 3102 con «Mejorar con IA» encendida contra una API simulada.
  if [ "$2" = "ia" ]; then
    base=http://localhost:3102
    # Siempre se reinicia: un servidor viejo de otra compilación o de otra base de datos rechazaría el inicio de sesión.
    bash "$ROOT/agente/servidor.sh" 3102 ia >/dev/null
    ( cd "$ROOT/agente/suites" && BASE_URL=$base IA_SIMULADA=1 timeout 1200 xvfb-run -a node "$1.cjs" ) > "$OUT/$1-$2.log" 2>&1
    return
  fi
  ( cd "$ROOT/agente/suites" && BASE_URL=$base timeout 1200 xvfb-run -a node "$1.cjs" ${2:+$2} ) > "$OUT/$1${2:+-$2}.log" 2>&1
}
# Suites del revisor de código (aparte de TODAS, para no chocar con los cambios de esa línea).
[ $# -eq 0 ] && LISTA="codigo1 $LISTA"
for item in $LISTA; do
  s=${item%%:*}; m=""; [ "$item" != "$s" ] && m=${item#*:}
  [ -f "$ROOT/agente/suites/$s.cjs" ] || { echo "$item: NO EXISTE" >> "$OUT/resumen.txt"; continue; }
  correr "$s" "$m"; rc=$?
  tot=$(grep -E "comprobaciones correctas" "$OUT/$s${m:+-$m}.log" | tail -1 | sed -E 's/^([0-9]+\/[0-9]+).*/\1/')
  if [ $rc -ne 0 ]; then
    cp "$OUT/$s${m:+-$m}.log" "$OUT/$s${m:+-$m}.intento1.log"
    correr "$s" "$m"; rc2=$?
    tot2=$(grep -E "comprobaciones correctas" "$OUT/$s${m:+-$m}.log" | tail -1 | sed -E 's/^([0-9]+\/[0-9]+).*/\1/')
    if [ $rc2 -eq 0 ]; then echo "$item: INTERMITENTE (1.º intento ${tot:-sin resultado}; 2.º $tot2)" >> "$OUT/resumen.txt"
    else echo "$item: FALLA ${tot2:-sin resultado} → $(grep -E '^FAIL' "$OUT/$s${m:+-$m}.log" | head -3 | cut -c1-160 | tr '\n' '|')" >> "$OUT/resumen.txt"; fi
  else
    echo "$item: OK $tot" >> "$OUT/resumen.txt"
  fi
  asegurar_pg
  # Si una suite dejó caído un servidor o un servicio de apoyo (p. ej. lote7), se vuelve a levantar.
  pgrep -f smtp-sink.cjs >/dev/null || (nohup node "$ROOT/agente/suites/smtp-sink.cjs" 2525 "$W/sink-mail" > "$W/logs/sink.log" 2>&1 &)
  pgrep -f fake-push.cjs >/dev/null || (nohup node "$ROOT/agente/suites/fake-push.cjs" 8443 > "$W/logs/push.log" 2>&1 &)
  curl -s -o /dev/null http://localhost:3100/login || bash "$ROOT/agente/servidor.sh" 3100 smtp >/dev/null
  curl -s -o /dev/null http://localhost:3101/login || bash "$ROOT/agente/servidor.sh" 3101 nosmtp >/dev/null
done
echo; cat "$OUT/resumen.txt"
