# 04 — Extras, Lock Screen, Qt5ct, GRUB & Troubleshooting

This guide covers the additional visual customizations that polish the rest of the system (lock screen, Qt apps, GNOME Terminal, Fastfetch, and GRUB), plus common troubleshooting steps.

---

## 1. Lock Screen Clock Customization

The lock screen uses the GNOME extension **Customize Clock on Lock Screen** (`CustomizeClockOnLockScreen@pratap.fastmail.fm`).

1. Open **Extension Manager** → **Browse** → search **"Customize Clock on Lock Screen"** and install it.
2. Set a custom lock screen background in **GNOME Settings → Appearance** (or via `gsettings`):
   ```bash
   gsettings set org.gnome.desktop.screensaver picture-uri "file://${HOME}/.local/share/backgrounds/your-lock-wallpaper.jpg"
   ```
3. Open the extension's preferences (or apply `config/gnome/desktop-settings.dconf`) to match your wallpaper contrast — for example, black clock/date text (`rgba(0, 0, 0, 1)`) over a bright lock screen image, or white/teal over a dark one.

---

## 2. Dynamic GNOME Terminal Colors

You don't need extra configuration for GNOME Terminal: `widget.py` automatically detects your default profile UUID via:

```bash
gsettings get org.gnome.Terminal.ProfilesList default
```

Whenever the Spotify song changes, it updates `background-color='#000000'`, `foreground-color`, cursor, highlight, and the full 16-color `palette` in real time using `dconf load`.

---

## 3. Consistent Dark Qt5 Apps (`qt5ct`)

To keep Qt applications styled consistently with GNOME dark mode:

1. Ensure the environment variable is exported in your session (`~/.profile` or `/etc/environment`):
   ```bash
   export QT_QPA_PLATFORMTHEME=qt5ct
   ```
2. Copy [`config/qt5ct/qt5ct.conf`](../../config/qt5ct/qt5ct.conf) to `~/.config/qt5ct/qt5ct.conf` (or run `./install.sh --extras`).
   - Style: `Fusion`
   - Palette: `/usr/share/qt5ct/colors/Kali-Dark.conf` (on non-Kali distros, open `qt5ct` and pick any dark palette such as `darker` or `simple`)
   - Icons: `Flat-Remix-Blue-Dark`
   - Fonts: `Cantarell` (UI) and `Fira Code` (monospace)

---

## 4. Fastfetch System Summary

Copy [`config/fastfetch/config.jsonc`](../../config/fastfetch/config.jsonc) to `~/.config/fastfetch/config.jsonc` and run `fastfetch` inside the bottom-left pinned terminal for a clean hardware/theme readout.

---

## 5. Optional: GRUB Boot Menu Theme (`GreyFocus`)

> **Warning:** Modifying GRUB affects your bootloader. Always keep a backup of `/etc/default/grub` and verify the theme path exists before running `update-grub`.

1. Download the **GreyFocus** GRUB theme (for example from [GNOME-Look / Pling](https://www.gnome-look.org/)).
2. Extract it into `/boot/grub/GreyFocus/` so `/boot/grub/GreyFocus/theme.txt` exists:
   ```bash
   sudo mkdir -p /boot/grub/GreyFocus
   sudo cp -r GreyFocus/* /boot/grub/GreyFocus/
   ```
3. Back up and edit `/etc/default/grub`:
   ```bash
   sudo cp /etc/default/grub /etc/default/grub.bak
   sudo nano /etc/default/grub
   ```
   Add or update:
   ```ini
   GRUB_THEME=/boot/grub/GreyFocus/theme.txt
   GRUB_TIMEOUT=5
   ```
4. Regenerate the GRUB configuration:
   ```bash
   # Debian / Ubuntu / Kali:
   sudo update-grub
   # Fedora:
   # sudo grub2-mkconfig -o /boot/grub2/grub.cfg
   # Arch:
   # sudo grub-mkconfig -o /boot/grub/grub.cfg
   ```

---

## 6. Troubleshooting

### `aurora-bar@phel` does not appear or says "incompatible"
- **New install on Wayland:** you must log out and log back in before `gnome-extensions enable aurora-bar@phel` can see the extension.
- **Different GNOME version:** check `gnome-shell --version`. If you run GNOME 46–48, add your major version number to `"shell-version"` in `~/.local/share/gnome-shell/extensions/aurora-bar@phel/metadata.json`.
- **Inspect errors:** `journalctl -f -o cat /usr/bin/gnome-shell`.

### Pinned Alacritty widgets appear in Alt+Tab or float over apps
- Ensure `wmctrl` and `xprop` (`x11-utils`) are installed.
- Confirm Alacritty is running under XWayland (`env -u WAYLAND_DISPLAY`) and not native Wayland.
- Check service logs:
  ```bash
  systemctl --user status antigravity-widget.service terminal-widget.service
  journalctl --user -u terminal-widget.service -n 50
  ```

### Lyrics or Visualizer widget does not appear
- Both widgets **automatically hide when Spotify is closed** and appear as soon as `playerctl -p spotify` detects an active session.
- Test manually from a terminal to see any Python/Qt error:
  ```bash
  python3 ~/.scripts/spotify_widget/widget.py
  python3 ~/.scripts/spotify_widget/visualizer.py
  ```
- Verify `cava` is installed and has access to PulseAudio/PipeWire audio output.

### Dynamic colors do not update in `aurora-bar@phel`
- Play a new track in Spotify and verify `~/.scripts/spotify_widget/spotify_theme.json` updates its modification timestamp.
- Check that `~/.cache/aurora-bar/aurora-dynamic-0.css` (or `-1.css`) is being generated.
