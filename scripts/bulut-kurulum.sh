#!/bin/bash
# Claude Code bulut oturumu açılırken çalışır (.claude/settings.json → SessionStart):
# bağımlılıkları kurar ve Playwright'a bulut görüntüsündeki Chrome'u gösterir. Yerelde hiçbir şey yapmaz.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0

if [ -n "$CLAUDE_ENV_FILE" ] && [ -z "$PW_CHROMIUM_PATH" ] && [ -x "${CHROME_PATH:-}" ]; then
  echo "export PW_CHROMIUM_PATH=$CHROME_PATH" >> "$CLAUDE_ENV_FILE"
fi

stamp=node_modules/.bulut-kurulum.sha256
if ! sha256sum --check --status "$stamp" 2>/dev/null; then
  rm -f "$stamp"
  corepack enable >/dev/null 2>&1 || true
  if pnpm install --frozen-lockfile >/tmp/bulut-kurulum.log 2>&1; then
    sha256sum scripts/bulut-kurulum.sh pnpm-lock.yaml package.json apps/*/package.json packages/*/package.json \
      > "$stamp" 2>/dev/null || rm -f "$stamp"
  else
    echo "Bağımlılık kurulumu başarısız; ayrıntı /tmp/bulut-kurulum.log içinde. 'pnpm install --frozen-lockfile' ile yeniden dene."
  fi
fi
exit 0
