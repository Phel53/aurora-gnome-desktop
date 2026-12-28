# 01 — Guía de Instalación Paso a Paso

Esta guía explica cómo replicar toda la configuración del escritorio desde cero en **Kali Linux (GNOME)**, **Debian** o **Ubuntu** (con equivalencias para Fedora y Arch).

---

## 1. Requisitos previos y entorno base

- **Entorno de escritorio:** GNOME Shell **49, 50 o 51** sobre **Wayland** (con XWayland habilitado, que viene activo por defecto en GNOME).
- **Resolución de pantalla:** el ancho de los widgets izquierdos por defecto es `624px` (pensado para `1920x1080`, ajustable vía `WIDGET_WIDTH`), y la altura se calcula automáticamente con `_NET_WORKAREA`.

### Instalar paquetes base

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

## 2. Instalar Hidamari y utilidades Flatpak

Habilita Flathub e instala las aplicaciones gráficas de soporte:

```bash
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo

flatpak install -y flathub \
  io.github.jeffshee.Hidamari \
  com.mattjakeman.ExtensionManager \
  io.github.realmazharhussain.GdmSettings \
  io.github.seadve.Kooha
```

- **Hidamari:** reproduce fondos de video `.mp4` animados en la capa del escritorio.
- **Extension Manager:** gestor gráfico para instalar y controlar extensiones de GNOME (como `CustomizeClockOnLockScreen`).
- **GDM Settings** *(opcional)*: personaliza la pantalla de inicio de sesión GDM.
- **Kooha** *(opcional)*: grabador de pantalla ligero para Wayland (ideal para grabar demos/GIFs).

### Configurar Hidamari

1. Descarga el video `.mp4` en bucle que prefieras (por ejemplo de [MoeWalls](https://moewalls.com/) o [MyLiveWallpapers](https://mylivewallpapers.com/)) y guárdalo en `~/Vídeos/Hidamari/` (o `~/Videos/Hidamari/`).
2. Abre **Hidamari**, elige tu video y activa estas opciones:
   - **Autostart** (se inicia en segundo plano con `-b`).
   - **Static Wallpaper** con `blur radius = 5` (mantiene la Vista de Actividades con un fondo desenfocado acorde al video).
   - **Pause when maximized** (ahorra CPU/GPU cuando trabajas con ventanas maximizadas).
   - **Ocultar icono en bandeja (systray)** para mantener la barra superior minimalista.
3. Puedes consultar el archivo de referencia en [`config/hidamari/config.example.json`](../../config/hidamari/config.example.json).

---

## 3. Instalar Spotify

Cualquier método de instalación que exponga MPRIS2 sobre D-Bus es compatible con `playerctl` y `aurora-bar@phel`:

- **Flatpak (recomendado):** `flatpak install -y flathub com.spotify.Client`
- **Snap:** `sudo snap install spotify`
- **Paquete nativo APT (repo oficial de Spotify):** `sudo apt install spotify-client`

Comprueba que `playerctl` detecta Spotify reproduciendo una canción:

```bash
playerctl -p spotify metadata --format "{{ artist }} - {{ title }} | {{ mpris:artUrl }}"
```

---

## 4. Instalar Antigravity CLI *(Opcional para el widget superior izquierdo)*

El widget superior izquierdo ejecuta `agy` (Antigravity CLI) en bucle mediante `scripts/antigravity_widget_loop.sh`.

- Si tienes `agy` en tu `PATH` (por ejemplo `~/.local/bin/agy`), arrancará automáticamente con `colorScheme: "terminal"` heredando los colores dinámicos de Spotify.
- Si **no** usas `agy`, el script caerá automáticamente a una shell interactiva, o puedes editar `~/.scripts/antigravity_widget_loop.sh` para ejecutar `btop`, `fastfetch`, `tmux` o cualquier dashboard de terminal.

---

## 5. Ejecutar el instalador (o instalar manualmente)

### Opción A — Instalador automático portable

```bash
git clone https://github.com/TU_USUARIO/aurora-gnome-desktop.git
cd aurora-gnome-desktop
chmod +x install.sh uninstall.sh

./install.sh --apply-dconf --extras
```

Lo que hace `./install.sh`:
1. Instala los scripts en `~/.scripts/` y `~/.scripts/spotify_widget/`.
2. Copia la extensión `aurora-bar@phel` en `~/.local/share/gnome-shell/extensions/`.
3. Genera y habilita los servicios `~/.config/systemd/user/{antigravity-widget,terminal-widget}.service` usando tu `$HOME`.
4. Genera los archivos `~/.config/autostart/*.desktop` (detectando automáticamente si tu Spotify es Snap, Flatpak o nativo).
5. Con `--apply-dconf`: aplica tema oscuro, acento `teal`, `adw-gtk3-teal-dark`, dock limpio (`favorite-apps=[]`) y extensiones activas.
6. Con `--extras`: respalda e instala `qt5ct.conf` y `fastfetch/config.jsonc`.

### Opción B — Instalación manual

```bash
# 1. Scripts
mkdir -p ~/.scripts/spotify_widget
cp scripts/*.sh ~/.scripts/
chmod +x ~/.scripts/*.sh
cp scripts/spotify_widget/* ~/.scripts/spotify_widget/

# 2. Extensión de GNOME Shell
mkdir -p ~/.local/share/gnome-shell/extensions
cp -r extensions/aurora-bar@phel ~/.local/share/gnome-shell/extensions/

# 3. Servicios systemd --user
mkdir -p ~/.config/systemd/user
sed "s|__HOME__|${HOME}|g" config/systemd/antigravity-widget.service.template \
  > ~/.config/systemd/user/antigravity-widget.service
sed "s|__HOME__|${HOME}|g" config/systemd/terminal-widget.service.template \
  > ~/.config/systemd/user/terminal-widget.service
systemctl --user daemon-reload
systemctl --user enable antigravity-widget.service terminal-widget.service

# 4. Entradas de inicio automático
mkdir -p ~/.config/autostart
for f in antigravity-widget terminal-widget spotify-widget spotify-visualizer; do
  sed "s|__HOME__|${HOME}|g" "config/autostart/${f}.desktop.template" \
    > "${HOME}/.config/autostart/${f}.desktop"
done
```

---

## 6. Habilitar extensiones y limpiar el escritorio de GNOME

1. **Cierra sesión y vuelve a entrar** (en GNOME Wayland es obligatorio para que detecte extensiones recién copiadas).
2. Activa `aurora-bar@phel`:
   ```bash
   gnome-extensions enable aurora-bar@phel
   ```
3. *(Opcional)* Desde **Extension Manager**, instala **Customize Clock on Lock Screen** (`CustomizeClockOnLockScreen@pratap.fastmail.fm`) y ajusta el color del reloj según el contraste de tu fondo de bloqueo.
4. *(Recomendado)* Desactiva extensiones que cargan la barra o el escritorio (`dash-to-dock`, `ding`, `apps-menu`, `places-menu`, `blur-my-shell`):
   ```bash
   for ext in dash-to-dock@micxgx.gmail.com ding@rastersoft.com apps-menu@gnome-shell-extensions.gcampax.github.com places-menu@gnome-shell-extensions.gcampax.github.com; do
     gnome-extensions disable "$ext" 2>/dev/null || true
   done
   ```
5. Si usas GNOME `46`–`48` en lugar de `49`–`51`, agrega tu versión mayor al arreglo `"shell-version"` dentro de `extensions/aurora-bar@phel/metadata.json`.
