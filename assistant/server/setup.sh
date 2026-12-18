#!/usr/bin/env bash
# Inbox assistant setup: safe to run again any time (auto-update.sh runs it after each update).
# Lives in /opt/assistant on the same server as My Inbox.
set -euo pipefail
main() {
cd "$(dirname "$0")"
log() { echo "$(date -u '+%F %T') $*"; }
command -v docker >/dev/null || { log "Docker is missing: install My Inbox first"; exit 1; }
CADDY=$(docker ps -q --filter label=com.docker.compose.service=caddy | awk 'NR==1')
[ -n "$CADDY" ] || { log "My Inbox Caddy is not running"; exit 1; }
NET=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$CADDY" | awk '{print $1}')
printf 'INBOX_NET=%s\nAGENTS_REFRESH=%s\n' "$NET" "$(date -u +%G%V)" > .env
mkdir -p data claude whisper-models; chmod 700 data claude; chown 1000:1000 data claude whisper-models
./auto-update.sh claude-only || true
docker compose --env-file .env up -d --build --remove-orphans
echo "* * * * * root $PWD/auto-update.sh >> /var/log/assistant-update.log 2>&1" > /etc/cron.d/assistant-auto
echo "40 5 * * 1 root $PWD/setup.sh >> /var/log/assistant-update.log 2>&1" > /etc/cron.d/assistant-weekly
chmod 644 /etc/cron.d/assistant-auto /etc/cron.d/assistant-weekly
log "Inbox assistant running"
}
main "$@"
