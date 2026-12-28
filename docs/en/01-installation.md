# 01 — Step-by-Step Installation Guide

This guide walks through reproducing the entire desktop setup from scratch on **Kali Linux (GNOME)**, **Debian**, or **Ubuntu** (with notes for Fedora/Arch where package names differ).

---

## 1. Prerequisites & Base Environment

- **Desktop Environment:** GNOME Shell **49, 50, or 51** running on **Wayland** (with XWayland enabled, which is the default on GNOME).
- **Display resolution:** Widget dimensions default to a `1920x1080` screen (`624px` wide on the left column, bottom-right `520x150` lyrics + `480x110` visualizer), and automatically adapt height using `_NET_WORKAREA`.

### Install core packages

**Debian / Ubuntu / Kali:**

```bash
sudo apt update
sudo apt install -y \
  alacritty \
  cava \
  playerctl \
  wmctrl \
  x11-utils \
  python3 \
  python3-pyqt5 \
  fonts-hack \
  fonts-firacode \
  flatpak \
  gnome-software-plugin-flatpak \
  dconf-editor \
  fastfetch \
  qt5ct \
  zsh \
  zsh-autosuggestions \
  zsh-syntax-highlighting
```

**Fedora:**

```bash
sudo dnf install -y \
  alacritty cava playerctl wmctrl xprop \
  python3-qt5 hack-fonts fira-code-fonts \
  flatpak dconf-editor fastfetch qt5ct zsh
```

**Arch Linux:**

```bash
sudo pacman -S --needed \
  alacritty cava playerctl wmctrl xorg-xprop \
  python-pyqt5 ttf-hack ttf-fira-code \
  flatpak dconf-editor fastfetch qt5ct zsh
```

---

## 2. Install Flatpak Desktop Tools & Hidamari

Enable Flathub and install the visual desktop utilities:

```bash
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo

flatpak install -y flathub \
  io.github.jeffshee.Hidamari \
  com.mattjakeman.ExtensionManager \
  io.github.realmazharhussain.GdmSettings \
  io.github.seadve.Kooha
```

- **Hidamari:** renders looping `.mp4` live wallpapers behind the desktop windows.
- **Extension Manager:** GUI to install/manage GNOME Shell extensions (used to install `CustomizeClockOnLockScreen`).
- **GDM Settings** *(optional)*: customize the GDM login screen appearance.
- **Kooha** *(optional)*: lightweight Wayland screen recorder for capturing GIFs/demos.

### Configure Hidamari

1. Download any looping `.mp4` live wallpaper (e.g. from [MoeWalls](https://moewalls.com/) or [MyLiveWallpapers](https://mylivewallpapers.com/)) and place it in `~/Videos/Hidamari/` (or `~/Vídeos/Hidamari/`).
2. Launch **Hidamari**, select your video, and enable:
   - **Auto-start** (background mode `-b`)
   - **Static Wallpaper** with blur radius `5` (gives GNOME Overview a cohesive blurred backdrop matching the video)
   - **Pause when maximized** (saves GPU/CPU when working in maximized apps)
   - **Hide systray icon** (keeps the top bar minimal)
3. See [`config/hidamari/config.example.json`](../../config/hidamari/config.example.json) for the exact reference settings.

---

## 3. Install Spotify

Any packaging format that exposes MPRIS2 over D-Bus works with `playerctl` and `aurora-bar@phel`:

- **Flatpak (recommended on most distros):** `flatpak install -y flathub com.spotify.Client`
- **Snap:** `sudo snap install spotify`
- **Native APT (Spotify repo):** `sudo apt install spotify-client`

Verify MPRIS works while playing a song:

```bash
playerctl -p spotify metadata --format "{{ artist }} - {{ title }} | {{ mpris:artUrl }}"
```

---

## 4. Install Antigravity CLI *(Optional for the Top-Left Widget)*

The top-left pinned Alacritty widget runs `agy` (Antigravity CLI) in a resilient loop via `scripts/antigravity_widget_loop.sh`.

- If you have `agy` installed in `~/.local/bin/agy` (on `PATH`), it launches automatically with `colorScheme: "terminal"` so its colors follow Spotify's album artwork.
- If you do **not** use `agy`, you can either keep the automatic interactive shell fallback or replace the command inside `~/.scripts/antigravity_widget_loop.sh` with `btop`, `fastfetch`, `tmux`, or any CLI dashboard you like.

---

## 5. Run the Installer (or Install Manually)

### Option A — Automated Portable Installer

```bash
git clone https://github.com/YOUR_USERNAME/aurora-gnome-desktop.git
cd aurora-gnome-desktop
chmod +x install.sh uninstall.sh

./install.sh --apply-dconf --extras
```

What `./install.sh` installs:
1. Copies widget scripts to `~/.scripts/` and `~/.scripts/spotify_widget/`.
2. Copies the GNOME Shell extension to `~/.local/share/gnome-shell/extensions/aurora-bar@phel/`.
3. Renders portable `~/.config/systemd/user/{antigravity-widget,terminal-widget}.service` units with your `$HOME` path and enables them.
4. Renders portable `~/.config/autostart/*.desktop` entries (detecting your Spotify binary automatically).
5. With `--apply-dconf`: applies dark mode, `teal` accent, `adw-gtk3-teal-dark`, clean empty dock (`favorite-apps=[]`), and enables extensions.
6. With `--extras`: backs up and installs `qt5ct.conf` and `fastfetch/config.jsonc`.

### Option B — Manual Installation

If you prefer full manual control:

```bash
# 1. Scripts
mkdir -p ~/.scripts/spotify_widget
cp scripts/*.sh ~/.scripts/
chmod +x ~/.scripts/*.sh
cp scripts/spotify_widget/* ~/.scripts/spotify_widget/

# 2. GNOME Shell extension
mkdir -p ~/.local/share/gnome-shell/extensions
cp -r extensions/aurora-bar@phel ~/.local/share/gnome-shell/extensions/

# 3. systemd user services (replace __HOME__ with your actual home directory)
mkdir -p ~/.config/systemd/user
sed "s|__HOME__|${HOME}|g" config/systemd/antigravity-widget.service.template \
  > ~/.config/systemd/user/antigravity-widget.service
sed "s|__HOME__|${HOME}|g" config/systemd/terminal-widget.service.template \
  > ~/.config/systemd/user/terminal-widget.service
systemctl --user daemon-reload
systemctl --user enable antigravity-widget.service terminal-widget.service

# 4. Autostart entries
mkdir -p ~/.config/autostart
for f in antigravity-widget terminal-widget spotify-widget spotify-visualizer; do
  sed "s|__HOME__|${HOME}|g" "config/autostart/${f}.desktop.template" \
    > "${HOME}/.config/autostart/${f}.desktop"
done
```

---

## 6. Enable Extensions & Configure GNOME Shell

1. **Log out and log back in** (required on GNOME Wayland for newly copied extensions to be indexed).
2. Enable `aurora-bar@phel`:
   ```bash
   gnome-extensions enable aurora-bar@phel
   ```
3. *(Optional)* Open **Extension Manager** and install **Customize Clock on Lock Screen** (`CustomizeClockOnLockScreen@pratap.fastmail.fm`), then adjust font color to contrast with your lock screen image.
4. *(Recommended for the minimalist look)* Disable extra panel/desktop extensions such as `dash-to-dock`, `ding` (Desktop Icons NG), `apps-menu`, `places-menu`, `system-monitor`, and `blur-my-shell`:
   ```bash
   for ext in dash-to-dock@micxgx.gmail.com ding@rastersoft.com apps-menu@gnome-shell-extensions.gcampax.github.com places-menu@gnome-shell-extensions.gcampax.github.com; do
     gnome-extensions disable "$ext" 2>/dev/null || true
   done
   ```
5. Check GNOME Shell version compatibility: `extensions/aurora-bar@phel/metadata.json` targets GNOME Shell `49`, `50`, and `51`. If you are on GNOME `46`–`48`, add your major version to the `"shell-version"` array in `metadata.json` and test.
