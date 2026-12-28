# Aurora GNOME Desktop — Escritorio Dinámico Reactivo a Spotify

> **[Read in English (README.md)](./README.md)**

Una configuración minimalista *dark-glass* para **GNOME Shell (Wayland)** construida sobre **Kali Linux Rolling (GNOME 51)** — totalmente portable a Debian, Ubuntu, Fedora y Arch — que combina un fondo de pantalla animado en video, una barra superior transparente personalizada con controlador de música MPRIS, dos terminales fijas embebidas en el escritorio, un visualizador de espectro de audio en tiempo real con Cava y letras sincronizadas de Spotify.

**La característica principal:** cada vez que cambia la canción en Spotify, el sistema extrae el color más vibrante de la portada del álbum y **recolorea dinámicamente todo el escritorio en tiempo real** — los menús/calendario/Quick Settings de GNOME Shell, ambos widgets de Alacritty, Antigravity CLI, GNOME Terminal, las letras sincronizadas y el visualizador de audio a 60 FPS.

<!--
Descomenta estas líneas cuando agregues tus capturas y GIF en assets/:
![Vista general del escritorio](assets/desktop-overview.png)
![Demo del tema dinámico](assets/dynamic-theme-demo.gif)
-->

---

## Características principales

| Capa | Componente | Qué hace |
| --- | --- | --- |
| **Fondo animado** | **Hidamari** (Flatpak) | Reproduce un video `.mp4` en bucle en la capa del escritorio y genera un fotograma desenfocado como fondo estático para la Vista de Actividades. |
| **Barra superior y UI Glass** | **`aurora-bar@phel`** (extensión GNOME 49–51 propia) | Barra superior transparente sin píldoras, controlador MPRIS minimalista en el centro con tarjeta *dark-glass* y menús/calendario/Quick Settings coloreados según la canción. |
| **Motor de color y letras** | [`scripts/spotify_widget/widget.py`](scripts/spotify_widget/widget.py) | Widget transparente PyQt5 (abajo a la derecha) que obtiene letras sincronizadas de **LRCLIB**, extrae el color dominante de la portada y sincroniza una paleta HSV armonizada hacia Alacritty, `aurora-bar@phel`, Antigravity CLI y GNOME Terminal. |
| **Visualizador de audio** | [`scripts/spotify_widget/visualizer.py`](scripts/spotify_widget/visualizer.py) | Widget transparente PyQt5 a 60 FPS impulsado por **Cava** (salida `raw` ASCII), ubicado justo encima de las letras y teñido con el color de la portada. |
| **Widget AI / CLI fijo** | [`scripts/antigravity_widget.sh`](scripts/antigravity_widget.sh) | Ventana **Alacritty** sin bordes y translúcida fijada en la **mitad superior izquierda** (encima de Hidamari, debajo de apps normales, oculta de Alt+Tab/dock) ejecutando **Antigravity CLI (`agy`)**, supervisada por `systemd --user`. |
| **Terminal fija en escritorio** | [`scripts/terminal_widget.sh`](scripts/terminal_widget.sh) | Terminal interactiva **Zsh** dentro de **Alacritty** sin bordes fijada en la **mitad inferior izquierda** del escritorio, supervisada por `systemd --user`. |
| **Pantalla de bloqueo** | **CustomizeClockOnLockScreen** | Reloj y fecha personalizados sobre tu fondo de pantalla de bloqueo. |
| **Extras** | `qt5ct`, `fastfetch`, `GRUB GreyFocus` | Estilo oscuro consistente en apps Qt5, resumen de sistema limpio y menú de arranque GRUB oscuro opcional. |

---

## Cómo funciona el flujo reactivo de colores

```mermaid
flowchart LR
    SP["Spotify (MPRIS)"] -->|playerctl metadatos y portada| W["widget.py (PyQt5 Letras + Motor de Color)"]
    SP -->|D-Bus MPRIS| MP["aurora-bar@phel (Control de Música)"]
    SP -->|mpris:artUrl| VIS["visualizer.py (PyQt5 + Cava 60 FPS)"]
    W -->|escritura atómica| AL["alacritty_colors.toml"]
    W -->|escritura atómica| TH["spotify_theme.json"]
    W -->|dconf load| GT["Perfil de GNOME Terminal"]
    AL -->|live_config_reload| T1["Widget Superior Izq. (Alacritty + agy)"]
    AL -->|live_config_reload| T2["Widget Inferior Izq. (Alacritty + zsh)"]
    TH -->|Gio.FileMonitor| TM["aurora-bar@phel (ThemeManager CSS)"]
    TH -->|tema copiado| AGY["Tema Antigravity CLI"]
```

---

## Inicio rápido

### 1. Instalar dependencias del sistema (Debian / Ubuntu / Kali)

```bash
sudo apt update
sudo apt install -y \
  alacritty cava playerctl wmctrl x11-utils \
  python3-pyqt5 fonts-hack fonts-firacode \
  flatpak zsh zsh-autosuggestions zsh-syntax-highlighting \
  dconf-editor fastfetch qt5ct
```

Instalar **Hidamari** (fondos en video) y **Extension Manager** vía Flatpak:

```bash
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install -y flathub \
  io.github.jeffshee.Hidamari \
  com.mattjakeman.ExtensionManager
```

Instalar **Spotify** (Flatpak, Snap o repositorio nativo — cualquiera funciona con MPRIS/`playerctl`):

```bash
# Ejemplo vía Flatpak:
flatpak install -y flathub com.spotify.Client
# O vía Snap:
# sudo snap install spotify
```

### 2. Clonar y ejecutar el instalador portable

```bash
git clone https://github.com/TU_USUARIO/aurora-gnome-desktop.git
cd aurora-gnome-desktop
chmod +x install.sh uninstall.sh

# Instalación base (extensión + scripts + autostart + servicios systemd --user):
./install.sh

# Opcional: aplicar también ajustes dconf de GNOME y configuraciones de qt5ct/fastfetch:
./install.sh --apply-dconf --extras
```

### 3. Cerrar e iniciar sesión nuevamente

Como GNOME corre sobre **Wayland**, cierra sesión y vuelve a entrar para que GNOME Shell detecte `aurora-bar@phel` y ejecute el inicio automático. Si la barra aún no se activa, habilítala con:

```bash
gnome-extensions enable aurora-bar@phel
```

Por último, abre **Hidamari**, selecciona tu video `.mp4` en bucle y reproduce cualquier canción en **Spotify**.

---

## Documentación completa

Todas las guías paso a paso y el tutorial técnico de desarrollo de widgets están disponibles en **Español** e **Inglés**:

| Guía | Español | English |
| --- | --- | --- |
| **Instalación paso a paso** (paquetes, Hidamari, GNOME, autostart, systemd) | [01-instalacion.md](docs/es/01-instalacion.md) | [01-installation.md](docs/en/01-installation.md) |
| **Arquitectura del sistema** (capas del escritorio, pipeline de color, truco XWayland) | [02-arquitectura.md](docs/es/02-arquitectura.md) | [02-architecture.md](docs/en/02-architecture.md) |
| **Guía de desarrollo de widgets y extensión GNOME** (cómo programar cada pieza desde cero) | [03-desarrollo-widgets.md](docs/es/03-desarrollo-widgets.md) | [03-widget-development.md](docs/en/03-widget-development.md) |
| **Extras, Lock Screen, Qt5ct, GRUB y solución de problemas** | [04-extras-y-grub.md](docs/es/04-extras-y-grub.md) | [04-extras-and-grub.md](docs/en/04-extras-and-grub.md) |

---

## Desinstalación

```bash
./uninstall.sh
```

---

## Licencia

Distribuido bajo licencia [MIT](LICENSE).
