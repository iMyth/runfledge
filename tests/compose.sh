#!/bin/sh
set -eu
project="runfledge-ci-$$"
compose() { docker compose -p "$project" "$@"; }
trap 'compose down --volumes' EXIT
compose up -d --wait db
compose build app
compose run --rm --no-deps -e RUNFLEDGE_DISPOSABLE=1 -v "$PWD/tests:/app/tests:ro" app node --test tests/integration.ts
compose up -d --wait app
curl -fsS http://127.0.0.1:4180/api/health
curl -fsS http://127.0.0.1:4180/ | grep -q RunFledge
