#!/usr/bin/env bash
# Test de sécurité dynamique (OWASP ZAP) contre un environnement LOCAL de test, jamais une production :
#  1. analyse active de l'API décrite par OpenAPI, connectée avec un compte apprenant ;
#  2. exploration passive du site.
# Prérequis : pile Docker démarrée, de préférence sur une copie de la base (docs/reports/SECURITY.md).
# Usage : bash tests/security/zap.sh <dossier_de_sortie>
set -euo pipefail
export MSYS_NO_PATHCONV=1
OUT="${1:?dossier de sortie}"
IMAGE=zaproxy/zap-stable:latest
API=http://localhost:4000/api/v1
ORIGIN=http://localhost:3000
hostpath() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
JAR="$(hostpath "$(mktemp)")"
EMAIL="zap-$(date +%s)@e2e.itcamp.test"
PASSWORD="essai-$(openssl rand -hex 12)"
mkdir -p "$OUT"

post() { curl -fsS -b "$JAR" -c "$JAR" -H "Origin: $ORIGIN" -H 'Content-Type: application/json' -d "$2" "$API$1"; }
post /auth/register "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"displayName\":\"Essai\"}" >/dev/null
for _ in $(seq 50); do
  ID="$(curl -fsS "http://localhost:8025/api/v1/search?query=to:$EMAIL" | grep -oE '"ID":"[^"]+"' | head -1 | cut -d'"' -f4)" || true
  [ -n "${ID:-}" ] && break
  sleep 0.2
done
TOKEN="$(curl -fsS "http://localhost:8025/api/v1/message/$ID" | grep -oE 'token=[A-Za-z0-9_-]{43}' | head -1 | cut -d= -f2)"
post /auth/verify-email "{\"token\":\"$TOKEN\"}" >/dev/null
post /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" >/dev/null
cookie() { awk -v n="$1" '$6 == n { print $7 }' "$JAR"; }

# La session doit survivre à l'analyse : les routes qui la ferment sont retirées de la description OpenAPI.
curl -fsS "${API%/v1}/docs/openapi.json" | node -e '
  const spec = JSON.parse(require("fs").readFileSync(0, "utf8"));
  for (const path of Object.keys(spec.paths)) {
    if (/\/auth\/(logout|sessions|password|mfa)/.test(path)) delete spec.paths[path];
  }
  spec.servers = [{ url: "http://api:4000" }];
  process.stdout.write(JSON.stringify(spec));
' >"$OUT/openapi.json"
replace() { echo "-config replacer.full_list($1).description=r$1 -config replacer.full_list($1).enabled=true -config replacer.full_list($1).matchtype=REQ_HEADER -config replacer.full_list($1).matchstr=$2 -config replacer.full_list($1).regex=false -config replacer.full_list($1).replacement=$3"; }
CONFIG="$(replace 0 Cookie "itc_sid=$(cookie itc_sid);itc_csrf=$(cookie itc_csrf)") $(replace 1 X-CSRF-Token "$(cookie itc_csrf)") $(replace 2 Origin "$ORIGIN")"

# Code de retour 0 : rien ; 1 : au moins un échec ; 2 : avertissements seulement.
docker run --rm --user root --network itcamp_backend -v "$(hostpath "$OUT"):/zap/wrk" "$IMAGE" \
  zap-api-scan.py -t openapi.json -f openapi \
  -r api.html -J api.json -T 25 -z "$CONFIG" | tee "$OUT/api.txt" | grep -E '^(WARN|FAIL)|URLs' || true
docker run --rm --user root --network itcamp_frontend -v "$(hostpath "$OUT"):/zap/wrk" "$IMAGE" \
  zap-baseline.py -t http://web:3000/fr -m 3 -r web.html -J web.json | tee "$OUT/web.txt" | grep -E '^(WARN|FAIL)|URLs' || true

# La session était-elle encore valide à la fin ? Sinon l'analyse n'a vu que des 401.
curl -fsS -b "$JAR" "$API/auth/me" >/dev/null && echo 'Session encore valide en fin d’analyse.'
rm -f "$JAR"
