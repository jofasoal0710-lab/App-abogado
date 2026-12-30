#!/bin/bash
# Deja listo todo lo que necesita el agente de auditoría: base de datos limpia con datos de demostración,
# la app compilada y los servidores de prueba arriba. Es seguro repetirlo: cada vez parte de una base nueva.
# Usa SOLO datos ficticios y nunca la API real de Hacienda.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W=/tmp/agente
DB=abogado_agente
mkdir -p "$W"/{storage,logs,out,ocr,mej4files,push-fake,sink-mail}
cd "$ROOT"

echo "== Dependencias"
if [ ! -d node_modules ] || [ ! -f node_modules/.package-lock.json ]; then npm ci --no-audit --no-fund 2>&1 | tail -2; fi
# Playwright (navegador) y axe: vienen con el repositorio (devDependencies). Se usa el Chromium del sistema si existe.
if [ -x /opt/pw-browsers/chromium ]; then export CHROMIUM_PATH=/opt/pw-browsers/chromium; fi

echo "== PostgreSQL"
service postgresql start >/dev/null 2>&1 || true
for i in $(seq 1 30); do pg_isready -q && break; sleep 1; done
pg_isready -q || { echo "PostgreSQL no arranca"; exit 1; }
as_pg() { if [ "$(id -u)" = "0" ]; then su postgres -c "$1"; else sudo -u postgres bash -c "$1"; fi; }
as_pg "psql -Atc \"select 1 from pg_roles where rolname='abogado'\"" | grep -q 1 || as_pg "psql -c \"create role abogado login superuser password 'abogado'\""
as_pg "psql -Atc \"drop database if exists $DB with (force)\"" >/dev/null
as_pg "psql -c \"create database $DB owner abogado\"" >/dev/null

echo "== Entorno de prueba"
node -e '
const c=require("crypto"); const {publicKey,privateKey}=c.generateKeyPairSync("ec",{namedCurve:"P-256"});
const pub=publicKey.export({type:"spki",format:"der"}).subarray(-65).toString("base64url");
const priv=privateKey.export({format:"jwk"}).d;
console.log(`export VAPID_PUBLIC_KEY=${pub}\nexport VAPID_PRIVATE_KEY=${priv}`);' > "$W/vapid.sh"
cat > "$W/env.sh" <<ENV
export DATABASE_URL=postgres://abogado:abogado@localhost:5432/$DB
export AUTH_SECRET=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40)aaaaaaaa
export UPLOAD_DIR=$W/storage
export FIRM_NAME="Despacho Ejemplo Solano & Quesada"
export APP_TIMEZONE=America/Costa_Rica
export TZ=America/Costa_Rica
export APP_URL=http://localhost:3100
export HACIENDA_BASE_URL=http://127.0.0.1:4600
export VAPID_SUBJECT=mailto:prueba@example.com
export SEED_ADMIN_PASSWORD=Admin-bufete-2026
export SEED_DEMO_PASSWORD=demo-bufete-2026
export CRON_SECRET=abcdefghijklmnopqrstuvwxyz123456
export OCR_PNG=$W/ocr/foto.png
export OCR_PDF=$W/ocr/escaneado2.pdf
ENV
cat "$W/vapid.sh" >> "$W/env.sh"
# Archivos de prueba (ficticios) que usan las suites
cp -f "$ROOT"/agente/fixtures/ocr/* "$W/ocr/"
cp -f "$ROOT"/agente/fixtures/archivos/* "$W/mej4files/"
cp -f "$ROOT/agente/fixtures/firma-ejemplo.png" "$W/firma-ejemplo.png"
printf 'MZ\x90\x00 ejecutable de mentira para probar que se rechaza' > "$W/mej4files/malo.exe"
# Certificado propio para el «servicio de empuje» falso
if [ ! -f "$W/push-fake/c.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$W/push-fake/k.pem" -out "$W/push-fake/c.pem" -days 30 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" >/dev/null 2>&1
fi
# shellcheck disable=SC1091
set -a; . "$W/env.sh"; set +a

echo "== Base de datos con datos de demostración"
npm run db:migrate 2>&1 | tail -1
npm run db:seed -- --demo 2>&1 | tail -1
# Desde el lote 15 quien no lleva un expediente solo puede verlo. Las pruebas de Lucía sobre el EXP-2026-0003 (que la demostración asigna a la administración) suponen que lo lleva ella: se le asigna aquí, para probar las demás funciones. El comportamiento de solo lectura lo prueba lote15b.
psql "$DATABASE_URL" -Atc "update matters set responsible_id = (select id from users where email='lucia@bufete.local') where number='EXP-2026-0003'" >/dev/null
psql "$DATABASE_URL" -Atc "update users set tours_seen = array['bienvenida'] where email in ('admin@bufete.local','lucia@bufete.local','marcos@bufete.local')" >/dev/null

echo "== Compilar"
npm run build 2>&1 | grep -E "rror|Compiled" | head -3

echo "== Servicios de apoyo y servidores"
pkill -f smtp-sink.cjs 2>/dev/null || true; pkill -f fake-push.cjs 2>/dev/null || true
(nohup node "$ROOT/agente/suites/smtp-sink.cjs" 2525 "$W/sink-mail" > "$W/logs/sink.log" 2>&1 &)
(nohup node "$ROOT/agente/suites/fake-push.cjs" 8443 > "$W/logs/push.log" 2>&1 &)
bash "$ROOT/agente/servidor.sh" 3100 smtp
bash "$ROOT/agente/servidor.sh" 3101 nosmtp
echo "Listo. Servidores: http://localhost:3100 (con correo de prueba) y http://localhost:3101 (sin correo)."
echo "Credenciales de prueba: admin@bufete.local / Admin-bufete-2026 · lucia@bufete.local y marcos@bufete.local / demo-bufete-2026"
