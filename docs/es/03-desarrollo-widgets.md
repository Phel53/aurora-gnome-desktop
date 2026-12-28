# 03 — Guía de Desarrollo de Widgets y Extensión GNOME

Esta es la guía técnica paso a paso para entender **cómo fue programado cada widget y la extensión de GNOME Shell desde cero**, qué trucos hacen que todo funcione sobre Wayland y cómo puedes modificarlos o construir tus propios widgets reactivos.

---

## Parte 1: Cómo desarrollar widgets transparentes en PyQt5 (`widget.py`)

Archivo de referencia: [`scripts/spotify_widget/widget.py`](../../scripts/spotify_widget/widget.py)

### 1.1 Forzar XWayland y crear una ventana transparente sin bordes

En GNOME Wayland, una ventana Qt nativa no puede moverse a una coordenada `(x, y)` específica. Definir `QT_QPA_PLATFORM=xcb` **antes de importar `PyQt5`** hace que corra sobre XWayland con control total de posición:

```python
import os
os.environ["QT_QPA_PLATFORM"] = "xcb"

from PyQt5.QtWidgets import QApplication, QWidget
from PyQt5.QtCore import Qt
```

Luego configuramos una ventana sin bordes (`FramelessWindowHint`), fuera de la barra de tareas y Alt+Tab (`Tool`), y con fondo translúcido por píxel (`WA_TranslucentBackground`):

```python
flags = Qt.FramelessWindowHint | Qt.Tool
self.setWindowFlags(flags)
self.setAttribute(Qt.WA_TranslucentBackground)
self.resize(520, 150)

# Alpha=1 (casi invisible) mantiene el área sensible al ratón para poder arrastrarlo
self.setStyleSheet("SpotifyLyricsWidget { background-color: rgba(0, 0, 0, 1); }")
```

> **Truco de legibilidad:** aplica un `QGraphicsDropShadowEffect` con sombra negra (`QColor(0, 0, 0, 230)`) a cada `QLabel`. Así el texto se lee perfecto tanto sobre escenas oscuras como claras del fondo de video.

### 1.2 Hacer el widget arrastrable y cerrable con el ratón

```python
def mousePressEvent(self, event):
    if event.button() == Qt.LeftButton:
        if self.windowHandle() and self.windowHandle().startSystemMove():
            return
        self.old_pos = event.globalPos()
    elif event.button() == Qt.RightButton:
        self.close()
```

- **Clic izquierdo:** permite mover el widget libremente.
- **Clic derecho:** lo cierra limpiamente.

### 1.3 Obtener letras sincronizadas desde LRCLIB sin congelar la UI

Para evitar bloqueos de red en la interfaz, cuando cambia la canción se lanza un `threading.Thread`:

1. Se consulta la API gratuita de **LRCLIB** usando únicamente `urllib.request` de la biblioteca estándar de Python (sin necesitar `pip install requests`):
   ```python
   params = urllib.parse.urlencode({"artist_name": artista, "track_name": titulo})
   url = f"https://lrclib.net/api/get?{params}"
   ```
2. Se parsea el formato LRC (`[mm:ss.xx] Línea de letra`) con una expresión regular a una lista de tuplas `(segundos, texto)`:
   ```python
   patron = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)")
   ```
3. Un `QTimer` cada `400ms` consulta `playerctl -p spotify position`, busca la última marca de tiempo `<= position` y muestra la línea actual (con el color dinámico de la portada) más la siguiente línea en blanco semitransparente.

### 1.4 Extraer el color vibrante de la portada y generar la paleta HSV

En `extraer_color_portada(url_portada)`:
1. Convierte URLs antiguas de Spotify (`open.spotify.com/image/` → `i.scdn.co/image/`).
2. Carga la imagen en un `QImage` y la escala a `20×20` (`Qt.SmoothTransformation`): solo recorre 400 píxeles, tardando menos de 1 ms.
3. Calcula para cada píxel `puntaje = saturación * (valor / 255.0)` ignorando píxeles oscuros (`v <= 60`).
4. Ajusta saturación (`min(s, 220)`) y luminosidad (`max(v, 225)`) para obtener un color vivo pero legible sobre fondos negros (o `#FFFFFF` si la portada es gris/blanca con `s < 35`).

Con ese único tono HSV (`h`), `generar_paleta_dinamica(hex_color)` deriva una paleta completa de 20 colores (acento, texto principal, enlaces, bordes, selección y 16 colores ANSI rotando el matiz entre ±12° y ±22°).

### 1.5 Escritura atómica para evitar parpadeos o errores de parseo

Como Alacritty y la extensión de GNOME vigilan los archivos en disco en tiempo real, nunca se debe escribir directamente sobre el destino. Siempre escribimos en `<ruta>.tmp` y reemplazamos atómicamente:

```python
def _escribir_atomico(self, ruta, contenido):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = f"{ruta}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(contenido)
    os.replace(tmp, ruta)
```

---

## Parte 2: Cómo desarrollar el visualizador de audio con Cava (`visualizer.py`)

Archivo de referencia: [`scripts/spotify_widget/visualizer.py`](../../scripts/spotify_widget/visualizer.py)

### 2.1 Leer el espectro de audio en tiempo real desde Cava

Cava permite emitir las alturas de las barras en formato ASCII por `stdout` a 60 FPS generando una configuración temporal en `/tmp/cava_widget_config`:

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

Un hilo daemon lanza `subprocess.Popen(["cava", "-p", self.cava_cfg], stdout=subprocess.PIPE, text=True)` y actualiza continuamente el arreglo `self.barras` con los 32 valores (`0`–`100`).

### 2.2 Dibujar las barras a ~60 FPS con `QPainter`

Un `QTimer` cada `16ms` llama a `self.update()`, disparando `paintEvent`:

```python
painter = QPainter(self)
painter.setRenderHint(QPainter.Antialiasing)
painter.fillRect(self.rect(), QColor(0, 0, 0, 1))

for i, valor in enumerate(self.barras):
    altura = max(3, (valor / 100.0) * (self.height() - 10))
    rect = QRectF(x, self.height() - altura, ancho_barra, altura)
    painter.drawRoundedRect(rect, 3, 3)
```

- Dejar una altura mínima de `3px` produce una línea base elegante cuando hay silencio entre canciones.
- Al cerrarse (`closeEvent`), termina explícitamente `self.proc_cava.terminate()` para no dejar procesos huérfanos.

---

## Parte 3: Cómo fijar cualquier terminal/CLI al fondo del escritorio

Archivos de referencia:
- [`scripts/antigravity_widget.sh`](../../scripts/antigravity_widget.sh) + [`scripts/antigravity_widget_loop.sh`](../../scripts/antigravity_widget_loop.sh)
- [`scripts/terminal_widget.sh`](../../scripts/terminal_widget.sh)

Esta técnica te permite incrustar **cualquier programa de consola** (`zsh`, `agy`, `btop`, `fastfetch`, `tmux`, `cmatrix`, etc.) sobre tu fondo animado de GNOME Wayland.

### 3.1 Lanzar Alacritty en XWayland con una clase única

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

Claves importantes:
- `env -u WAYLAND_DISPLAY`: fuerza XWayland para habilitar el control de ventana con `xprop` y `wmctrl`.
- `--class=terminal_widget`: permite identificar únicamente esa ventana sin afectar a tus otras ventanas de Alacritty.
- `keyboard.bindings`: desactiva `Super+Q` y `Super+W` para evitar cerrar el widget por accidente.
- `--config-file .../alacritty_colors.toml`: activa el cambio de color en caliente al instante.

### 3.2 Calcular automáticamente mitad superior / mitad inferior

En lugar de fijar alturas estáticas que se rompen en otros monitores, se lee `_NET_WORKAREA` del servidor X:

```bash
wa_line=$(xprop -root _NET_WORKAREA | awk -F'= ' '{print $2}' | tr ',' ' ')
read -r wa_x wa_y wa_w wa_h _ <<< "$wa_line"
top_h=$(( wa_h / 2 ))
bot_h=$(( wa_h - top_h ))
```

### 3.3 Anclar la ventana con `xprop` y `wmctrl`

Una vez obtenido el ID (`wid`) mediante `wmctrl -lxp`, aplicamos las propiedades **dos veces** (con una breve pausa de `0.4s`–`0.5s` para que Mutter no las revierta al terminar la animación de mapeo):

```bash
# 1. Quitar bordes y deshabilitar cierre (Alt+F4), minimizar, maximizar y mover
xprop -id "$wid" -f _MOTIF_WM_HINTS 32c -set _MOTIF_WM_HINTS "3, 0, 0, 0, 0"

# 2. Marcar como ventana de utilidad/widget
xprop -id "$wid" -f _NET_WM_WINDOW_TYPE 32a -set _NET_WM_WINDOW_TYPE "_NET_WM_WINDOW_TYPE_UTILITY"

# 3. Ocultar del dock, Alt+Tab y Vista de Actividades (máx. 2 banderas por llamada)
wmctrl -i -r "$wid" -b add,skip_taskbar,skip_pager

# 4. Fijar en todos los escritorios (sticky) y debajo de las apps normales (below)
wmctrl -i -r "$wid" -b add,sticky,below

# 5. Encajar en geometría exacta: gravedad,x,y,ancho,alto
wmctrl -i -r "$wid" -e "0,${tx},${ty},624,${th}"
```

### 3.4 Supervisión y reinicio automático con `systemd --user`

Cada script corre dentro de un servicio de usuario (`Restart=always`, `RestartSec=1`, `KillMode=control-group`):
- Si el proceso se cierra o falla, se relanza solo en 1 segundo.
- Al detener el servicio (`systemctl --user stop ...`), `KillMode=control-group` mata limpiamente tanto el script como la instancia de Alacritty.

---

## Parte 4: Cómo desarrollar la extensión de GNOME Shell (`aurora-bar@phel`)

Carpeta de referencia: [`extensions/aurora-bar@phel/`](../../extensions/aurora-bar@phel/)

GNOME Shell 45+ utiliza **ES Modules (ESM)** estándar con importaciones `gi://`. La extensión se divide en 4 módulos con responsabilidades claras:

| Archivo | Responsabilidad |
| --- | --- |
| [`metadata.json`](../../extensions/aurora-bar@phel/metadata.json) | Define el UUID (`aurora-bar@phel`), descripción y versiones compatibles (`49`, `50`, `51`). |
| [`extension.js`](../../extensions/aurora-bar@phel/extension.js) | Ciclo de vida `enable()` / `disable()`. Añade `.aurora-panel` y `.aurora-dynamic` a `Main.panel`, inicia `ThemeManager` e inserta `MusicPillIndicator` en el centro del panel (`Main.panel.addToStatusArea(..., 1, 'center')`). |
| [`mprisManager.js`](../../extensions/aurora-bar@phel/mprisManager.js) | Controlador MPRIS2 sobre D-Bus usando `Gio.DBusProxy.makeProxyWrapper`. Descubre reproductores `org.mpris.MediaPlayer2.*`, escucha `NameOwnerChanged`, extrae metadatos (`xesam:title`, `xesam:artist`, `xesam:album`) y soporta cambiar entre varios reproductores activos. |
| [`musicPill.js`](../../extensions/aurora-bar@phel/musicPill.js) | Subclase de `PanelMenu.Button` que muestra el título y botones directos de 1 clic (`Anterior`, `Play/Pausa`, `Siguiente`) desactivando `this._clickGesture` para que pulsar los controles no abra el menú desplegable; al hacer clic en el título se despliega la tarjeta translúcida. |
| [`themeManager.js`](../../extensions/aurora-bar@phel/themeManager.js) | Motor de inyección dinámica de CSS (explicado abajo). |
| [`stylesheet.css`](../../extensions/aurora-bar@phel/stylesheet.css) | Geometría base: barra transparente de `36px`, botones sin círculos ni bordes, popovers redondeados de `22px` y tarjetas translúcidas. |

### 4.1 Cómo funciona la recarga de CSS en vivo en `themeManager.js`

GNOME Shell cachea las hojas de estilo por ruta de archivo `Gio.File`. Si sobrescribes el mismo archivo CSS y vuelves a cargarlo, puede ignorarlo. `ThemeManager` resuelve esto con un **doble buffer (ping-pong) de archivos CSS**:

1. Vigila `~/.scripts/spotify_widget/spotify_theme.json` con `Gio.File.monitor_directory(WATCH_MOVES)` (con debounce de `80ms`) más una comprobación ligera de `mtime` cada `2s`.
2. Lee `colors.accent`, `colors.agentFg` y `colors.hoverBg`, mezcla el fondo oscuro translúcido del popover (`mixRgb(OBSIDIAN_RGB, hoverBase, 0.40)`) y calcula automáticamente si el texto sobre el acento debe ser oscuro (`#080c10`) o blanco (`#ffffff`) según luminancia.
3. Alterna la escritura del CSS generado entre `~/.cache/aurora-bar/aurora-dynamic-0.css` y `aurora-dynamic-1.css`.
4. Carga el nuevo archivo con `St.ThemeContext.get_for_stage(global.stage).get_theme().load_stylesheet(nextFile)` y descarga el anterior, cambiando el color de Quick Settings, calendario, notificaciones y tarjeta musical sin parpadeos.
5. Si cambia el tema del sistema (`_onThemeContextChanged`), reinyecta la hoja activa; al deshabilitar la extensión (`destroy()`), desconecta todas las señales, timers y monitores.

### 4.2 Probar tus cambios de extensión sin cerrar sesión

En Wayland puedes probar ediciones de `aurora-bar@phel` dentro de una ventana anidada de GNOME Shell:

```bash
dbus-run-session -- gnome-shell --nested --wayland
```

Y ver los logs de la extensión en tiempo real con:

```bash
journalctl -f -o cat /usr/bin/gnome-shell
```

---

## Parte 5: Cómo crear tus propios widgets integrados

Como el motor de color escribe archivos estándar (`~/.scripts/spotify_widget/spotify_theme.json` y `~/.scripts/spotify_widget/alacritty_colors.toml`), puedes sumar nuevos widgets en minutos:

- **Cambiar el widget superior izquierdo por un monitor de recursos:** edita `~/.scripts/antigravity_widget_loop.sh` para ejecutar `btop` o `htop`; heredará automáticamente la posición fija y los colores de Spotify.
- **Crear un widget PyQt5 de reloj o clima:** reutiliza la plantilla XWayland + `WA_TranslucentBackground` de `widget.py`, lee `colors.accent` de `spotify_theme.json` y posiciónalo arriba a la derecha (`x = pantalla.right() - ancho - 20`, `y = pantalla.top() + 20`).
- **Ajustar ancho, opacidad o fuente sin tocar el código:** define variables de entorno en los archivos `.service` de `systemd --user` (`Environment=WIDGET_WIDTH=540`, `Environment=WIDGET_OPACITY=0.85`, `Environment=WIDGET_FONT="Fira Code"`).
