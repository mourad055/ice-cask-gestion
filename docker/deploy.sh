#!/bin/bash
set -euo pipefail

# Deploy script for Ice & Cask on Contabo VPS
# Usage: ./deploy.sh [--rollback]

PROJECT_DIR="/opt/icecask"
COMPOSE_FILE="docker/docker-compose.yml"
BACKUP_DIR="/var/backups/icecask"

rollback() {
  echo "Rolling back to previous version..."
  cd "$PROJECT_DIR"
  git checkout HEAD~1 -- .
  docker compose -f "$COMPOSE_FILE" build api
  docker compose -f "$COMPOSE_FILE" up -d api
  echo "Rollback complete. Verify /api/health"
  exit 0
}

if [ "${1:-}" = "--rollback" ]; then
  rollback
fi

echo "=== Ice & Cask Deployment ==="
echo "Project: $PROJECT_DIR"
echo "Time: $(date -u)"

cd "$PROJECT_DIR"

# 1. Pull latest code
echo "--- Pulling latest code ---"
git fetch origin
git status
git pull origin main

# 2. Build images
echo "--- Building Docker images ---"
docker compose -f "$COMPOSE_FILE" build --no-cache api

# 3. Run migrations (in a temporary container to avoid downtime)
echo "--- Running database migrations ---"
docker compose -f "$COMPOSE_FILE" run --rm api npx prisma migrate deploy

# 4. Start services
echo "--- Starting services ---"
docker compose -f "$COMPOSE_FILE" up -d

# 5. Wait for health check
echo "--- Waiting for health check ---"
for i in {1..30}; do
  if curl -sf "http://localhost/api/health" > /dev/null; then
    echo "Health check passed!"
    break
  fi
  echo "Waiting... ($i/30)"
  sleep 2
done

# 6. Final verification
echo "--- Final verification ---"
curl -s "http://localhost/api/health" | jq .

echo "=== Deployment complete ==="
echo "Verify application at: https://${DOMAIN:-gestion.icecask.cm}"