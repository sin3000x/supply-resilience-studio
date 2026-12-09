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

read_pid() {
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null)" || return 1
  [[ "$pid" =~ ^([2-9]|[1-9][0-9]+)$ ]] || return 1
  echo "$pid"
}

is_running() {
  local state
  state="$(ps -o stat= -p "$1")" || return 1
  [[ -n "$state" && "$state" != *Z* ]]
}

service_processes() {
  local pid="$1" tracked="$2"
  # Include the new service's process group and descendants of legacy npm wrappers.
  ps -A -o pid= -o ppid= -o pgid= -o stat= | awk -v leader="$pid" -v tracked="$tracked" '
    BEGIN {
      split(tracked, pids)
      for (i in pids) service[pids[i]] = 1
    }
    {
      parent[$1] = $2
      if ($3 == leader) service[$1] = 1
      if ($4 !~ /^Z/) live[$1] = 1
    }
    END {
      for (pid in live) {
        for (ancestor = pid; ancestor > 1 && ancestor in parent; ancestor = parent[ancestor]) {
          if (ancestor in service) {
            printf "%s ", pid
            break
          }
        }
      }
      print ""
    }
  '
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
  local pid processes
  if pid="$(read_pid)"; then
    if is_running "$pid"; then
      echo "Supply Resilience Studio is already running (PID $pid)."
      return 0
    fi
    processes="$(service_processes "$pid" "$pid")"
    if [[ -n "$processes" ]]; then
      echo "Processes from the previous service are still running. Run '$0 stop' first." >&2
      return 1
    fi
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
  else
    npm run reference:sync
  fi

  # Job control gives the background service its own process group.
  set -m
  nohup node "$ROOT_DIR/scripts/serve-studio.mjs" "$MODE" "$HOST" "$PORT" > "$LOG_FILE" 2>&1 < /dev/null &
  pid=$!
  set +m
  echo "$pid" > "$PID_FILE"

  local url_host="$HOST"
  if [[ "$url_host" == *:* ]]; then
    url_host="[$url_host]"
  fi

  local i
  for ((i = 0; i < 30; i++)); do
    sleep 0.5
    is_running "$pid" || break
    if grep -Fxq "Vite is listening (PID $pid)." "$LOG_FILE" && is_running "$pid"; then
      echo "Started Supply Resilience Studio (PID $pid, mode=$MODE) at http://$url_host:$PORT"
      echo "Logs: $LOG_FILE"
      return 0
    fi
  done

  if ((i == 30)); then
    echo "Timed out waiting for Vite to bind to $url_host:$PORT. Recent logs:" >&2
  else
    echo "Service failed to start. Recent logs:" >&2
  fi
  tail -n 30 "$LOG_FILE" >&2 || true
  stop_service > /dev/null
  return 1
}

stop_service() {
  local pid tracked
  if pid="$(read_pid)"; then
    tracked="$(service_processes "$pid" "$pid")"
  fi

  if [[ -z "${tracked:-}" ]]; then
    rm -f "$PID_FILE"
    echo "Supply Resilience Studio is not running."
    return 0
  fi

  local signal processes="$tracked" i
  local -a targets
  for signal in TERM KILL; do
    if kill -0 -- "-$pid" 2>/dev/null; then
      kill "-$signal" -- "-$pid" 2>/dev/null || true
    else
      read -r -a targets <<< "$processes"
      kill "-$signal" -- "${targets[@]}" 2>/dev/null || true
    fi
    for ((i = 0; i < 10; i++)); do
      sleep 0.5
      processes="$(service_processes "$pid" "$tracked")"
      if [[ -z "$processes" ]]; then
        rm -f "$PID_FILE"
        echo "Stopped Supply Resilience Studio (PID $pid)."
        return 0
      fi
    done
  done

  echo "Failed to stop all service processes (PIDs $processes)." >&2
  return 1
}

status_service() {
  local pid processes
  if pid="$(read_pid)"; then
    if is_running "$pid"; then
      echo "Running (PID $pid, log: $LOG_FILE)"
      return 0
    fi
    processes="$(service_processes "$pid" "$pid")"
    if [[ -n "$processes" ]]; then
      echo "Service exited but its processes remain (PIDs $processes). Run '$0 stop'." >&2
      return 1
    fi
  fi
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
