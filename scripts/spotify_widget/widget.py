import sys
import subprocess
import urllib.request
import urllib.parse
import json
import re
import threading
import os
os.environ["QT_QPA_PLATFORM"] = "xcb"

from PyQt5.QtWidgets import QApplication, QWidget, QVBoxLayout, QLabel, QGraphicsDropShadowEffect
from PyQt5.QtCore import Qt, QTimer, QPoint
from PyQt5.QtGui import QFont, QColor, QImage

# --- PERSONALIZACIÓN ---
FUENTE = "Hack"         # Cambia esto por cualquier fuente instalada en tu Kali
SIEMPRE_ENCIMA = False  # Cambia a True si quieres que tape otras ventanas
# -----------------------

class SpotifyLyricsWidget(QWidget):
    def __init__(self):
        super().__init__()

        # Ventana sin bordes, fondo 100% transparente y fuera de la barra de tareas
        flags = Qt.FramelessWindowHint | Qt.Tool
        if SIEMPRE_ENCIMA:
            flags |= Qt.WindowStaysOnTopHint
        self.setWindowFlags(flags)
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.resize(520, 150)
        self.posicionar_abajo_derecha()
        self.setStyleSheet("SpotifyLyricsWidget { background-color: rgba(0, 0, 0, 1); }")

        # Estado
        self.old_pos = None
        self.cancion_actual = ""
        self.letras_sincronizadas = []
        self.letra_plana = ""
        self.color_dinamico = "#FFFFFF"
        self.buscando = False

        # Diseño vertical limpio
        layout = QVBoxLayout()
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(4)

        # 1. Canción y Artista
        self.lbl_info = QLabel("Spotify inactivo")
        self.lbl_info.setFont(QFont(FUENTE, 14, QFont.Bold))
        self.lbl_info.setAlignment(Qt.AlignCenter)
        self.lbl_info.setGraphicsEffect(self.crear_sombra())

        # 2. Línea actual de la letra (usa el color dinámico de la canción)
        self.lbl_actual = QLabel("Reproduce una canción...")
        self.lbl_actual.setFont(QFont(FUENTE, 11, QFont.Bold))
        self.lbl_actual.setWordWrap(True)
        self.lbl_actual.setAlignment(Qt.AlignCenter)
        self.lbl_actual.setGraphicsEffect(self.crear_sombra(radio=12))

        # 3. Siguiente línea
        self.lbl_siguiente = QLabel("")
        self.lbl_siguiente.setFont(QFont(FUENTE, 10))
        self.lbl_siguiente.setWordWrap(True)
        self.lbl_siguiente.setAlignment(Qt.AlignCenter)
        self.lbl_siguiente.setGraphicsEffect(self.crear_sombra(radio=8))

        layout.addWidget(self.lbl_info)
        layout.addWidget(self.lbl_actual)
        layout.addWidget(self.lbl_siguiente)
        self.setLayout(layout)

        self.aplicar_colores("#FFFFFF")

        # Temporizador para sincronizar cada 400ms
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.actualizar)
        self.timer.start(400)

    def posicionar_abajo_derecha(self):
        pantalla = QApplication.primaryScreen().availableGeometry()
        x = pantalla.right() - self.width() - 9   # Margen derecho
        y = pantalla.bottom() - self.height() - 20 # Margen inferior
        self.move(x, y)

    def crear_sombra(self, radio=10):
        """Agrega sombra negra al texto para que se lea sobre fondos claros u oscuros."""
        sombra = QGraphicsDropShadowEffect()
        sombra.setBlurRadius(radio)
        sombra.setColor(QColor(0, 0, 0, 230))
        sombra.setOffset(1, 2)
        return sombra

    def aplicar_colores(self, hex_color):
        self.lbl_info.setStyleSheet("color: rgba(255, 255, 255, 180);")
        self.lbl_actual.setStyleSheet(f"color: {hex_color};")
        self.lbl_siguiente.setStyleSheet("color: rgba(255, 255, 255, 130);")
        
    def generar_paleta_dinamica(self, hex_color):
        """Deriva tonos armonizados (claros, medios y oscuros) a partir del color de la portada."""
        base = QColor(hex_color)
        if not base.isValid():
            base = QColor("#FFFFFF")
        h, s, v, _ = base.getHsv()
        es_neutro = (h == -1 or s < 25)

        def tono(dh, sat, val):
            c = QColor()
            if es_neutro:
                c.setHsv(0, 0, max(0, min(255, int(val))))
            else:
                c.setHsv((h + dh) % 360, max(0, min(255, int(sat))), max(0, min(255, int(val))))
            return c.name()

        return {
            "accent": base.name(),
            "fg": tono(0, min(s, 45), 240),
            "user_fg": base.name(),
            "agent_fg": tono(12, max(int(s * 0.72), 40), 245),
            "link": tono(-12, min(s, 210), 248),
            "border": tono(0, min(s, 145), 115),
            "muted_fg": tono(0, min(s, 95), 165),
            "subtle_fg": tono(0, min(s, 85), 120),
            "selection": tono(0, min(s, 165), 72),
            "hover_bg": tono(0, min(s, 130), 42),
            "search_bg": tono(0, min(s, 185), 90),
            "search_focus_bg": tono(0, min(s, 210), 130),
            "ansi_black_bright": tono(0, min(s, 70), 110),
            "ansi_red": tono(-22, min(s, 200), 225),
            "ansi_green": tono(22, min(s, 180), 225),
            "ansi_yellow": tono(12, min(s, 195), 238),
            "ansi_blue": base.name(),
            "ansi_magenta": tono(-15, min(s, 210), 235),
            "ansi_cyan": tono(15, min(s, 190), 242),
            "ansi_white": tono(0, min(s, 35), 235),
        }

    def _escribir_atomico(self, ruta, contenido):
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = f"{ruta}.tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(contenido)
        os.replace(tmp, ruta)

    def actualizar_color_terminal(self, hex_color):
        p = self.generar_paleta_dinamica(hex_color)

        # 1. Actualizar Alacritty (con paleta ANSI armonizada)
        ruta_alacritty = os.path.expanduser("~/.scripts/spotify_widget/alacritty_colors.toml")
        contenido_alacritty = f"""[general]
live_config_reload = true

[colors.primary]
background = "#000000"
foreground = "{p['accent']}"

[colors.cursor]
text = "#000000"
cursor = "{p['accent']}"

[colors.normal]
black = "#101010"
red = "{p['ansi_red']}"
green = "{p['ansi_green']}"
yellow = "{p['ansi_yellow']}"
blue = "{p['ansi_blue']}"
magenta = "{p['ansi_magenta']}"
cyan = "{p['ansi_cyan']}"
white = "{p['ansi_white']}"

[colors.bright]
black = "{p['ansi_black_bright']}"
red = "{p['ansi_red']}"
green = "{p['ansi_green']}"
yellow = "{p['ansi_yellow']}"
blue = "{p['accent']}"
magenta = "{p['ansi_magenta']}"
cyan = "{p['ansi_cyan']}"
white = "#ffffff"
"""
        try:
            self._escribir_atomico(ruta_alacritty, contenido_alacritty)
        except Exception:
            pass

        # 2. Actualizar tema nativo de Antigravity CLI (se recarga en vivo)
        ruta_tema_local = os.path.expanduser("~/.scripts/spotify_widget/spotify_theme.json")
        ruta_tema_agy = os.path.expanduser("~/.gemini/antigravity-cli/themes/spotify.json")
        tema_agy = {
            "name": "spotify",
            "base": "dark",
            "paintScreen": False,
            "colors": {
                "fg": p["fg"],
                "accent": p["accent"],
                "border": p["border"],
                "cursor": p["accent"],
                "userFg": p["user_fg"],
                "agentFg": p["agent_fg"],
                "mutedFg": p["muted_fg"],
                "subtleFg": p["subtle_fg"],
                "link": p["link"],
                "selection": p["selection"],
                "hoverBg": p["hover_bg"],
                "searchBg": p["search_bg"],
                "searchFocusBg": p["search_focus_bg"],
                "diffGutter": p["subtle_fg"],
                "success": p["agent_fg"],
                "warning": p["ansi_yellow"],
            },
            "code": {
                "comment": p["subtle_fg"],
                "keyword": p["accent"],
                "string": p["ansi_green"],
                "number": p["ansi_yellow"],
                "function": p["link"],
            },
        }
        contenido_tema = json.dumps(tema_agy, indent=2) + "\n"
        for ruta_tema in (ruta_tema_local, ruta_tema_agy):
            try:
                self._escribir_atomico(ruta_tema, contenido_tema)
            except Exception:
                pass

        # 3. Actualizar GNOME Terminal en vivo vía dconf
        self.actualizar_gnome_terminal(p)

    def obtener_perfil_gnome_terminal(self):
        try:
            perfil = subprocess.check_output(
                ["gsettings", "get", "org.gnome.Terminal.ProfilesList", "default"],
                stderr=subprocess.DEVNULL,
            ).decode("utf-8").strip().strip("'\"")
            if perfil:
                return perfil
        except Exception:
            pass
        return "b1dcc9dd-5262-4d8d-a863-c897e6d979b9"

    def actualizar_gnome_terminal(self, p):
        perfil = self.obtener_perfil_gnome_terminal()
        paleta = [
            "#101010",
            p["ansi_red"],
            p["ansi_green"],
            p["ansi_yellow"],
            p["ansi_blue"],
            p["ansi_magenta"],
            p["ansi_cyan"],
            p["ansi_white"],
            p["ansi_black_bright"],
            p["ansi_red"],
            p["ansi_green"],
            p["ansi_yellow"],
            p["accent"],
            p["ansi_magenta"],
            p["ansi_cyan"],
            "#ffffff",
        ]
        paleta_dconf = "[" + ", ".join(f"'{c}'" for c in paleta) + "]"
        contenido_dconf = (
            "[/]\n"
            "use-theme-colors=false\n"
            "background-color='#000000'\n"
            f"foreground-color='{p['accent']}'\n"
            "bold-color-same-as-fg=true\n"
            "bold-is-bright=true\n"
            "cursor-colors-set=true\n"
            f"cursor-background-color='{p['accent']}'\n"
            "cursor-foreground-color='#000000'\n"
            "highlight-colors-set=true\n"
            f"highlight-background-color='{p['selection']}'\n"
            f"highlight-foreground-color='{p['fg']}'\n"
            f"palette={paleta_dconf}\n"
        )
        try:
            subprocess.run(
                ["dconf", "load", f"/org/gnome/terminal/legacy/profiles:/:{perfil}/"],
                input=contenido_dconf,
                text=True,
                stderr=subprocess.DEVNULL,
                check=False,
                timeout=3,
            )
        except Exception:
            pass

    # Arrastrar con clic izquierdo, cerrar con clic derecho
    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            if self.windowHandle() and self.windowHandle().startSystemMove():
                return
            self.old_pos = event.globalPos()
        elif event.button() == Qt.RightButton:
            self.close()

    def mouseMoveEvent(self, event):
        if self.old_pos is not None:
            delta = QPoint(event.globalPos() - self.old_pos)
            self.move(self.x() + delta.x(), self.y() + delta.y())
            self.old_pos = event.globalPos()

    def mouseReleaseEvent(self, event):
        self.old_pos = None

    def extraer_color_portada(self, url_portada):
        """Descarga la portada de Spotify y extrae el color más vibrante y legible."""
        if not url_portada:
            return "#FFFFFF"
        try:
            url_portada = url_portada.replace("open.spotify.com/image/", "i.scdn.co/image/")
            req = urllib.request.Request(url_portada, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=4) as resp:
                datos = resp.read()

            img = QImage.fromData(datos)
            if img.isNull():
                return "#FFFFFF"

            img = img.scaled(20, 20, Qt.IgnoreAspectRatio, Qt.SmoothTransformation)
            mejor_color = QColor("#FFFFFF")
            mejor_puntaje = -1

            for x in range(img.width()):
                for y in range(img.height()):
                    c = QColor(img.pixel(x, y))
                    h, s, v, _ = c.getHsv()
                    puntaje = s * (v / 255.0)
                    if v > 60 and puntaje > mejor_puntaje:
                        mejor_puntaje = puntaje
                        mejor_color = c

            h, s, v, _ = mejor_color.getHsv()
            if s < 35:
                return "#FFFFFF"
            mejor_color.setHsv(h, min(s, 220), max(v, 225))
            return mejor_color.name()
        except Exception:
            return "#FFFFFF"

    def cargar_datos_cancion(self, artista, titulo, url_portada):
        self.buscando = True
        self.letras_sincronizadas = []
        self.letra_plana = ""

        # 1. Extraer color de la portada
        self.color_dinamico = self.extraer_color_portada(url_portada)
        self.actualizar_color_terminal(self.color_dinamico)

        # 2. Buscar letra sincronizada en LRCLIB
        try:
            params = urllib.parse.urlencode({"artist_name": artista, "track_name": titulo})
            url = f"https://lrclib.net/api/get?{params}"
            req = urllib.request.Request(url, headers={"User-Agent": "KaliSpotifyWidget/2.0"})

            with urllib.request.urlopen(req, timeout=5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if data.get("syncedLyrics"):
                    self.letras_sincronizadas = self.parsear_lrc(data["syncedLyrics"])
                elif data.get("plainLyrics"):
                    self.letra_plana = "Letra disponible sin sincronización"
                else:
                    self.letra_plana = "♪ Instrumental ♪"
        except Exception:
            self.letra_plana = ""
        finally:
            self.buscando = False

    def parsear_lrc(self, lrc_texto):
        patron = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)")
        resultado = []
        for linea in lrc_texto.splitlines():
            match = patron.match(linea)
            if match:
                segundos = int(match.group(1)) * 60 + float(match.group(2))
                texto = match.group(3).strip()
                if texto:
                    resultado.append((segundos, texto))
        return resultado

    def actualizar(self):
        try:
            titulo = subprocess.check_output(
                ["playerctl", "-p", "spotify", "metadata", "title"], stderr=subprocess.DEVNULL
            ).decode("utf-8").strip()

            artista = subprocess.check_output(
                ["playerctl", "-p", "spotify", "metadata", "artist"], stderr=subprocess.DEVNULL
            ).decode("utf-8").strip()

            posicion = float(subprocess.check_output(
                ["playerctl", "-p", "spotify", "position"], stderr=subprocess.DEVNULL
            ).decode("utf-8").strip())

            clave = f"{artista} — {titulo}"
            self.lbl_info.setText(clave)

            # Mostrar automáticamente si estaba oculto
            if not self.isVisible():
                self.show()
                QTimer.singleShot(50, self.posicionar_abajo_derecha)

            if clave != self.cancion_actual:
                self.cancion_actual = clave
                self.lbl_actual.setText("...")
                self.lbl_siguiente.setText("")

                try:
                    art_url = subprocess.check_output(
                        ["playerctl", "-p", "spotify", "metadata", "mpris:artUrl"], stderr=subprocess.DEVNULL
                    ).decode("utf-8").strip()
                except subprocess.CalledProcessError:
                    art_url = ""

                threading.Thread(
                    target=self.cargar_datos_cancion, args=(artista, titulo, art_url), daemon=True
                ).start()

            elif not self.buscando:
                self.aplicar_colores(self.color_dinamico)

                if self.letras_sincronizadas:
                    idx = -1
                    for i, (t, _) in enumerate(self.letras_sincronizadas):
                        if posicion >= t:
                            idx = i
                        else:
                            break

                    if idx == -1:
                        self.lbl_actual.setText("♪ ♪ ♪")
                        self.lbl_siguiente.setText(self.letras_sincronizadas[0][1])
                    else:
                        self.lbl_actual.setText(self.letras_sincronizadas[idx][1])
                        if idx + 1 < len(self.letras_sincronizadas):
                            self.lbl_siguiente.setText(self.letras_sincronizadas[idx + 1][1])
                        else:
                            self.lbl_siguiente.setText("")
                else:
                    self.lbl_actual.setText(self.letra_plana)
                    self.lbl_siguiente.setText("")

        except (subprocess.CalledProcessError, ValueError):
            self.cancion_actual = ""
            if self.isVisible():
                self.hide()

if __name__ == "__main__":
    app = QApplication(sys.argv)
    widget = SpotifyLyricsWidget()
    sys.exit(app.exec_())