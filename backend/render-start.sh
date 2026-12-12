#!/bin/sh
# Starts the PawMap API on Render (see render.yaml): the migrations first, then the background worker and
# the API side by side in this one container. Render can't share a disk between two services and its free
# plan has no background workers, so the worker (email, imports, backups, statistics) runs here.
# Docker Compose and the other hosts in docs/DEPLOYMENT_GUIDE.md run them as separate services instead.
set -e

node dist/migrate.js

# If the worker stops, it starts again after 5 seconds. The API keeps running meanwhile.
(
  set +e
  while :; do
    node dist/worker.js
    echo "[render-start] The worker stopped (exit code $?). Starting it again in 5 seconds."
    sleep 5
  done
) &

exec node dist/server.js
