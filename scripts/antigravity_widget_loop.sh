#!/usr/bin/env bash
# Keeps the Antigravity CLI session alive inside the top-left desktop widget.
# Can be customized via WIDGET_CLI_CMD if you prefer another terminal assistant or dashboard.
set -u

SESSION_MARKER="${XDG_RUNTIME_DIR:-/tmp}/agy_widget_session_started"
SETTINGS="${HOME}/.scripts/spotify_widget/agy_widget_settings.json"
WELCOME_PROMPT="${AGY_WELCOME_PROMPT:-Dame la bienvenida brevemente para iniciar la sesión.}"

nm-online -q -t 15 2>/dev/null || true

if ! command -v agy >/dev/null 2>&1; then
  echo "Antigravity CLI ('agy') was not found in PATH."
  echo "Install it or edit ~/.scripts/antigravity_widget_loop.sh to run your preferred CLI tool."
  exec "${SHELL:-/bin/bash}" -i
fi

while true; do
  start_ts=$(date +%s)
  if [ ! -f "${SESSION_MARKER}" ]; then
    touch "${SESSION_MARKER}"
    agy --settings "${SETTINGS}" -i "${WELCOME_PROMPT}"
  else
    agy --settings "${SETTINGS}" --continue
    rc=$?
    elapsed=$(( $(date +%s) - start_ts ))
    if [ "${rc}" -ne 0 ] && [ "${elapsed}" -lt 2 ]; then
      agy --settings "${SETTINGS}"
    fi
  fi
  sleep 0.5
done
