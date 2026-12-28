import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

const THEME_FILENAME = 'spotify_theme.json';
const DEBOUNCE_MS = 80;
const POLL_INTERVAL_SEC = 2;

const FALLBACK_COLORS = {
    accent: '#2dd4bf',
    agentFg: '#5eead4',
    fg: '#f0f7fa',
    border: '#1f6b64',
    selection: '#14343a',
    hoverBg: '#0c161c',
};

const OBSIDIAN_RGB = {r: 11, g: 14, b: 19};
const WHITE_RGB = {r: 255, g: 255, b: 255};

function parseHex(hex) {
    if (typeof hex !== 'string')
        return null;
    const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
    if (!match)
        return null;
    const value = parseInt(match[1], 16);
    return {
        r: (value >> 16) & 0xff,
        g: (value >> 8) & 0xff,
        b: value & 0xff,
    };
}

function mixRgb(a, b, t) {
    const clamped = Math.max(0, Math.min(1, t));
    return {
        r: Math.round(a.r + (b.r - a.r) * clamped),
        g: Math.round(a.g + (b.g - a.g) * clamped),
        b: Math.round(a.b + (b.b - a.b) * clamped),
    };
}

function rgbToHex({r, g, b}) {
    const toHex = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgba(rgb, alpha) {
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function contrastTextFor(rgb) {
    const luminance = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
    return luminance >= 155 ? '#080c10' : '#ffffff';
}

export class ThemeManager {
    constructor() {
        this._destroyed = false;
        this._isApplying = false;
        this._slot = 0;
        this._activeCssFile = null;
        this._lastPaletteKey = '';
        this._lastMtime = 0;
        this._debounceId = 0;
        this._pollId = 0;
        this._monitor = null;
        this._monitorSignalId = 0;
        this._themeChangedId = 0;

        this._themeDir = GLib.build_filenamev([
            GLib.get_home_dir(),
            '.scripts',
            'spotify_widget',
        ]);
        this._themePath = GLib.build_filenamev([this._themeDir, THEME_FILENAME]);
        this._cacheDir = GLib.build_filenamev([
            GLib.get_user_cache_dir(),
            'aurora-bar',
        ]);
        GLib.mkdir_with_parents(this._cacheDir, 0o755);

        this._themeContext = St.ThemeContext.get_for_stage(global.stage);
        this._themeChangedId = this._themeContext.connect(
            'changed',
            this._onThemeContextChanged.bind(this)
        );

        this._setupMonitor();
        this._setupFallbackPoll();
        this._reloadFromDisk();
    }

    _setupMonitor() {
        try {
            const dirFile = Gio.File.new_for_path(this._themeDir);
            if (!dirFile.query_exists(null))
                return;

            this._monitor = dirFile.monitor_directory(
                Gio.FileMonitorFlags.WATCH_MOVES,
                null
            );
            this._monitorSignalId = this._monitor.connect(
                'changed',
                (_monitor, file, otherFile) => {
                    const name = file?.get_basename();
                    const otherName = otherFile?.get_basename();
                    if (name !== THEME_FILENAME && otherName !== THEME_FILENAME)
                        return;
                    this._scheduleReload();
                }
            );
        } catch (e) {
            logError(e, 'AuroraBar: failed to monitor spotify_theme.json');
        }
    }

    _setupFallbackPoll() {
        this._pollId = GLib.timeout_add_seconds(
            GLib.PRIORITY_LOW,
            POLL_INTERVAL_SEC,
            () => {
                if (this._destroyed)
                    return GLib.SOURCE_REMOVE;

                if (!this._monitor)
                    this._setupMonitor();

                try {
                    const file = Gio.File.new_for_path(this._themePath);
                    if (file.query_exists(null)) {
                        const info = file.query_info(
                            'time::modified,time::modified-usec',
                            Gio.FileQueryInfoFlags.NONE,
                            null
                        );
                        const mtime =
                            info.get_attribute_uint64('time::modified') * 1_000_000 +
                            info.get_attribute_uint32('time::modified-usec');
                        if (mtime !== this._lastMtime) {
                            this._lastMtime = mtime;
                            this._reloadFromDisk();
                        }
                    }
                } catch {
                    // Ignore transient read races during atomic replace
                }

                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _scheduleReload() {
        if (this._destroyed)
            return;

        if (this._debounceId) {
            GLib.source_remove(this._debounceId);
            this._debounceId = 0;
        }

        this._debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DEBOUNCE_MS, () => {
            this._debounceId = 0;
            this._reloadFromDisk();
            return GLib.SOURCE_REMOVE;
        });
    }

    _readColors() {
        try {
            const file = Gio.File.new_for_path(this._themePath);
            if (!file.query_exists(null))
                return {...FALLBACK_COLORS};

            try {
                const info = file.query_info(
                    'time::modified,time::modified-usec',
                    Gio.FileQueryInfoFlags.NONE,
                    null
                );
                this._lastMtime =
                    info.get_attribute_uint64('time::modified') * 1_000_000 +
                    info.get_attribute_uint32('time::modified-usec');
            } catch {
                // Non-fatal
            }

            const [ok, bytes] = file.load_contents(null);
            if (!ok || !bytes)
                return {...FALLBACK_COLORS};

            const text = new TextDecoder('utf-8').decode(bytes);
            const parsed = JSON.parse(text);
            const colors = parsed?.colors ?? {};

            return {
                accent: parseHex(colors.accent) ? colors.accent : FALLBACK_COLORS.accent,
                agentFg: parseHex(colors.agentFg) ? colors.agentFg : null,
                fg: parseHex(colors.fg) ? colors.fg : FALLBACK_COLORS.fg,
                border: parseHex(colors.border) ? colors.border : null,
                selection: parseHex(colors.selection) ? colors.selection : null,
                hoverBg: parseHex(colors.hoverBg) ? colors.hoverBg : null,
            };
        } catch (e) {
            logError(e, 'AuroraBar: failed to parse spotify_theme.json');
            return {...FALLBACK_COLORS};
        }
    }

    _resolvePalette(raw) {
        const accentRgb = parseHex(raw.accent) ?? parseHex(FALLBACK_COLORS.accent);
        const highlightRgb = parseHex(raw.agentFg) ?? mixRgb(accentRgb, WHITE_RGB, 0.28);
        const hoverBase = parseHex(raw.hoverBg) ?? mixRgb(OBSIDIAN_RGB, accentRgb, 0.16);
        const popoverBgRgb = mixRgb(OBSIDIAN_RGB, hoverBase, 0.40);

        return {
            accentHex: rgbToHex(accentRgb),
            accentRgb,
            highlightHex: rgbToHex(highlightRgb),
            highlightRgb,
            popoverBgRgb,
            contrastText: contrastTextFor(accentRgb),
        };
    }

    _buildCss(p) {
        return `/* Auto-generated dynamic Spotify song theme for Aurora Bar */

/* --- Top Bar Items: Transparent only (no circles, no borders, no fills) --- */
#panel.aurora-panel.aurora-dynamic .panel-button,
#panel.aurora-panel.aurora-dynamic .panel-button:hover,
#panel.aurora-panel.aurora-dynamic .panel-button:focus,
#panel.aurora-panel.aurora-dynamic .panel-button:active,
#panel.aurora-panel.aurora-dynamic .panel-button:checked,
#panel.aurora-panel.aurora-dynamic .panel-button:active:hover,
#panel.aurora-panel.aurora-dynamic .panel-button:focus:hover,
#panel.aurora-panel.aurora-dynamic .panel-button:checked:hover {
    background-color: transparent !important;
    border: none !important;
    box-shadow: none !important;
    color: rgba(244, 248, 252, 0.94);
}

#panel.aurora-panel.aurora-dynamic .panel-button:hover,
#panel.aurora-panel.aurora-dynamic .panel-button:focus,
#panel.aurora-panel.aurora-dynamic .panel-button:active,
#panel.aurora-panel.aurora-dynamic .panel-button:checked {
    color: #ffffff;
}

#panel.aurora-panel.aurora-dynamic .panel-button#panelActivities .workspace-dot {
    background-color: rgba(244, 248, 252, 0.78);
}

#panel.aurora-panel.aurora-dynamic .panel-button#panelActivities:hover .workspace-dot {
    background-color: #ffffff;
}

/* --- Clock & Notification Banner: Transparent only --- */
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:focus,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:active,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:checked,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:active:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:focus:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:checked:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display.aurora-has-notifications {
    background-color: transparent !important;
    border: none !important;
    box-shadow: none !important;
}

#panel.aurora-panel.aurora-dynamic .panel-button.clock-display .clock,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:hover .clock,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:focus .clock,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:active .clock,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:checked .clock,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:active .clock:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:focus .clock:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.clock-display:checked .clock:hover {
    background-color: transparent !important;
    border: none !important;
    box-shadow: none !important;
}

/* --- Compact Music Controller: Transparent only (no circles/fills) --- */
#panel.aurora-panel.aurora-dynamic .panel-button.aurora-music-indicator,
#panel.aurora-panel.aurora-dynamic .panel-button.aurora-music-indicator:hover,
#panel.aurora-panel.aurora-dynamic .panel-button.aurora-music-indicator:focus,
#panel.aurora-panel.aurora-dynamic .panel-button.aurora-music-indicator:active,
#panel.aurora-panel.aurora-dynamic .panel-button.aurora-music-indicator:checked,
#panel.aurora-panel.aurora-dynamic .aurora-music-pill,
#panel.aurora-panel.aurora-dynamic .aurora-music-pill:hover,
#panel.aurora-panel.aurora-dynamic .aurora-music-pill.aurora-playing,
#panel.aurora-panel.aurora-dynamic .aurora-music-pill.aurora-playing:hover,
#panel.aurora-panel.aurora-dynamic .aurora-music-pill.aurora-paused,
#panel.aurora-panel.aurora-dynamic .aurora-music-pill.aurora-paused:hover,
#panel.aurora-panel.aurora-dynamic .aurora-track-button,
#panel.aurora-panel.aurora-dynamic .aurora-track-button:hover,
#panel.aurora-panel.aurora-dynamic .aurora-track-button:focus,
#panel.aurora-panel.aurora-dynamic .aurora-track-button:active,
#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn,
#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn:hover,
#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn:focus,
#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn:active,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn:hover,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn:focus,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn:active {
    background-color: transparent !important;
    border: none !important;
    box-shadow: none !important;
}

#panel.aurora-panel.aurora-dynamic .aurora-pill-divider {
    background-color: rgba(255, 255, 255, 0.22);
}

#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn {
    color: rgba(236, 244, 250, 0.90);
}

#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn:hover,
#panel.aurora-panel.aurora-dynamic .aurora-ctrl-btn:active,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn:hover,
#panel.aurora-panel.aurora-dynamic .aurora-play-btn:active {
    color: #ffffff;
}

/* --- Music Popover Card --- */
.aurora-status-dot.aurora-playing {
    background-color: ${p.accentHex};
    box-shadow: 0 0 8px ${rgba(p.accentRgb, 0.85)};
}

.aurora-open-app-btn:hover {
    background-color: ${rgba(p.accentRgb, 0.26)};
    border-color: ${rgba(p.accentRgb, 0.62)};
    color: #ffffff;
}

.aurora-card-artist {
    color: ${p.highlightHex};
}

.aurora-card-ctrl-btn:hover {
    background-color: ${rgba(p.accentRgb, 0.28)};
    border-color: ${rgba(p.accentRgb, 0.62)};
}

.aurora-card-play-btn {
    background-color: ${rgba(p.accentRgb, 0.32)};
    border: 1px solid ${rgba(p.accentRgb, 0.72)};
    color: #ffffff;
}

.aurora-card-play-btn:hover {
    background-color: ${rgba(p.accentRgb, 0.50)};
}

.aurora-switcher-active {
    background-color: ${rgba(p.accentRgb, 0.30)};
    border: 1px solid ${rgba(p.accentRgb, 0.66)};
    color: #ffffff;
}

/* --- Notification Center, Calendar & Quick Settings --- */
.popup-menu-content,
.candidate-popup-content {
    background-color: ${rgba(p.popoverBgRgb, 0.85)} !important;
    border: 1px solid ${rgba(p.accentRgb, 0.46)} !important;
}

.message,
.events-button,
.world-clocks-button,
.weather-button,
.datemenu-today-button,
.calendar {
    border: 1px solid ${rgba(p.accentRgb, 0.22)} !important;
}

.message:hover,
.events-button:hover,
.world-clocks-button:hover,
.weather-button:hover,
.datemenu-today-button:hover {
    background-color: rgba(255, 255, 255, 0.09) !important;
    border-color: ${rgba(p.accentRgb, 0.56)} !important;
}

.calendar .calendar-day:hover {
    background-color: ${rgba(p.accentRgb, 0.24)};
}

.calendar .calendar-day.calendar-today {
    background-color: ${p.accentHex} !important;
    color: ${p.contrastText} !important;
    box-shadow: 0 0 10px ${rgba(p.accentRgb, 0.50)};
}

.quick-toggle:hover {
    background-color: rgba(255, 255, 255, 0.12);
    border-color: ${rgba(p.accentRgb, 0.50)};
}

.quick-toggle:checked {
    background-color: ${rgba(p.accentRgb, 0.86)};
    border-color: ${rgba(p.highlightRgb, 0.76)};
    color: ${p.contrastText};
}
`;
    }

    _reloadFromDisk() {
        if (this._destroyed)
            return;

        const raw = this._readColors();
        const key = JSON.stringify(raw);
        if (key === this._lastPaletteKey && this._activeCssFile)
            return;

        this._lastPaletteKey = key;
        const palette = this._resolvePalette(raw);
        const cssText = this._buildCss(palette);
        this._applyCss(cssText);
    }

    _applyCss(cssText) {
        if (this._destroyed)
            return;

        const theme = this._themeContext.get_theme();
        if (!theme)
            return;

        const nextSlot = 1 - this._slot;
        const nextPath = GLib.build_filenamev([
            this._cacheDir,
            `aurora-dynamic-${nextSlot}.css`,
        ]);

        try {
            GLib.file_set_contents(nextPath, cssText);
        } catch (e) {
            logError(e, 'AuroraBar: failed to write dynamic CSS');
            return;
        }

        const nextFile = Gio.File.new_for_path(nextPath);
        const prevFile = this._activeCssFile;

        this._isApplying = true;
        try {
            theme.load_stylesheet(nextFile);
            if (prevFile && !prevFile.equal(nextFile))
                theme.unload_stylesheet(prevFile);
            this._activeCssFile = nextFile;
            this._slot = nextSlot;
        } catch (e) {
            logError(e, 'AuroraBar: failed to load dynamic stylesheet');
        } finally {
            this._isApplying = false;
        }
    }

    _onThemeContextChanged() {
        if (this._destroyed || this._isApplying || !this._activeCssFile)
            return;

        const theme = this._themeContext.get_theme();
        if (!theme)
            return;

        const loaded = theme.get_custom_stylesheets();
        if (loaded.some(f => f.equal(this._activeCssFile)))
            return;

        this._isApplying = true;
        try {
            theme.load_stylesheet(this._activeCssFile);
        } catch (e) {
            logError(e, 'AuroraBar: failed to reattach dynamic stylesheet');
        } finally {
            this._isApplying = false;
        }
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;

        if (this._debounceId) {
            GLib.source_remove(this._debounceId);
            this._debounceId = 0;
        }

        if (this._pollId) {
            GLib.source_remove(this._pollId);
            this._pollId = 0;
        }

        if (this._monitor) {
            if (this._monitorSignalId) {
                this._monitor.disconnect(this._monitorSignalId);
                this._monitorSignalId = 0;
            }
            this._monitor.cancel();
            this._monitor = null;
        }

        if (this._themeContext && this._themeChangedId) {
            this._themeContext.disconnect(this._themeChangedId);
            this._themeChangedId = 0;
        }

        if (this._activeCssFile) {
            const theme = this._themeContext?.get_theme();
            if (theme) {
                this._isApplying = true;
                try {
                    theme.unload_stylesheet(this._activeCssFile);
                } catch (e) {
                    logError(e, 'AuroraBar: failed to unload dynamic stylesheet');
                } finally {
                    this._isApplying = false;
                }
            }
            this._activeCssFile = null;
        }

        this._themeContext = null;
    }
}
