#!/usr/bin/env bash
# Pinned bottom-left interactive desktop terminal using a frameless Alacritty window.
# Synchronizes its color palette in real time with Spotify's album artwork via alacritty_colors.toml.
set -u

export DISPLAY="${DISPLAY:-:0}"

COLORS_FILE="${HOME}/.scripts/spotify_widget/alacritty_colors.toml"
WIDGET_WIDTH="${WIDGET_WIDTH:-624}"
WIDGET_OPACITY="${WIDGET_OPACITY:-0.78}"
WIDGET_FONT="${WIDGET_FONT:-Hack}"
WIDGET_FONT_SIZE="${WIDGET_FONT_SIZE:-10}"
INTERACTIVE_SHELL="${WIDGET_SHELL:-$(command -v zsh || echo "${SHELL:-/bin/bash}")}"

compute_bottom_half() {
  local wa_x=0 wa_y=32 wa_w=1920 wa_h=1048
  local wa_line
  wa_line=$(xprop -root _NET_WORKAREA 2>/dev/null | awk -F'= ' '{print $2}' | tr ',' ' ')
  if [ -n "${wa_line}" ]; then
    read -r wa_x wa_y wa_w wa_h _ <<< "${wa_line}"
  fi

  local top_h=$(( wa_h / 2 ))
  local bot_h=$(( wa_h - top_h ))
  local target_x="${wa_x}"
  local target_y=$(( wa_y + top_h ))
  printf '%s %s %s\n' "${target_x}" "${target_y}" "${bot_h}"
}

apply_widget_props() {
  local target_pid="$1"
  local wid=""

  for _ in {1..50}; do
    wid=$(wmctrl -lxp 2>/dev/null | awk -v p="${target_pid}" '$3 == p && $4 ~ /terminal_widget/ {print $1; exit}')
    if [ -z "${wid}" ]; then
      wid=$(wmctrl -lx 2>/dev/null | awk '$3 ~ /terminal_widget/ {print $1; exit}')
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
    read -r tx ty th <<< "$(compute_bottom_half)"
    wmctrl -i -r "${wid}" -e "0,${tx},${ty},${WIDGET_WIDTH},${th}" 2>/dev/null || true
    sleep 0.4
  done
}

ALACRITTY_PID=""
cleanup() {
  if [ -n "${ALACRITTY_PID}" ] && kill -0 "${ALACRITTY_PID}" 2>/dev/null; then
    kill "${ALACRITTY_PID}" 2>/dev/null || true
  fi
}
trap cleanup TERM INT

cd "${HOME}" || true

env -u WAYLAND_DISPLAY alacritty \
  --class=terminal_widget \
  --title="Terminal Widget" \
  --config-file "${COLORS_FILE}" \
  -o 'window.decorations="None"' \
  -o "window.opacity=${WIDGET_OPACITY}" \
  -o 'window.dimensions={columns=75, lines=30}' \
  -o 'window.position={x=0, y=556}' \
  -o 'window.padding={x=12, y=7}' \
  -o 'window.dynamic_padding=true' \
  -o "font.normal.family=\"${WIDGET_FONT}\"" \
  -o "font.size=${WIDGET_FONT_SIZE}" \
  -o 'keyboard.bindings=[{key="Q",mods="Super",action="None"},{key="W",mods="Super",action="None"}]' \
  -e bash -c "while true; do '${INTERACTIVE_SHELL}' -i; clear; done" &
ALACRITTY_PID=$!

apply_widget_props "${ALACRITTY_PID}" &

wait "${ALACRITTY_PID}"
