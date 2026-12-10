#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js 18 or newer is required: https://nodejs.org/' >&2
  exit 1
fi
NEKSUS_OPEN_BROWSER=1 node run-local.cjs
