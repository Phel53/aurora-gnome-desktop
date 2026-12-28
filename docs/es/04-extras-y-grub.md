# 04 — Extras, Pantalla de Bloqueo, Qt5ct, GRUB y Solución de Problemas

Esta guía cubre los detalles complementarios del escritorio (pantalla de bloqueo, apps Qt5, GNOME Terminal dinámico, Fastfetch y tema de GRUB) y la solución a los problemas más comunes.

---

## 1. Personalización del reloj en la pantalla de bloqueo

Se utiliza la extensión de GNOME **Customize Clock on Lock Screen** (`CustomizeClockOnLockScreen@pratap.fastmail.fm`).

1. Abre **Extension Manager** → pestaña **Explorar** → busca **"Customize Clock on Lock Screen"** e instálala.
2. Configura una imagen para la pantalla de bloqueo desde **Configuración de GNOME → Apariencia** o mediante comando:
   ```bash
   gsettings set org.gnome.desktop.screensaver picture-uri "file://${HOME}/.local/share/backgrounds/tu-fondo-bloqueo.jpg"
   ```
3. Abre las preferencias de la extensión (o aplica `config/gnome/desktop-settings.dconf`) para ajustar el color del reloj y la fecha según tu fondo (por ejemplo texto negro `rgba(0, 0, 0, 1)` sobre fondos claros, o blanco/turquesa sobre fondos oscuros).

---

## 2. Colores dinámicos en GNOME Terminal

No requiere pasos adicionales: `widget.py` detecta automáticamente el UUID de tu perfil predeterminado ejecutando:

```bash
gsettings get org.gnome.Terminal.ProfilesList default
```

Cada vez que cambia la canción en Spotify, aplica `background-color='#000000'`, `foreground-color`, color de cursor, selección y los 16 colores de la paleta en tiempo real con `dconf load`.

---

## 3. Tema oscuro consistente en apps Qt5 (`qt5ct`)

Para que las aplicaciones Qt5 mantengan el mismo estilo oscuro que GNOME:

1. Asegúrate de exportar la variable en tu sesión (`~/.profile` o `/etc/environment`):
   ```bash
   export QT_QPA_PLATFORMTHEME=qt5ct
   ```
2. Copia [`config/qt5ct/qt5ct.conf`](../../config/qt5ct/qt5ct.conf) a `~/.config/qt5ct/qt5ct.conf` (o usa `./install.sh --extras`):
   - Estilo: `Fusion`
   - Esquema de color: `/usr/share/qt5ct/colors/Kali-Dark.conf` (en distribuciones que no sean Kali, abre `qt5ct` y elige una paleta oscura como `darker` o `simple`)
   - Iconos: `Flat-Remix-Blue-Dark`
   - Fuentes: `Cantarell` (interfaz) y `Fira Code` (monoespaciada)

---

## 4. Fastfetch

Copia [`config/fastfetch/config.jsonc`](../../config/fastfetch/config.jsonc) a `~/.config/fastfetch/config.jsonc` y ejecuta `fastfetch` en el widget de terminal inferior izquierdo para mostrar un resumen limpio del hardware y tema.

---

## 5. Opcional: Tema de menú de arranque GRUB (`GreyFocus`)

> **Advertencia:** modificar GRUB afecta al gestor de arranque. Haz siempre una copia de respaldo de `/etc/default/grub` y comprueba que la ruta del tema exista antes de regenerar GRUB.

1. Descarga el tema **GreyFocus** para GRUB (disponible en [GNOME-Look / Pling](https://www.gnome-look.org/)).
2. Extráelo en `/boot/grub/GreyFocus/` verificando que exista `/boot/grub/GreyFocus/theme.txt`:
   ```bash
   sudo mkdir -p /boot/grub/GreyFocus
   sudo cp -r GreyFocus/* /boot/grub/GreyFocus/
   ```
3. Respalda y edita `/etc/default/grub`:
   ```bash
   sudo cp /etc/default/grub /etc/default/grub.bak
   sudo nano /etc/default/grub
   ```
   Añade o actualiza:
   ```ini
   GRUB_THEME=/boot/grub/GreyFocus/theme.txt
   GRUB_TIMEOUT=5
   ```
4. Regenera la configuración de GRUB:
   ```bash
   # Debian / Ubuntu / Kali:
   sudo update-grub
   # Fedora:
   # sudo grub2-mkconfig -o /boot/grub2/grub.cfg
   # Arch:
   # sudo grub-mkconfig -o /boot/grub/grub.cfg
   ```

---

## 6. Solución de problemas

### `aurora-bar@phel` no aparece o indica "incompatible"
- **Instalación nueva en Wayland:** debes cerrar sesión y volver a entrar antes de ejecutar `gnome-extensions enable aurora-bar@phel`.
- **Otra versión de GNOME:** revisa `gnome-shell --version`. Si usas GNOME 46–48, agrega tu versión mayor en `"shell-version"` dentro de `~/.local/share/gnome-shell/extensions/aurora-bar@phel/metadata.json`.
- **Ver errores en vivo:** `journalctl -f -o cat /usr/bin/gnome-shell`.

### Los widgets de Alacritty aparecen en Alt+Tab o tapan otras ventanas
- Verifica que `wmctrl` y `xprop` (`x11-utils`) estén instalados.
- Comprueba que Alacritty corre en XWayland (`env -u WAYLAND_DISPLAY`).
- Revisa el estado y logs de los servicios de usuario:
  ```bash
  systemctl --user status antigravity-widget.service terminal-widget.service
  journalctl --user -u terminal-widget.service -n 50
  ```

### El widget de letras o el visualizador no se muestran
- Ambos widgets **se ocultan automáticamente si Spotify está cerrado** y aparecen en cuanto `playerctl -p spotify` detecta una sesión activa.
- Ejecútalos desde una terminal para ver cualquier error de Python o Qt:
  ```bash
  python3 ~/.scripts/spotify_widget/widget.py
  python3 ~/.scripts/spotify_widget/visualizer.py
  ```
- Comprueba que `cava` esté instalado y capture correctamente el audio de PipeWire/PulseAudio.

### Los colores dinámicos no cambian en `aurora-bar@phel`
- Cambia de canción en Spotify y verifica que se actualice `~/.scripts/spotify_widget/spotify_theme.json`.
- Comprueba que se esté generando `~/.cache/aurora-bar/aurora-dynamic-0.css` (o `-1.css`).
