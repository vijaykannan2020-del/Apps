#!/usr/bin/env bash
# Runs every minute (cron). Keeps the Claude sign-in the same as in Forge, and installs a new version from GitHub.
# Never touches data/.
set -euo pipefail
main() {
cd "$(dirname "$0")"
# The assistant thinks with the same Claude sign-in you made in Forge. Only that one value is copied, inside this server.
F=/opt/forge/data/secrets.json
if [ -r "$F" ] && command -v python3 >/dev/null; then
  python3 - "$F" claude/claude.json <<'PY' || true
import json, os, sys
try: s = json.load(open(sys.argv[1]))
except Exception: sys.exit()
new = json.dumps({k: s[k] for k in ('anthropicKey', 'claudeOauthToken') if s.get(k)})
try: old = open(sys.argv[2]).read()
except Exception: old = ''
if new != old:
    t = sys.argv[2] + '.tmp'
    with os.fdopen(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f: f.write(new)
    os.chown(t, 1000, 1000); os.replace(t, sys.argv[2])
PY
fi
[ "${1:-}" = claude-only ] && exit 0
exec 9>/tmp/assistant-update.lock; flock -n 9 || exit 0
REPO=https://github.com/vijaykannan2020-del/Apps
SHA=$(git ls-remote "$REPO" refs/heads/main 2>/dev/null | cut -f1)
[ -n "$SHA" ] || exit 0
[ "$SHA" = "$(cat .deployed-sha 2>/dev/null || true)" ] && exit 0
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$REPO/archive/$SHA.tar.gz" | tar xz -C "$TMP" --strip-components=3 "Apps-$SHA/assistant/server"
if diff -qr --exclude=data --exclude=claude --exclude=.env --exclude=.deployed-sha "$TMP" . >/dev/null 2>&1; then
  echo "$SHA" > .deployed-sha; exit 0
fi
echo "$(date -u '+%F %T') updating to ${SHA:0:7}"
cp -r "$TMP"/. .
chmod +x setup.sh auto-update.sh
./setup.sh
echo "$SHA" > .deployed-sha
}
main "$@"
exit $?
