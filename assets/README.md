# Screenshots & Demo Media (`assets/`)

Place your desktop screenshots and demo recordings in this folder so the main `README.md` and `README.es.md` showcase your setup cleanly.

## Suggested filenames

| Filename | What to capture |
| --- | --- |
| `desktop-overview.png` | Full desktop showing Hidamari live wallpaper, Aurora transparent top bar + music pill, left pinned widgets (Antigravity + Zsh), and right Spotify visualizer + synced lyrics. |
| `aurora-popover.png` | Top bar music popover / notification center / Quick Settings showing the dynamic dark-glass accent matching the current Spotify track. |
| `dynamic-theme-demo.gif` | Short 5–10s clip switching songs in Spotify so viewers see the top bar popovers, visualizer, lyrics, and both Alacritty widgets change color simultaneously. |
| `lockscreen.png` | Lock screen with `CustomizeClockOnLockScreen` active. |

## Recommended capture tools

- **Screenshots:** Built-in GNOME Screenshot (`Print` key).
- **Screen recording (WebM/MP4/GIF):** **Kooha** (`flatpak install flathub io.github.seadve.Kooha`).
- **Convert WebM/MP4 to lightweight GitHub GIF:**
  ```bash
  ffmpeg -i demo.webm -vf "fps=15,scale=1280:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse" -loop 0 assets/dynamic-theme-demo.gif
  ```

Once added, uncomment the image lines in `README.md` and `README.es.md`.
