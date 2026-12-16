#!/bin/bash
set -euo pipefail

# Deploy script for Ice & Cask on Contabo VPS
# Usage: ./deploy.sh [--rollback]

PROJECT_DIR="/opt/icecask"
COMPOSE_FILE="docker/docker-compose.yml"
ENV_FILE=".env"
BACKUP_DIR="/var/backups/icecask"

rollback() {
  echo "Rolling back to previous version..."
  cd "$PROJECT_DIR"
  git checkout HEAD~1 -- .
  npm ci --workspaces --include-workspace-root
  npm run build --workspace=apps/web
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" build api
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d api caddy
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

# 2. Build frontend & Docker images
echo "--- Building frontend (apps/web) ---"
npm ci --workspaces --include-workspace-root
npm run build --workspace=apps/web

echo "--- Building Docker images ---"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" build --no-cache api

# 3. Start DB & run migrations
echo "--- Starting database ---"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d db

echo "--- Running database migrations ---"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" run --rm api \
  npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma

# 4. Start services
echo "--- Starting services ---"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d

# 5. Wait for health check
echo "--- Waiting for health check ---"
for i in {1..30}; do
  if docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T api \
    wget -qO- "http://localhost:3000/api/health" > /dev/null 2>&1; then
    echo "Health check passed!"
    break
  fi
  echo "Waiting... ($i/30)"
  sleep 2
done

# 6. Final verification
echo "--- Final verification ---"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T api \
  wget -qO- "http://localhost:3000/api/health" || true

echo "=== Deployment complete ==="
echo "Verify application at: https://${DOMAIN:-gestion.icecask.cm}"