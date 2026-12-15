#!/bin/sh
set -eu

BACKUP_DIR="/var/backups/icecask"
DATE=$(date -u +"%Y-%m-%d_%H-%M-%S")
DAILY_RETENTION=14
WEEKLY_RETENTION=8

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"

echo "[$(date -u)] Starting backup..."

# Daily backup
mysqldump --single-transaction \
  --host=db \
  --user=root \
  --password="$MYSQL_ROOT_PASSWORD" \
  --databases icecask \
  --routines --triggers --events \
  | gzip > "$BACKUP_DIR/daily/icecask_$DATE.sql.gz"

echo "[$(date -u)] Daily backup created: icecask_$DATE.sql.gz"

# Weekly backup (every Sunday)
if [ "$(date -u +%u)" = "7" ]; then
  cp "$BACKUP_DIR/daily/icecask_$DATE.sql.gz" "$BACKUP_DIR/weekly/icecask_week_$(date -u +%Y-%W).sql.gz"
  echo "[$(date -u)] Weekly backup created"
fi

# Cleanup old daily backups
find "$BACKUP_DIR/daily" -name "icecask_*.sql.gz" -type f -mtime +$DAILY_RETENTION -delete
echo "[$(date -u)] Cleaned daily backups older than $DAILY_RETENTION days"

# Cleanup old weekly backups
find "$BACKUP_DIR/weekly" -name "icecask_week_*.sql.gz" -type f -mtime +$((WEEKLY_RETENTION * 7)) -delete
echo "[$(date -u)] Cleaned weekly backups older than $WEEKLY_RETENTION weeks"

echo "[$(date -u)] Backup completed successfully"