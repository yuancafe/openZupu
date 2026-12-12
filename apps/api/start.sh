#!/bin/sh
set -eu
# An isolated demonstration database can be bound without replacing DATABASE_URL.
if [ "${DEMO_MODE:-}" = "true" ] && [ -n "${DEMO_DATABASE_URL:-}" ]; then
  export DATABASE_URL="$DEMO_DATABASE_URL"
fi
(cd packages/database && ./node_modules/.bin/prisma db push --skip-generate)
if [ "${DEMO_MODE:-}" = "true" ]; then
  node apps/api/prisma-seed.cjs
fi
exec node apps/api/dist/main.js
