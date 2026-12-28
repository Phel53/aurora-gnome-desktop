# 03 — Widget & GNOME Extension Development Guide

This guide explains **how each widget and GNOME Shell extension in this repository was engineered from scratch**, why specific technical choices were made, and how you can modify them or build brand-new widgets that plug into the same reactive theme system.

---

## Part 1: Building Transparent PyQt5 Desktop Widgets (`widget.py`)

Location: [`scripts/spotify_widget/widget.py`](../../scripts/spotify_widget/widget.py)

### 1.1 Forcing XWayland & Creating a Frameless Transparent Window

On GNOME Wayland, native Wayland Qt windows cannot programmatically position themselves with `move(x, y)`. Setting `QT_QPA_PLATFORM=xcb` **before importing Qt** routes the widget cleanly through XWayland:

```python
import os
os.environ["QT_QPA_PLATFORM"] = "xcb"

from PyQt5.QtWidgets import QApplication, QWidget
from PyQt5.QtCore import Qt
```

Next, remove window decorations, exclude the widget from the taskbar/Alt+Tab (`Qt.Tool`), and enable per-pixel alpha transparency:

```python
flags = Qt.FramelessWindowHint | Qt.Tool
self.setWindowFlags(flags)
self.setAttribute(Qt.WA_TranslucentBackground)
self.resize(520, 150)

# Alpha=1 (nearly invisible) ensures mouse events still hit the widget for dragging
self.setStyleSheet("SpotifyLyricsWidget { background-color: rgba(0, 0, 0, 1); }")
```

> **Pro tip:** Adding a `QGraphicsDropShadowEffect` with `QColor(0, 0, 0, 230)` to every `QLabel` guarantees crisp readability over both dark and bright video wallpaper scenes.

### 1.2 Making the Widget Draggable & Closable

```python
def mousePressEvent(self, event):
    if event.button() == Qt.LeftButton:
        if self.windowHandle() and self.windowHandle().startSystemMove():
            return
        self.old_pos = event.globalPos()
    elif event.button() == Qt.RightButton:
        self.close()
```

### 1.3 Fetching Synced Lyrics from LRCLIB

To keep the UI at 60 FPS without stuttering on network calls, song metadata changes trigger a background `threading.Thread`:

1. Call `https://lrclib.net/api/get?artist_name=...&track_name=...` using Python's built-in `urllib.request` (zero external `pip` dependencies!).
2. Parse the standard LRC format (`[mm:ss.xx] Lyric line`) into a sorted list of `(seconds, text)` tuples:
   ```python
   patron = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)")
   ```
3. Every `400ms` (`QTimer`), read `playerctl -p spotify position`, find the latest timestamp `<= position`, and display both the current line (colored with `self.color_dinamico`) and the upcoming line (subtle translucent white).

### 1.4 Extracting a Vibrant Accent Color & Generating an HSV Palette

When a track changes, `extraer_color_portada(url_portada)`:
1. Rewrites legacy Spotify cover URLs (`open.spotify.com/image/` → `i.scdn.co/image/`).
2. Loads the bytes into a `QImage` and downscales to `20×20` (`Qt.SmoothTransformation`) — only 400 pixels to scan, taking <1 ms!
3. Scores every pixel with `score = saturation * (value / 255.0)` while ignoring dark pixels (`v <= 60`).
4. Clamps saturation (`<= 220`) and boosts value (`>= 225`) so the accent is vibrant yet readable on black backgrounds.

From that single HSV hue `h`, `generar_paleta_dinamica(hex_color)` creates a full cohesive theme by shifting hue slightly (`±12°` to `±22°`) and tuning saturation/value for foreground, muted text, borders, selection backgrounds, and all 16 ANSI colors.

### 1.5 Atomic File Writes (Avoiding Flicker & Parse Errors)

Both Alacritty and `aurora-bar@phel` watch files on disk. Writing directly to a file can momentarily truncate it and trigger a JSON/TOML parse error. Instead, always write to a sibling `.tmp` file and replace atomically:

```python
def _escribir_atomico(self, ruta, contenido):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = f"{ruta}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(contenido)
    os.replace(tmp, ruta)
```

---

## Part 2: Building the 60 FPS Cava Audio Visualizer (`visualizer.py`)

Location: [`scripts/spotify_widget/visualizer.py`](../../scripts/spotify_widget/visualizer.py)

### 2.1 Piping Live Spectrum Data from Cava

Cava supports a `raw` output mode that streams semicolon-separated bar heights (`0`–`100`) to stdout at 60 FPS:

```ini
[general]
framerate = 60
bars = 32
[output]
method = raw
raw_target = /dev/stdout
data_format = ascii
ascii_max_range = 100
```

A daemon thread spawns `subprocess.Popen(["cava", "-p", self.cava_cfg], stdout=subprocess.PIPE, text=True)` and continuously updates `self.barras = [int(x) for x in line.split(";")]`.

### 2.2 Smooth Rendering with `QPainter`

A `16ms` `QTimer` (~60 FPS) calls `self.update()`, invoking `paintEvent`:

```python
painter = QPainter(self)
painter.setRenderHint(QPainter.Antialiasing)
painter.fillRect(self.rect(), QColor(0, 0, 0, 1))  # Clickable transparent canvas

for i, valor in enumerate(self.barras):
    altura = max(3, (valor / 100.0) * (self.height() - 10))
    rect = QRectF(x, self.height() - altura, ancho_barra, altura)
    painter.drawRoundedRect(rect, 3, 3)
```

### 2.3 Auto-Hiding & Anchoring Above Lyrics

A separate `1500ms` timer checks `playerctl -p spotify metadata mpris:artUrl`:
- If Spotify is running, the widget shows itself, anchors directly above the lyrics widget (`y = screen.bottom() - height - 175`), and updates its bar color whenever the cover URL changes.
- If Spotify closes (`CalledProcessError`), the widget hides cleanly.
- On close (`closeEvent`), it terminates the child `cava` process to prevent orphans.

---

## Part 3: Pinning Alacritty Terminals to the Desktop Layer

Locations:
- [`scripts/antigravity_widget.sh`](../../scripts/antigravity_widget.sh) + [`scripts/antigravity_widget_loop.sh`](../../scripts/antigravity_widget_loop.sh)
- [`scripts/terminal_widget.sh`](../../scripts/terminal_widget.sh)

This pattern lets you embed **any CLI application** (`zsh`, `agy`, `btop`, `fastfetch`, `tmux`, `cmatrix`, etc.) directly onto your GNOME Wayland wallpaper!

### 3.1 Launch Alacritty on XWayland with a Unique `WM_CLASS`

```bash
env -u WAYLAND_DISPLAY alacritty \
  --class=terminal_widget \
  --config-file "$HOME/.scripts/spotify_widget/alacritty_colors.toml" \
  -o 'window.decorations="None"' \
  -o 'window.opacity=0.78' \
  -o 'font.normal.family="Hack"' \
  -o 'font.size=10' \
  -o 'keyboard.bindings=[{key="Q",mods="Super",action="None"},{key="W",mods="Super",action="None"}]' \
  -e bash -c 'while true; do zsh -i; clear; done' &
```

Key flags explained:
- `env -u WAYLAND_DISPLAY`: forces XWayland so `xprop` and `wmctrl` can control window placement and stacking.
- `--class=terminal_widget`: gives the window a unique identifier so `wmctrl -lxp` never touches your regular Alacritty windows.
- `keyboard.bindings`: blocks accidental close shortcuts (`Super+Q`, `Super+W`).
- `--config-file .../alacritty_colors.toml`: enables instant color updates whenever `widget.py` rewrites the TOML file.

### 3.2 Dynamic Split Sizing Using `_NET_WORKAREA`

Instead of hardcoding pixel heights that break on different monitors or top-bar sizes, query X11's workarea:

```bash
wa_line=$(xprop -root _NET_WORKAREA | awk -F'= ' '{print $2}' | tr ',' ' ')
read -r wa_x wa_y wa_w wa_h _ <<< "$wa_line"
top_h=$(( wa_h / 2 ))
bot_h=$(( wa_h - top_h ))
```

### 3.3 Locking Window Hints with `xprop` & `wmctrl`

Once the window ID (`wid`) appears in `wmctrl -lxp`, apply four EWMH/Motif rules **twice** (with a short `0.4s`–`0.5s` delay so Mutter respects them after initial mapping animations):

```bash
# 1. Disable decorations, close (Alt+F4), minimize, maximize, and move
xprop -id "$wid" -f _MOTIF_WM_HINTS 32c -set _MOTIF_WM_HINTS "3, 0, 0, 0, 0"

# 2. Mark as utility widget rather than standard application window
xprop -id "$wid" -f _NET_WM_WINDOW_TYPE 32a -set _NET_WM_WINDOW_TYPE "_NET_WM_WINDOW_TYPE_UTILITY"

# 3. Hide from Dock, Alt+Tab, and Activities Overview (max 2 states per wmctrl call)
wmctrl -i -r "$wid" -b add,skip_taskbar,skip_pager

# 4. Pin to all workspaces (sticky) and keep below regular apps (below)
wmctrl -i -r "$wid" -b add,sticky,below

# 5. Snap to exact geometry: gravity,x,y,width,height
wmctrl -i -r "$wid" -e "0,${tx},${ty},624,${th}"
```

### 3.4 Making Widgets Self-Healing with `systemd --user`

Wrapping each script in a `systemd --user` unit (`Restart=always`, `RestartSec=1`, `KillMode=control-group`) ensures that if a terminal exits or crashes, it restarts cleanly within 1 second — and `KillMode=control-group` guarantees stopping the service cleanly terminates both bash and Alacritty without leaving zombies.

---

## Part 4: Building the GNOME Shell 49–51 Extension (`aurora-bar@phel`)

Location: [`extensions/aurora-bar@phel/`](../../extensions/aurora-bar@phel/)

Modern GNOME Shell (45+) uses standard **ECMAScript Modules (ESM)** and `gi://` imports. The extension is cleanly split into 4 focused modules:

| File | Responsibility |
| --- | --- |
| [`metadata.json`](../../extensions/aurora-bar@phel/metadata.json) | Extension UUID (`aurora-bar@phel`), name, and supported `shell-version` (`49`, `50`, `51`). |
| [`extension.js`](../../extensions/aurora-bar@phel/extension.js) | Lifecycle entry point (`enable()` / `disable()`). Adds `.aurora-panel` and `.aurora-dynamic` classes to `Main.panel`, initializes `ThemeManager`, and mounts `MusicPillIndicator` in the center box (`Main.panel.addToStatusArea(..., 1, 'center')`). |
| [`mprisManager.js`](../../extensions/aurora-bar@phel/mprisManager.js) | Pure D-Bus MPRIS2 controller built with `Gio.DBusProxy.makeProxyWrapper`. Discovers all active `org.mpris.MediaPlayer2.*` players, tracks `NameOwnerChanged`, unpacks metadata (`xesam:title`, `xesam:artist`, `xesam:album`), and supports switching between multiple players. |
| [`musicPill.js`](../../extensions/aurora-bar@phel/musicPill.js) | `PanelMenu.Button` subclass displaying the song title and direct 1-click Prev / Play-Pause / Next buttons right on the bar (disabling `this._clickGesture` so clicking media controls does not toggle the popup!), plus a translucent media card popover when clicking the track title. |
| [`themeManager.js`](../../extensions/aurora-bar@phel/themeManager.js) | Live dynamic CSS injector (details below). |
| [`stylesheet.css`](../../extensions/aurora-bar@phel/stylesheet.css) | Base geometry: 36px transparent top bar, zero-pill buttons, rounded 22px popovers, translucent cards. |

### 4.1 How Live Dynamic CSS Reloading Works in `themeManager.js`

GNOME Shell caches loaded `Gio.File` stylesheets by path. If you overwrite the same CSS path and reload it, GNOME may ignore the change. `ThemeManager` solves this elegantly with **ping-pong cache slots**:

1. Watches `~/.scripts/spotify_widget/spotify_theme.json` using `Gio.File.monitor_directory(WATCH_MOVES)` (debounced `80ms`) plus a lightweight `2s` mtime fallback poll.
2. Reads `colors.accent`, `colors.agentFg`, and `colors.hoverBg`, mixes the popover dark-glass background (`mixRgb(OBSIDIAN_RGB, hoverBase, 0.40)`), and computes accessible contrast text (`#080c10` vs `#ffffff`) based on perceived luminance.
3. Alternates writing the generated CSS between `~/.cache/aurora-bar/aurora-dynamic-0.css` and `aurora-dynamic-1.css`.
4. Loads the new `Gio.File` via `St.ThemeContext.get_for_stage(global.stage).get_theme().load_stylesheet(nextFile)` and unloads the previous file — producing an instant, flicker-free color transition across Quick Settings, notifications, calendar, and the music card.
5. Re-attaches the stylesheet automatically if the system theme context changes (`_onThemeContextChanged`), and cleans up all signals, timers, monitors, and stylesheets in `destroy()`.

### 4.2 Testing Your Own GNOME Shell Extension Changes Safely

On Wayland, you can test extension edits without logging out using a nested GNOME Shell window:

```bash
dbus-run-session -- gnome-shell --nested --wayland
```

And inspect real-time logs for `aurora-bar@phel` with:

```bash
journalctl -f -o cat /usr/bin/gnome-shell
```

---

## Part 5: Ideas for Extending or Creating Your Own Widgets

Because the color engine publishes standard JSON (`~/.scripts/spotify_widget/spotify_theme.json`) and TOML (`~/.scripts/spotify_widget/alacritty_colors.toml`), any new widget can join the ecosystem in 5 lines of code:

- **Swap the top-left widget to a system monitor:** edit `~/.scripts/antigravity_widget_loop.sh` to run `btop` or `htop` — it automatically inherits the pinned layout and Spotify colors!
- **Add a custom PyQt5 clock/weather widget:** copy the frameless XWayland boilerplate from `widget.py`, watch `spotify_theme.json` for `colors.accent`, and anchor it to the top-right corner (`x = screen.right() - width - 20`, `y = screen.top() + 20`).
- **Adjust widget size or opacity without editing scripts:** override environment variables in your `systemd --user` service (`Environment=WIDGET_WIDTH=540`, `Environment=WIDGET_OPACITY=0.85`, `Environment=WIDGET_FONT="Fira Code"`).
