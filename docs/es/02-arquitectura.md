# 02 — Arquitectura del Escritorio y Pipeline Reactivo

Entender cómo se apilan y comunican las piezas del escritorio te permitirá personalizarlo, depurarlo o crear nuevos widgets sin romper nada.

---

## 1. Capas visuales (Z-Order del escritorio)

De atrás hacia adelante, el escritorio está organizado en 5 capas:

```text
┌──────────────────────────────────────────────────────────┐
│ Capa 5: Barra superior GNOME Shell (aurora-bar@phel)     │  Transparente, sin píldoras, controlador MPRIS
├──────────────────────────────────────────────────────────┤
│ Capa 4: Ventanas normales de aplicaciones                │  Navegador, VS Code, Spotify, etc.
├──────────────────────────────────────────────────────────┤
│ Capa 3: Widgets flotantes transparentes (abajo-derecha)  │  visualizer.py (Cava) + widget.py (Letras)
├──────────────────────────────────────────────────────────┤
│ Capa 2: Ventanas fijadas al escritorio (columna izq.)    │  Alacritty (agy_widget arriba, terminal_widget abajo)
│         [_NET_WM_STATE_BELOW + STICKY + SKIP_TASKBAR]    │
├──────────────────────────────────────────────────────────┤
│ Capa 1: Fondo animado de Hidamari                        │  Video MP4 en bucle sobre la capa de fondo
└──────────────────────────────────────────────────────────┘
```

Gracias a que la **Capa 2** usa `wmctrl` (`below` + `sticky`), las dos terminales Alacritty de la izquierda se dibujan **encima** del video de Hidamari, permanecen visibles en todos los escritorios virtuales, no ensucian Alt+Tab ni la Vista de Actividades y siempre quedan **detrás** de cualquier aplicación normal que abras.

---

## 2. Distribución en pantalla (referencia 1920×1080)

```text
+----------------------------------------------------------------------+
|  Actividades           [ 14:32  |  Canción  | ◄ ❚❚ ► ]       Sys     |  Barra Aurora 36px
+----------------------+-----------------------------------------------+
|                      |                                               |
|  agy_widget          |                                               |
|  Alacritty (XWayland)|                                               |
|  624px × (alto/2)    |             Fondo animado Hidamari            |
|  opacidad: 0.78      |             (zona central limpia)             |
|                      |                                               |
+----------------------+                                               |
|                      |                        +-------------------+  |
|  terminal_widget     |                        | visualizer.py     |  |
|  Alacritty (XWayland)|                        | 480×110 (32 bars) |  |
|  624px × (alto/2)    |                      +---------------------+  |
|  opacidad: 0.78      |                      | widget.py (Letras)  |  |
|                      |                      | 520×150             |  |
+----------------------+----------------------+---------------------+--+
```

- El ancho de la columna izquierda es configurable con `WIDGET_WIDTH` (`624px` por defecto).
- Las alturas de ambas mitades se calculan dinámicamente al arrancar leyendo `xprop -root _NET_WORKAREA`, respetando automáticamente la barra superior y la resolución del monitor.
- Los widgets de la derecha (`widget.py` y `visualizer.py`) leen `QApplication.primaryScreen().availableGeometry()` para anclarse abajo a la derecha y se ocultan solos cuando Spotify no está abierto.

---

## 3. Pipeline reactivo de colores (orientado a eventos)

En lugar de ejecutar scripts pesados en bucle modificando archivos de GNOME, **`widget.py` actúa como productor único de la paleta** y cada consumidor recarga de forma nativa:

1. **Detección (temporizador cada `400ms` en `widget.py`):**
   - Consulta `playerctl -p spotify metadata title/artist` y `position`.
   - Cuando cambia la clave `artista — título`, lanza un hilo en segundo plano (`threading.Thread`) para no congelar la interfaz.
2. **Extracción del color dominante (`extraer_color_portada`):**
   - Descarga la portada (`mpris:artUrl`), corrigiendo URLs heredadas `open.spotify.com/image/` → `i.scdn.co/image/`.
   - Reduce la imagen a `20×20` píxeles y puntúa cada píxel con `saturación × (brillo / 255)`, descartando píxeles muy oscuros (`v <= 60`).
   - Normaliza saturación (`<= 220`) y brillo (`>= 225`) para asegurar alta legibilidad sobre fondos oscuros (con fallback a `#FFFFFF` en portadas monocromáticas con `s < 35`).
3. **Generación de paleta HSV armonizada (`generar_paleta_dinamica`):**
   - A partir del tono base `h`, genera 20 tokens coordinados (`accent`, `fg`, `agent_fg`, `link`, `border`, `selection`, `hover_bg` y los 16 colores ANSI rotando ligeramente el matiz entre ±12° y ±22°).
4. **Distribución atómica (`_escribir_atomico`):**
   - Escribe primero a `<archivo>.tmp` y aplica `os.replace()` para evitar lecturas corruptas a medio escribir.
   - **Alacritty** detecta el cambio en `alacritty_colors.toml` con `live_config_reload = true` y repinta las dos terminales al instante.
   - **`ThemeManager` de `aurora-bar@phel`** vigila `~/.scripts/spotify_widget/spotify_theme.json` con `Gio.FileMonitor` (debounce `80ms` + fallback cada `2s`), genera un CSS en `~/.cache/aurora-bar/aurora-dynamic-{0,1}.css` y lo intercambia en caliente en `St.ThemeContext`.
   - **Antigravity CLI** recibe el tema actualizado en `~/.gemini/antigravity-cli/themes/spotify.json`.
   - **GNOME Terminal** se actualiza en vivo vía `dconf load /org/gnome/terminal/legacy/profiles:/:<perfil-default>/`.

---

## 4. Por qué los widgets usan XWayland en GNOME Wayland

En Wayland puro, por diseño de seguridad, las ventanas cliente no pueden posicionarse en coordenadas `(x, y)` exactas ni solicitar banderas EWMH como `_NET_WM_STATE_BELOW`, `_NET_WM_STATE_STICKY` o `_NET_WM_STATE_SKIP_TASKBAR`.

Para lograr widgets fijados al fondo del escritorio al estilo Rainmeter/Conky **sin abandonar GNOME Wayland**:

- **Los widgets PyQt5** definen `os.environ["QT_QPA_PLATFORM"] = "xcb"` antes de inicializar Qt, permitiendo posicionamiento exacto `self.move(x, y)` y ventanas `Qt.FramelessWindowHint | Qt.Tool`.
- **Los widgets de Alacritty** se lanzan con `env -u WAYLAND_DISPLAY alacritty ...`, forzando XWayland para que `xprop` y `wmctrl` puedan quitar los bordes, bloquear `Alt+F4`, anclarlos debajo de las ventanas normales y encajarlos al píxel en la columna izquierda.

---

## 5. Inicio de sesión y autorrecuperación (`systemd --user`)

```mermaid
sequenceDiagram
    participant GNOME as Autostart de GNOME
    participant SYS as systemd --user
    participant SP as Spotify e Hidamari
    participant W as Widgets PyQt5
    participant SH as Scripts Alacritty

    GNOME->>SP: Arranca Hidamari (-b) y Spotify
    GNOME->>W: Arranca widget.py y visualizer.py
    GNOME->>SYS: systemctl --user start antigravity-widget y terminal-widget
    SYS->>SH: Ejecuta antigravity_widget.sh y terminal_widget.sh
    SH->>SH: Espera a Spotify en el primer arranque (boot marker)
    SH->>SH: Lanza Alacritty (XWayland) y aplica xprop/wmctrl dos veces
    Note over SYS,SH: Si algún widget se cierra o falla, Restart=always lo revive en 1s
```
