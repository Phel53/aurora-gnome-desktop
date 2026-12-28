#!/usr/bin/env bash
# Cleanly removes Aurora GNOME Desktop widgets, autostart entries, systemd user services, and Aurora Bar extension.
set -euo pipefail

EXT_UUID="aurora-bar@phel"

echo "[INFO] Stopping user services and widgets..."
systemctl --user stop antigravity-widget.service terminal-widget.service 2>/dev/null || true
systemctl --user disable antigravity-widget.service terminal-widget.service 2>/dev/null || true
pkill -f "${HOME}/.scripts/spotify_widget/widget.py" 2>/dev/null || true
pkill -f "${HOME}/.scripts/spotify_widget/visualizer.py" 2>/dev/null || true

echo "[INFO] Disabling and removing GNOME Shell extension (${EXT_UUID})..."
gnome-extensions disable "${EXT_UUID}" 2>/dev/null || true
rm -rf "${HOME}/.local/share/gnome-shell/extensions/${EXT_UUID}"
rm -rf "${HOME}/.cache/aurora-bar"

echo "[INFO] Removing autostart entries..."
rm -f \
  "${HOME}/.config/autostart/antigravity-widget.desktop" \
  "${HOME}/.config/autostart/terminal-widget.desktop" \
  "${HOME}/.config/autostart/spotify-widget.desktop" \
  "${HOME}/.config/autostart/spotify-visualizer.desktop" \
  "${HOME}/.config/autostart/spotify.desktop"

echo "[INFO] Removing systemd user services..."
rm -f \
  "${HOME}/.config/systemd/user/antigravity-widget.service" \
  "${HOME}/.config/systemd/user/terminal-widget.service"
systemctl --user daemon-reload 2>/dev/null || true

echo "[INFO] Removing widget scripts..."
rm -f \
  "${HOME}/.scripts/antigravity_widget.sh" \
  "${HOME}/.scripts/antigravity_widget_loop.sh" \
  "${HOME}/.scripts/terminal_widget.sh"
rm -rf "${HOME}/.scripts/spotify_widget"

echo "[ OK ] Uninstall complete. Log out and back in for a clean GNOME Shell session."
