import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {MusicPillIndicator} from './musicPill.js';
import {ThemeManager} from './themeManager.js';

export default class AuroraBarExtension extends Extension {
    enable() {
        Main.panel.add_style_class_name('aurora-panel');
        Main.panel.add_style_class_name('aurora-dynamic');

        this._themeManager = new ThemeManager();

        this._musicPill = new MusicPillIndicator();
        Main.panel.addToStatusArea('aurora-music-pill', this._musicPill, 1, 'center');
    }

    disable() {
        if (this._musicPill) {
            this._musicPill.destroy();
            this._musicPill = null;
        }

        if (this._themeManager) {
            this._themeManager.destroy();
            this._themeManager = null;
        }

        Main.panel.remove_style_class_name('aurora-dynamic');
        Main.panel.remove_style_class_name('aurora-panel');
    }
}
