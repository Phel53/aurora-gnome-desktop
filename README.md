# Aurora GNOME Desktop — Dynamic Spotify-Reactive Rice

> **[Leer en Español (README.es.md)](./README.es.md)**

A clean, dark-glass **GNOME Shell (Wayland)** desktop environment built on **Kali Linux Rolling (GNOME 51)** — portable to Debian, Ubuntu, Fedora, and Arch — featuring an animated video wallpaper, a custom transparent top bar with a built-in MPRIS music controller, pinned interactive desktop terminals, a real-time Cava audio visualizer, and synchronized Spotify lyrics.

**The core feature:** every time the song changes in Spotify, the desktop extracts the most vibrant color from the album artwork and **dynamically re-themes the entire workspace in real time** — GNOME Shell popovers/calendar/quick settings, both pinned Alacritty widgets, Antigravity CLI, GNOME Terminal, the lyrics overlay, and the 60 FPS audio visualizer.

<!--
Uncomment once you place your screenshots & GIF inside assets/:
![Desktop Overview](assets/desktop-overview.png)
![Dynamic Theme Demo](assets/dynamic-theme-demo.gif)
-->

---

## Features at a Glance

| Layer | Component | What it does |
| --- | --- | --- |
| **Live Wallpaper** | **Hidamari** (Flatpak) | Plays a looping MP4 wallpaper on the desktop layer + generates a blurred static fallback for GNOME Overview. |
| **Top Bar & Glass UI** | **`aurora-bar@phel`** (custom GNOME 49–51 extension) | Transparent, pill-free top bar, centered MPRIS music controller with dark-glass card, and live song-colored popovers/calendar/quick settings. |
| **Color Engine & Lyrics** | [`scripts/spotify_widget/widget.py`](scripts/spotify_widget/widget.py) | Transparent PyQt5 overlay (bottom-right) fetching synced LRC lyrics from **LRCLIB**, extracting the album cover accent color, and pushing a harmonized HSV palette to Alacritty, `aurora-bar@phel`, Antigravity CLI, and GNOME Terminal. |
| **Audio Visualizer** | [`scripts/spotify_widget/visualizer.py`](scripts/spotify_widget/visualizer.py) | Transparent 60 FPS PyQt5 spectrum bar widget powered by **Cava** (`raw` ASCII output), auto-positioned above the lyrics and tinted with Spotify's cover color. |
| **Pinned AI / CLI Widget** | [`scripts/antigravity_widget.sh`](scripts/antigravity_widget.sh) | Frameless translucent **Alacritty** window pinned to the **top-left half** of the desktop (above Hidamari, below apps, hidden from dock/Alt+Tab) running **Antigravity CLI (`agy`)** supervised by `systemd --user`. |
| **Pinned Desktop Terminal** | [`scripts/terminal_widget.sh`](scripts/terminal_widget.sh) | Frameless translucent **Alacritty** interactive **Zsh** terminal pinned to the **bottom-left half** of the desktop, supervised by `systemd --user`. |
| **Lock Screen** | **CustomizeClockOnLockScreen** | Custom lock screen clock styling over your chosen lock wallpaper. |
| **Extras** | `qt5ct`, `fastfetch`, `GRUB GreyFocus` | Consistent dark Qt theming, clean system info layout, and optional dark GRUB boot menu. |

---

## How the Reactive Color Pipeline Works

```mermaid
flowchart LR
    SP["Spotify (MPRIS)"] -->|playerctl metadata & artUrl| W["widget.py (PyQt5 Lyrics + Color Engine)"]
    SP -->|MPRIS D-Bus| MP["aurora-bar@phel (Music Pill)"]
    SP -->|mpris:artUrl| VIS["visualizer.py (PyQt5 + Cava 60 FPS)"]
    W -->|atomic write| AL["alacritty_colors.toml"]
    W -->|atomic write| TH["spotify_theme.json"]
    W -->|dconf load| GT["GNOME Terminal Profile"]
    AL -->|live_config_reload| T1["Top-Left Widget (Alacritty + agy)"]
    AL -->|live_config_reload| T2["Bottom-Left Widget (Alacritty + zsh)"]
    TH -->|Gio.FileMonitor| TM["aurora-bar@phel (ThemeManager CSS)"]
    TH -->|copied theme| AGY["Antigravity CLI Theme"]
```

---

## Quick Start

### 1. Install system dependencies (Debian / Ubuntu / Kali)

```bash
sudo apt update
sudo apt install -y \
  alacritty cava playerctl wmctrl x11-utils \
  python3-pyqt5 fonts-hack fonts-firacode \
  flatpak zsh zsh-autosuggestions zsh-syntax-highlighting \
  dconf-editor fastfetch qt5ct
```

Install **Hidamari** (live video wallpaper) and **Extension Manager** via Flatpak:

```bash
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install -y flathub \
  io.github.jeffshee.Hidamari \
  com.mattjakeman.ExtensionManager
```

Install **Spotify** (Snap, Flatpak, or native APT repository — all work with MPRIS/`playerctl`):

```bash
# Example via Flatpak:
flatpak install -y flathub com.spotify.Client
# Or via Snap:
# sudo snap install spotify
```

### 2. Clone & run the portable installer

```bash
git clone https://github.com/YOUR_USERNAME/aurora-gnome-desktop.git
cd aurora-gnome-desktop
chmod +x install.sh uninstall.sh

# Core install (extension + scripts + autostart + systemd user services):
./install.sh

# Optional: also apply GNOME dconf settings and qt5ct/fastfetch configs:
./install.sh --apply-dconf --extras
```

### 3. Log out and log back in

Because GNOME runs on **Wayland**, log out and log back in so GNOME Shell discovers `aurora-bar@phel` and starts all autostart entries. If the top bar extension is not yet active, enable it with:

```bash
gnome-extensions enable aurora-bar@phel
```

Then open **Hidamari**, pick any looping `.mp4` wallpaper, and play a song on **Spotify**.

---

## Documentation

Complete step-by-step guides and deep-dive widget development tutorials are available in both **English** and **Spanish**:

| Guide | English | Español |
| --- | --- | --- |
| **Step-by-Step Installation** (packages, Hidamari, GNOME, autostart, systemd) | [01-installation.md](docs/en/01-installation.md) | [01-instalacion.md](docs/es/01-instalacion.md) |
| **System Architecture** (desktop layering, reactive color pipeline, XWayland trick) | [02-architecture.md](docs/en/02-architecture.md) | [02-arquitectura.md](docs/es/02-arquitectura.md) |
| **Widget & Extension Development Guide** (build every widget from scratch!) | [03-widget-development.md](docs/en/03-widget-development.md) | [03-desarrollo-widgets.md](docs/es/03-desarrollo-widgets.md) |
| **Extras, Lock Screen, Qt5ct, GRUB & Troubleshooting** | [04-extras-and-grub.md](docs/en/04-extras-and-grub.md) | [04-extras-y-grub.md](docs/es/04-extras-y-grub.md) |

---

## Repository Structure

```text
aurora-gnome-desktop/
├── install.sh                  # Portable installer ($HOME-safe, automatic backups)
├── uninstall.sh                # Clean uninstaller
├── assets/                     # Screenshots & demo GIFs (see assets/README.md)
├── extensions/
│   └── aurora-bar@phel/        # GNOME Shell 49–51 transparent bar + MPRIS + dynamic CSS
├── scripts/
│   ├── antigravity_widget.sh   # Top-left pinned Alacritty + Antigravity CLI widget
│   ├── antigravity_widget_loop.sh
│   ├── terminal_widget.sh      # Bottom-left pinned Alacritty + interactive Zsh widget
│   └── spotify_widget/
│       ├── widget.py           # PyQt5 synced lyrics + album-art dynamic color engine
│       ├── visualizer.py       # PyQt5 + Cava 60 FPS audio visualizer
│       ├── alacritty_colors.toml
│       ├── spotify_theme.json
│       └── agy_widget_settings.json
├── config/
│   ├── autostart/              # .desktop autostart templates
│   ├── systemd/                # systemd --user services (Restart=always)
│   ├── gnome/                  # Reference dconf settings (interface, WM, lockscreen)
│   ├── hidamari/               # Example Hidamari config.json
│   ├── qt5ct/                  # Dark Qt5 Fusion styling
│   └── fastfetch/              # Fastfetch module configuration
└── docs/
    ├── en/                     # Full English documentation
    └── es/                     # Full Spanish documentation
```

---

## Uninstall

```bash
./uninstall.sh
```

---

## License

Released under the [MIT License](LICENSE).
