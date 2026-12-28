#!/usr/bin/env bash
# Pinned top-left desktop widget running Antigravity CLI (agy) inside a frameless Alacritty window.
# Synchronizes its color palette in real time with Spotify's album artwork via alacritty_colors.toml.
set -u

export DISPLAY="${DISPLAY:-:0}"

SCRIPTS_DIR="${HOME}/.scripts"
SPOTIFY_WIDGET_DIR="${SCRIPTS_DIR}/spotify_widget"
COLORS_FILE="${SPOTIFY_WIDGET_DIR}/alacritty_colors.toml"
THEME_SRC="${SPOTIFY_WIDGET_DIR}/spotify_theme.json"
AGY_THEME_DIR="${HOME}/.gemini/antigravity-cli/themes"
WIDGET_WIDTH="${WIDGET_WIDTH:-624}"
WIDGET_OPACITY="${WIDGET_OPACITY:-0.78}"
WIDGET_FONT="${WIDGET_FONT:-Hack}"
WIDGET_FONT_SIZE="${WIDGET_FONT_SIZE:-10}"

# Ensure Antigravity CLI has the dynamic Spotify theme installed
if [ ! -f "${AGY_THEME_DIR}/spotify.json" ] && [ -f "${THEME_SRC}" ]; then
  mkdir -p "${AGY_THEME_DIR}"
  cp "${THEME_SRC}" "${AGY_THEME_DIR}/spotify.json"
fi

BOOT_MARKER="${XDG_RUNTIME_DIR:-/tmp}/agy_widget_boot_done"

spotify_ready() {
  playerctl -l 2>/dev/null | grep -qi '^spotify'
}

spotify_running() {
  pgrep -x spotify >/dev/null 2>&1 || pgrep -f 'snap.*spotify|flatpak.*spotify' >/dev/null 2>&1
}

launch_spotify_if_available() {
  if [ -x /snap/bin/spotify ]; then
    nohup /snap/bin/spotify </dev/null >/dev/null 2>&1 &
  elif command -v spotify >/dev/null 2>&1; then
    nohup spotify </dev/null >/dev/null 2>&1 &
  elif command -v flatpak >/dev/null 2>&1 && flatpak info com.spotify.Client >/dev/null 2>&1; then
    nohup flatpak run com.spotify.Client </dev/null >/dev/null 2>&1 &
  fi
}

# Wait briefly for Spotify only on the first session boot (not on automatic restarts)
if [ ! -f "${BOOT_MARKER}" ]; then
  if ! spotify_ready; then
    if ! spotify_running; then
      sleep 2
    fi

    if ! spotify_running; then
      launch_spotify_if_available
    fi

    for _ in {1..60}; do
      if spotify_ready; then
        break
      fi
      sleep 0.5
    done
  fi

  if spotify_ready || spotify_running; then
    sleep 7
  fi

  touch "${BOOT_MARKER}"
fi

compute_top_half() {
  local wa_x=0 wa_y=32 wa_w=1920 wa_h=1048
  local wa_line
  wa_line=$(xprop -root _NET_WORKAREA 2>/dev/null | awk -F'= ' '{print $2}' | tr ',' ' ')
  if [ -n "${wa_line}" ]; then
    read -r wa_x wa_y wa_w wa_h _ <<< "${wa_line}"
  fi
  local top_h=$(( wa_h / 2 ))
  printf '%s %s %s\n' "${wa_x}" "${wa_y}" "${top_h}"
}

apply_widget_props() {
  local target_pid="$1"
  local wid=""

  for _ in {1..50}; do
    wid=$(wmctrl -lxp 2>/dev/null | awk -v p="${target_pid}" '$3 == p && $4 ~ /agy_widget/ {print $1; exit}')
    if [ -z "${wid}" ]; then
      wid=$(wmctrl -lx 2>/dev/null | awk '$3 ~ /agy_widget/ {print $1; exit}')
    fi
    if [ -n "${wid}" ]; then
      break
    fi
    sleep 0.2
  done

  [ -z "${wid}" ] && return 0

  # Apply twice so Mutter retains the state after finishing window mapping
  for _ in 1 2; do
    # Remove decorations and disable Alt+F4 close, minimize, maximize, and move
    xprop -id "${wid}" -f _MOTIF_WM_HINTS 32c -set _MOTIF_WM_HINTS "3, 0, 0, 0, 0" 2>/dev/null || true
    # Mark window as utility/widget instead of a regular app window
    xprop -id "${wid}" -f _NET_WM_WINDOW_TYPE 32a -set _NET_WM_WINDOW_TYPE "_NET_WM_WINDOW_TYPE_UTILITY" 2>/dev/null || true
    # Hide from dock, Alt+Tab, and Overview (wmctrl accepts at most 2 properties per call)
    wmctrl -i -r "${wid}" -b add,skip_taskbar,skip_pager 2>/dev/null || true
    # Pin across all workspaces and keep on the desktop layer (above Hidamari, below apps)
    wmctrl -i -r "${wid}" -b add,sticky,below 2>/dev/null || true

    local tx ty th
    read -r tx ty th <<< "$(compute_top_half)"
    wmctrl -i -r "${wid}" -e "0,${tx},${ty},${WIDGET_WIDTH},${th}" 2>/dev/null || true
    sleep 0.5
  done
}

ALACRITTY_PID=""
cleanup() {
  if [ -n "${ALACRITTY_PID}" ] && kill -0 "${ALACRITTY_PID}" 2>/dev/null; then
    kill "${ALACRITTY_PID}" 2>/dev/null || true
  fi
}
trap cleanup TERM INT

SHELL_BIN="${SHELL:-/bin/bash}"

env -u WAYLAND_DISPLAY alacritty \
  --class=agy_widget \
  --config-file "${COLORS_FILE}" \
  -o 'window.decorations="None"' \
  -o "window.opacity=${WIDGET_OPACITY}" \
  -o 'window.dimensions={columns=75, lines=30}' \
  -o 'window.position={x=0, y=32}' \
  -o 'window.padding={x=12, y=7}' \
  -o 'window.dynamic_padding=true' \
  -o "font.normal.family=\"${WIDGET_FONT}\"" \
  -o "font.size=${WIDGET_FONT_SIZE}" \
  -o 'keyboard.bindings=[{key="Q",mods="Super",action="None"},{key="W",mods="Super",action="None"}]' \
  -e "${SHELL_BIN}" -ic "exec '${SCRIPTS_DIR}/antigravity_widget_loop.sh'" &
ALACRITTY_PID=$!

apply_widget_props "${ALACRITTY_PID}" &

wait "${ALACRITTY_PID}"
