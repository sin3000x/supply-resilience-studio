#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

MODE="${STUDIO_MODE:-dev}"
HOST="${STUDIO_HOST:-0.0.0.0}"
PORT="${STUDIO_PORT:-5178}"
STATE_DIR="$ROOT_DIR/.run"
PID_FILE="$STATE_DIR/studio.pid"
LOG_FILE="$STATE_DIR/studio.log"

is_running() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

print_usage() {
  cat <<EOF
Usage: $(basename "$0") {start|stop|restart|status|logs}

Environment variables:
  STUDIO_MODE   dev (default, enables /api/lanes write-back) or preview
  STUDIO_HOST   Listen host (default: 0.0.0.0)
  STUDIO_PORT   Listen port (default: 5178)
EOF
}

start_service() {
  if is_running; then
    echo "Supply Resilience Studio is already running (PID $(cat "$PID_FILE"))."
    return 0
  fi
  rm -f "$PID_FILE"

  if [[ "$MODE" != "dev" && "$MODE" != "preview" ]]; then
    echo "Invalid STUDIO_MODE='$MODE'. Expected 'dev' or 'preview'." >&2
    return 1
  fi

  if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
    echo "Missing node_modules. Run 'npm install' first." >&2
    return 1
  fi

  mkdir -p "$STATE_DIR"

  if [[ "$MODE" == "preview" ]]; then
    npm run build
    nohup npx vite preview --host "$HOST" --port "$PORT" --strictPort > "$LOG_FILE" 2>&1 < /dev/null &
  else
    npm run reference:sync
    nohup npx vite --host "$HOST" --port "$PORT" --strictPort > "$LOG_FILE" 2>&1 < /dev/null &
  fi

  local pid=$!
  echo "$pid" > "$PID_FILE"

  local probe_host="$HOST"
  if [[ "$probe_host" == "0.0.0.0" || "$probe_host" == "::" ]]; then
    probe_host="127.0.0.1"
  fi

  local i
  for ((i = 0; i < 16; i++)); do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "Service failed to start. Recent logs:" >&2
      tail -n 30 "$LOG_FILE" >&2 || true
      rm -f "$PID_FILE"
      return 1
    fi
    if command -v curl >/dev/null 2>&1; then
      if curl -fsS -o /dev/null "http://$probe_host:$PORT"; then
        echo "Started Supply Resilience Studio (PID $pid, mode=$MODE) at http://$HOST:$PORT"
        echo "Logs: $LOG_FILE"
        return 0
      fi
    elif ((i >= 5)); then
      echo "Started Supply Resilience Studio (PID $pid, mode=$MODE) at http://$HOST:$PORT"
      echo "Logs: $LOG_FILE"
      return 0
    fi
    sleep 0.5
  done

  echo "Started Supply Resilience Studio (PID $pid, mode=$MODE) at http://$HOST:$PORT (startup still settling)"
  echo "Logs: $LOG_FILE"
}

stop_service() {
  if ! is_running; then
    rm -f "$PID_FILE"
    echo "Supply Resilience Studio is not running."
    return 0
  fi

  local pid
  pid="$(cat "$PID_FILE")"
  pkill -P "$pid" 2>/dev/null || true
  kill "$pid" 2>/dev/null || true

  local i
  for ((i = 0; i < 10; i++)); do
    if ! kill -0 "$pid" 2>/dev/null; then
      rm -f "$PID_FILE"
      echo "Stopped Supply Resilience Studio (PID $pid)."
      return 0
    fi
    sleep 0.5
  done

  pkill -9 -P "$pid" 2>/dev/null || true
  kill -9 "$pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  echo "Stopped Supply Resilience Studio (PID $pid, forced)."
}

status_service() {
  if is_running; then
    echo "Running (PID $(cat "$PID_FILE"), log: $LOG_FILE)"
    return 0
  fi
  rm -f "$PID_FILE"
  echo "Stopped"
  return 1
}

logs_service() {
  if [[ -f "$LOG_FILE" ]]; then
    exec tail -n 100 -f "$LOG_FILE"
  fi
  echo "No log file at $LOG_FILE" >&2
  return 1
}

case "${1:-}" in
  start) start_service ;;
  stop) stop_service ;;
  restart)
    stop_service
    start_service
    ;;
  status) status_service ;;
  logs) logs_service ;;
  -h|--help|"") print_usage ;;
  *)
    echo "Unknown command: $1" >&2
    print_usage >&2
    exit 1
    ;;
esac
