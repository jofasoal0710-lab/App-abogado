#!/bin/bash
# Uso: servidor.sh <puerto> <smtp|nosmtp>   Arranca (o reinicia) la app ya compilada con el entorno de prueba.
W=/tmp/agente
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT=${1:-3100}; MODE=${2:-smtp}
set -a; . "$W/env.sh"; set +a
export APP_URL=http://localhost:$PORT
export MAINTENANCE_INTERVAL_MINUTES=0
if [ "$MODE" = "smtp" ]; then
  export SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_REQUIRE_TLS=false MAIL_FROM=despacho@ejemplo.test
fi
# Puerto 3102: la IA «Mejorar con IA» encendida contra una API SIMULADA que levanta la propia suite (nunca la real).
if [ "$MODE" = "ia" ]; then
  export ANTHROPIC_API_KEY=sk-prueba-simulada ANTHROPIC_API_URL=http://localhost:8444/v1/messages
fi
# El reconocimiento de texto (OCR) viene apagado en la app; las suites de documentos lo necesitan encendido.
export OCR_ENABLED=1
# El «servicio de empuje» de prueba usa un certificado propio: ambos servidores deben confiar en él.
export NODE_EXTRA_CA_CERTS="$W/push-fake/c.pem"
fuser -k "$PORT/tcp" >/dev/null 2>&1; sleep 1
cd "$ROOT"
nohup npx next start -p "$PORT" > "$W/logs/server-$PORT.log" 2>&1 &
for i in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$PORT/login" && echo "up $PORT ($MODE)" && exit 0; sleep 1; done
echo "NO arranca el puerto $PORT"; tail -20 "$W/logs/server-$PORT.log"; exit 1
