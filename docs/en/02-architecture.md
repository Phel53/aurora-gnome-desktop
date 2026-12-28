# 02 — Desktop Architecture & Reactive Pipeline

Understanding how all layers interact makes it easy to customize, debug, or extend the desktop with your own widgets.

---

## 1. Visual Z-Order (Desktop Stacking Layers)

From back to front, the desktop is organized into five distinct visual layers:

```text
┌──────────────────────────────────────────────────────────┐
│ Layer 5: GNOME Shell Top Bar (aurora-bar@phel)           │  Transparent, pill-free, MPRIS music pill
├──────────────────────────────────────────────────────────┤
│ Layer 4: Regular Application Windows                     │  Browsers, VS Code, Spotify, etc.
├──────────────────────────────────────────────────────────┤
│ Layer 3: Floating Transparent Widgets (bottom-right)     │  visualizer.py (Cava) + widget.py (Lyrics)
├──────────────────────────────────────────────────────────┤
│ Layer 2: Pinned Desktop Layer Windows (left column)      │  Alacritty (agy_widget top, terminal_widget bottom)
│          [_NET_WM_STATE_BELOW + STICKY + SKIP_TASKBAR]   │
├──────────────────────────────────────────────────────────┤
│ Layer 1: Hidamari Live Video Wallpaper                   │  Looping MP4 on desktop layer
└──────────────────────────────────────────────────────────┘
```

Because **Layer 2** uses `wmctrl` (`below` + `sticky`), the two left-side Alacritty terminals sit **above** Hidamari's video wallpaper, remain visible across every workspace, never appear in Alt+Tab or the Activities overview, and automatically stay **behind** any normal application you open.

---

## 2. Screen Layout Geometry (1920×1080 Reference)

```text
+----------------------------------------------------------------------+
|  Activities            [ 14:32  |  Song Title | ◄ ❚❚ ► ]     Sys     |  36px Aurora Bar
+----------------------+-----------------------------------------------+
|                      |                                               |
|  agy_widget          |                                               |
|  Alacritty (XWayland)|                                               |
|  624px × (work_h/2)  |             Hidamari Video Wallpaper          |
|  opacity: 0.78       |             (clean open center area)          |
|                      |                                               |
+----------------------+                                               |
|                      |                        +-------------------+  |
|  terminal_widget     |                        | visualizer.py     |  |
|  Alacritty (XWayland)|                        | 480×110 (32 bars) |  |
|  624px × (work_h/2)  |                      +---------------------+  |
|  opacity: 0.78       |                      | widget.py (Lyrics)  |  |
|                      |                      | 520×150             |  |
+----------------------+----------------------+---------------------+--+
```

- Left column width is configurable via `WIDGET_WIDTH` (default `624px`).
- Left column heights are computed dynamically at launch from `xprop -root _NET_WORKAREA`, so the top bar height and screen resolution are respected automatically.
- Right widgets (`widget.py` and `visualizer.py`) query `QApplication.primaryScreen().availableGeometry()` to anchor themselves to the bottom-right corner and auto-hide whenever Spotify is closed.

---

## 3. Event-Driven Reactive Color Pipeline

Instead of running a heavy daemon or polling GNOME Shell with external scripts, **`widget.py` acts as the single producer** of the song palette, and every consumer reloads natively:

1. **Detection (`400ms` timer in `widget.py`):**
   - Queries `playerctl -p spotify metadata title/artist` and `position`.
   - When `artist — title` changes, spawns a background thread so the UI never freezes.
2. **Color Extraction (`extraer_color_portada`):**
   - Downloads `mpris:artUrl` (rewriting legacy `open.spotify.com/image/` URLs to `i.scdn.co/image/`).
   - Downscales the cover to `20×20` pixels and scores each pixel by `saturation × (value / 255)` (ignoring dark pixels with `v <= 60`).
   - Normalizes saturation (`<= 220`) and brightness (`>= 225`) so text and highlights always remain legible over dark translucent surfaces (falling back to `#FFFFFF` for monochrome covers with `s < 35`).
3. **Harmonized HSV Palette (`generar_paleta_dinamica`):**
   - Derives 20 coordinated tokens (`accent`, `fg`, `agent_fg`, `link`, `border`, `selection`, `hover_bg`, and a full 16-color ANSI palette rotated cleanly around the accent hue ±12°–22°).
4. **Atomic Fan-Out (`_escribir_atomico`):**
   - Writes to `<file>.tmp` and calls `os.replace()` so readers never observe a half-written TOML/JSON file.
   - **Alacritty** watches `alacritty_colors.toml` via `live_config_reload = true` and repaints both pinned terminals instantaneously.
   - **`aurora-bar@phel`'s `ThemeManager`** watches `~/.scripts/spotify_widget/spotify_theme.json` using `Gio.FileMonitor` (with an `80ms` debounce and `2s` mtime fallback), generates a CSS stylesheet in `~/.cache/aurora-bar/aurora-dynamic-{0,1}.css`, and hot-swaps it on `St.ThemeContext`.
   - **Antigravity CLI** reads `~/.gemini/antigravity-cli/themes/spotify.json`.
   - **GNOME Terminal** receives a live `dconf load /org/gnome/terminal/legacy/profiles:/:<default-uuid>/` update.

---

## 4. Why XWayland Is Used for the Pinned Widgets

Under pure Wayland, clients are intentionally prevented from positioning themselves at arbitrary `(x, y)` coordinates or setting EWMH window manager hints like `_NET_WM_STATE_BELOW`, `_NET_WM_STATE_STICKY`, and `_NET_WM_STATE_SKIP_TASKBAR`.

To achieve true Rainmeter/Conky-style pinned desktop widgets on **GNOME Wayland** without writing a custom Wayland layer-shell compositor:

- **PyQt5 widgets** set `os.environ["QT_QPA_PLATFORM"] = "xcb"` before initializing `QApplication`, allowing exact bottom-right `self.move(x, y)` placement and `Qt.FramelessWindowHint | Qt.Tool`.
- **Alacritty widgets** launch with `env -u WAYLAND_DISPLAY alacritty ...`, forcing XWayland so `xprop` and `wmctrl` can strip window decorations, disable Alt+F4, pin them below normal windows, and snap them pixel-perfectly to the left half of `_NET_WORKAREA`.

---

## 5. Session Startup & Self-Healing Supervision

```mermaid
sequenceDiagram
    participant GNOME as GNOME Session Autostart
    participant SYS as systemd --user
    participant SP as Spotify & Hidamari
    participant W as PyQt5 Widgets
    participant SH as Alacritty Scripts

    GNOME->>SP: Launch Hidamari (-b) & Spotify
    GNOME->>W: Launch widget.py & visualizer.py
    GNOME->>SYS: systemctl --user start antigravity-widget & terminal-widget
    SYS->>SH: Run antigravity_widget.sh & terminal_widget.sh
    SH->>SH: Wait for Spotify on first boot (boot marker)
    SH->>SH: Launch Alacritty (XWayland) + apply xprop/wmctrl twice
    Note over SYS,SH: If a widget crashes or is killed, Restart=always brings it back in 1s
```
