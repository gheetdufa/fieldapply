#!/bin/zsh
# Double-click to start FieldApply and open it in your browser.
cd "${0:A:h}"
NODE=""
for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$(command -v node)"; do
  # An older Node can come first on this list, so take the first one that is new enough.
  [[ -x "$candidate" && "$("$candidate" -p 'parseInt(process.versions.node)' 2>/dev/null)" == <22-> ]] && NODE="$candidate" && break
done
if [[ -z "$NODE" ]]; then
  echo "FieldApply needs Node 22 or later, and this Mac doesn't have it yet."
  echo
  echo "  1. Download the LTS installer from https://nodejs.org"
  echo "  2. Run it, then double-click this file again."
  echo
  echo "Nothing has been installed or changed."
  read "reply?Press Return to close."
  exit 1
fi
exec "$NODE" bin/fieldapply.mjs start
