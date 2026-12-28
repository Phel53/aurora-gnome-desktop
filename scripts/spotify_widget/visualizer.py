import os
os.environ["QT_QPA_PLATFORM"] = "xcb"

import sys
import subprocess
import urllib.request
import threading

from PyQt5.QtWidgets import QApplication, QWidget
from PyQt5.QtCore import Qt, QTimer, QPoint, QRectF
from PyQt5.QtGui import QPainter, QColor, QImage, QBrush

# --- PERSONALIZACIÓN ---
NUM_BARRAS = 32         # Cantidad de barras verticales
ANCHO = 480             # Ancho total del widget
ALTO = 110              # Altura máxima de las barras
SIEMPRE_ENCIMA = False  # Cambia a True si quieres que flote sobre otras ventanas
# -----------------------

class AudioVisualizerWidget(QWidget):
    def __init__(self):
        super().__init__()

        # Ventana sin bordes, fondo transparente y fuera de la barra de tareas
        flags = Qt.FramelessWindowHint | Qt.Tool
        if SIEMPRE_ENCIMA:
            flags |= Qt.WindowStaysOnTopHint
        self.setWindowFlags(flags)
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.resize(ANCHO, ALTO)

        # Estado
        self.old_pos = None
        self.barras = [0] * NUM_BARRAS
        self.color_actual = QColor("#FFFFFF")
        self.ultima_portada = ""
        self.proc_cava = None

        # Crear configuración temporal para cava
        self.cava_cfg = "/tmp/cava_widget_config"
        with open(self.cava_cfg, "w") as f:
            f.write(f"""[general]
framerate = 60
bars = {NUM_BARRAS}
[output]
method = raw
raw_target = /dev/stdout
data_format = ascii
ascii_max_range = 100
""")

        # Hilo para leer el audio desde cava sin congelar la interfaz
        threading.Thread(target=self.leer_cava, daemon=True).start()

        # Timer a ~60 FPS para redibujar las barras suavemente
        self.timer_dibujo = QTimer(self)
        self.timer_dibujo.timeout.connect(self.update)
        self.timer_dibujo.start(16)

        # Timer cada 1.5s para actualizar el color según Spotify
        self.timer_color = QTimer(self)
        self.timer_color.timeout.connect(self.revisar_color_spotify)
        self.timer_color.start(1500)
        self.revisar_color_spotify()
        
    def posicionar_sobre_letras(self):
        pantalla = QApplication.primaryScreen().availableGeometry()
        # Centrado sobre el widget de letras (520px ancho, 20px margen derecho)
        x = pantalla.right() - self.width() - 35
        # Justo encima del widget de letras (150px alto + 20px margen inferior)
        y = pantalla.bottom() - self.height() - 175
        self.move(x, y)

    def leer_cava(self):
        try:
            self.proc_cava = subprocess.Popen(
                ["cava", "-p", self.cava_cfg],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True
            )
            for linea in self.proc_cava.stdout:
                valores = [int(x) for x in linea.strip().split(";") if x.isdigit()]
                if len(valores) == NUM_BARRAS:
                    self.barras = valores
        except Exception:
            pass

    def revisar_color_spotify(self):
        try:
            art_url = subprocess.check_output(
                ["playerctl", "-p", "spotify", "metadata", "mpris:artUrl"],
                stderr=subprocess.DEVNULL
            ).decode("utf-8").strip()

            if not self.isVisible():
                self.show()
                QTimer.singleShot(50, self.posicionar_sobre_letras)

            if art_url and art_url != self.ultima_portada:
                self.ultima_portada = art_url
                threading.Thread(
                    target=self.extraer_color_portada, args=(art_url,), daemon=True
                ).start()
        except subprocess.CalledProcessError:
            if self.isVisible():
                self.hide()

    def extraer_color_portada(self, url_portada):
        try:
            url_portada = url_portada.replace("open.spotify.com/image/", "i.scdn.co/image/")
            req = urllib.request.Request(url_portada, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=4) as resp:
                datos = resp.read()

            img = QImage.fromData(datos)
            if img.isNull():
                return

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
                self.color_actual = QColor("#FFFFFF")
            else:
                mejor_color.setHsv(h, min(s, 220), max(v, 225))
                self.color_actual = mejor_color
        except Exception:
            pass

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)

        # Fondo casi invisible (alpha=1) para poder arrastrar el widget desde cualquier punto
        painter.fillRect(self.rect(), QColor(0, 0, 0, 1))

        espacio = 5
        ancho_barra = (self.width() - (espacio * (NUM_BARRAS - 1))) / NUM_BARRAS
        color = QColor(self.color_actual)
        color.setAlpha(220) # Ligera transparencia en las barras

        painter.setBrush(QBrush(color))
        painter.setPen(Qt.NoPen)

        for i, valor in enumerate(self.barras):
            # Altura mínima de 3px para que se vea una línea base sutil en silencio
            altura = max(3, (valor / 100.0) * (self.height() - 10))
            x = i * (ancho_barra + espacio)
            y = self.height() - altura
            rect = QRectF(x, y, ancho_barra, altura)
            painter.drawRoundedRect(rect, 3, 3)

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

    def closeEvent(self, event):
        if self.proc_cava:
            self.proc_cava.terminate()
        event.accept()

if __name__ == "__main__":
    app = QApplication(sys.argv)
    vis = AudioVisualizerWidget()
    sys.exit(app.exec_())

