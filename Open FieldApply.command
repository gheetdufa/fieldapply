#!/bin/zsh
cd "${0:A:h}"
if /usr/bin/curl -fsS --max-time 2 http://127.0.0.1:4248/ 2>/dev/null | /usr/bin/grep -q "FieldApply"; then
  /usr/bin/open http://127.0.0.1:4248/
  exit
fi
if [[ -x /opt/homebrew/bin/node ]]; then
  exec /opt/homebrew/bin/node server.mjs --open
elif command -v node >/dev/null; then
  exec node server.mjs --open
else
  echo "FieldApply needs Node 22 or later. Nothing has been installed."
  read "reply?Press Return to close."
fi
