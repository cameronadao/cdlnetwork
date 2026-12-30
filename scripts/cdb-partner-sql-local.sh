#!/usr/bin/env bash
# Disposable SQL-only verification. Never connects to an existing PostgreSQL server.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v docker >/dev/null || { echo 'Docker not found. The Node sandbox remains usable without Docker.'; exit 2; }
host="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}"
case "$host" in unix://*) ;; *) echo 'Refusing to use a remote or unknown Docker endpoint.'; exit 2;; esac
image='postgres:17-alpine'
docker image inspect "$image" >/dev/null 2>&1 || { echo "No local $image image. If you choose, download the official image: docker pull $image"; exit 2; }
name="cdb-partner-sql-local-$$-$RANDOM"
# No exposed ports, no network, no volumes shared with the host.
cid="$(docker run --pull=never --rm --detach --name "$name" --network none -e POSTGRES_PASSWORD=local_fixture_only -e POSTGRES_DB=cdb_local_test "$image")"
cleanup(){ docker rm -f "$cid" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
for n in $(seq 1 60); do if docker exec "$cid" pg_isready -q -U postgres -d cdb_local_test; then break; fi; sleep 1; done
docker exec "$cid" pg_isready -q -U postgres -d cdb_local_test
docker cp supabase/cdb-ecosystem.sql "$cid:/tmp/cdb-ecosystem.sql"
docker cp tests/cdb-ecosystem-sql-local.sql "$cid:/tmp/cdb-ecosystem-sql-local.sql"
docker exec "$cid" psql -v ON_ERROR_STOP=1 -U postgres -d cdb_local_test -f /tmp/cdb-ecosystem-sql-local.sql
