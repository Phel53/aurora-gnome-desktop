import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {MprisManager} from './mprisManager.js';

export const MusicPillIndicator = GObject.registerClass(
class MusicPillIndicator extends PanelMenu.Button {
    constructor() {
        super(0.5, 'Aurora Music Controller', false);

        // Disable the default full-button menu click gesture so Prev/Play/Next
        // buttons trigger media actions directly without opening the popover.
        if (this._clickGesture)
            this._clickGesture.set_enabled(false);

        this.add_style_class_name('aurora-music-indicator');

        this._buildBarPill();
        this._buildPopover();

        this._mpris = new MprisManager();
        this._mpris.connectObject('updated', this._syncState.bind(this), this);

        this.visible = false;
        this._syncState();
    }

    _buildBarPill() {
        this._pillBox = new St.BoxLayout({
            style_class: 'aurora-music-pill aurora-paused',
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._pillBox);

        // Clickable track title -> opens the compact translucent media card
        this._infoButton = new St.Button({
            style_class: 'aurora-track-button',
            reactive: true,
            can_focus: true,
            track_hover: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._infoButton.connect('clicked', () => {
            this.menu.toggle();
        });

        this._trackLabel = new St.Label({
            style_class: 'aurora-track-label',
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._trackLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        this._trackLabel.clutter_text.set_line_wrap(false);
        this._infoButton.set_child(this._trackLabel);

        this._pillBox.add_child(this._infoButton);

        // Subtle vertical divider between song name and direct buttons
        const divider = new St.Widget({
            style_class: 'aurora-pill-divider',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._pillBox.add_child(divider);

        // Direct 1-click circular controls right on the bar
        const controlsBox = new St.BoxLayout({
            style_class: 'aurora-controls-box',
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._prevButton = this._createControlButton(
            'media-skip-backward-symbolic',
            'aurora-ctrl-btn',
            'Canción anterior / repetir',
            () => this._mpris.activePlayer?.previous()
        );
        this._playPauseButton = this._createControlButton(
            'media-playback-start-symbolic',
            'aurora-ctrl-btn aurora-play-btn',
            'Reproducir / Pausar',
            () => this._mpris.activePlayer?.playPause()
        );
        this._nextButton = this._createControlButton(
            'media-skip-forward-symbolic',
            'aurora-ctrl-btn',
            'Siguiente canción',
            () => this._mpris.activePlayer?.next()
        );

        controlsBox.add_child(this._prevButton);
        controlsBox.add_child(this._playPauseButton);
        controlsBox.add_child(this._nextButton);

        this._pillBox.add_child(controlsBox);
    }

    _createControlButton(iconName, styleClass, accessibleName, onClick) {
        const icon = new St.Icon({
            icon_name: iconName,
            icon_size: 13,
            style_class: 'aurora-ctrl-icon',
        });
        const button = new St.Button({
            style_class: styleClass,
            child: icon,
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: accessibleName,
            y_align: Clutter.ActorAlign.CENTER,
        });
        button.connect('clicked', onClick);
        return button;
    }

    _buildPopover() {
        const cardItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'aurora-popover-item',
        });

        const rootBox = new St.BoxLayout({
            style_class: 'aurora-card-root',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        cardItem.add_child(rootBox);

        // Top header: status dot + player name + open app button
        const headerRow = new St.BoxLayout({
            style_class: 'aurora-card-header',
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
        });

        this._statusDot = new St.Widget({
            style_class: 'aurora-status-dot',
            y_align: Clutter.ActorAlign.CENTER,
        });
        headerRow.add_child(this._statusDot);

        this._playerBadgeLabel = new St.Label({
            style_class: 'aurora-player-badge',
            text: 'Reproductor',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        headerRow.add_child(this._playerBadgeLabel);

        this._openAppButton = new St.Button({
            style_class: 'aurora-open-app-btn',
            label: 'Abrir',
            reactive: true,
            can_focus: true,
            track_hover: true,
        });
        this._openAppButton.connect('clicked', () => {
            this._mpris.activePlayer?.raise();
            this.menu.close();
        });
        headerRow.add_child(this._openAppButton);
        rootBox.add_child(headerRow);

        // Track metadata (clean text, no album cover)
        const metaCol = new St.BoxLayout({
            style_class: 'aurora-card-meta',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._cardTitleLabel = new St.Label({
            style_class: 'aurora-card-title',
            text: '',
        });
        this._cardTitleLabel.clutter_text.set_line_wrap(true);
        this._cardTitleLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        metaCol.add_child(this._cardTitleLabel);

        this._cardArtistLabel = new St.Label({
            style_class: 'aurora-card-artist',
            text: '',
        });
        this._cardArtistLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        metaCol.add_child(this._cardArtistLabel);

        this._cardAlbumLabel = new St.Label({
            style_class: 'aurora-card-album',
            text: '',
        });
        this._cardAlbumLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        metaCol.add_child(this._cardAlbumLabel);

        rootBox.add_child(metaCol);

        // Circular control row inside popover
        const cardControls = new St.BoxLayout({
            style_class: 'aurora-card-controls',
            orientation: Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });

        this._cardPrevBtn = this._createControlButton(
            'media-skip-backward-symbolic',
            'aurora-card-ctrl-btn',
            'Anterior / repetir',
            () => this._mpris.activePlayer?.previous()
        );
        this._cardPlayBtn = this._createControlButton(
            'media-playback-start-symbolic',
            'aurora-card-ctrl-btn aurora-card-play-btn',
            'Reproducir / Pausar',
            () => this._mpris.activePlayer?.playPause()
        );
        this._cardNextBtn = this._createControlButton(
            'media-skip-forward-symbolic',
            'aurora-card-ctrl-btn',
            'Siguiente',
            () => this._mpris.activePlayer?.next()
        );

        this._cardPrevBtn.child.icon_size = 16;
        this._cardPlayBtn.child.icon_size = 18;
        this._cardNextBtn.child.icon_size = 16;

        cardControls.add_child(this._cardPrevBtn);
        cardControls.add_child(this._cardPlayBtn);
        cardControls.add_child(this._cardNextBtn);
        rootBox.add_child(cardControls);

        // Optional switcher row when >1 MPRIS players are active
        this._switcherBox = new St.BoxLayout({
            style_class: 'aurora-switcher-box',
            orientation: Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            visible: false,
        });
        rootBox.add_child(this._switcherBox);

        this.menu.addMenuItem(cardItem);
    }

    _syncState() {
        const player = this._mpris.activePlayer;

        if (!player) {
            this.visible = false;
            if (this.menu?.isOpen)
                this.menu.close();
            return;
        }

        this.visible = true;

        const isPlaying = player.isPlaying;
        const title = player.title || player.identity || 'Reproduciendo';
        const artist = player.artistText;
        const album = player.album;

        // Clean bar text: song name only
        this._trackLabel.set_text(title);

        // Visual state classes for glow & rim intensity
        if (isPlaying) {
            this._pillBox.add_style_class_name('aurora-playing');
            this._pillBox.remove_style_class_name('aurora-paused');
            this._statusDot.add_style_class_name('aurora-playing');
        } else {
            this._pillBox.remove_style_class_name('aurora-playing');
            this._pillBox.add_style_class_name('aurora-paused');
            this._statusDot.remove_style_class_name('aurora-playing');
        }

        // Play/Pause icons & nav sensitivity
        const playIcon = isPlaying
            ? 'media-playback-pause-symbolic'
            : 'media-playback-start-symbolic';
        this._playPauseButton.child.icon_name = playIcon;
        this._cardPlayBtn.child.icon_name = playIcon;

        this._prevButton.reactive = player.canGoPrevious;
        this._prevButton.opacity = player.canGoPrevious ? 255 : 100;
        this._nextButton.reactive = player.canGoNext;
        this._nextButton.opacity = player.canGoNext ? 255 : 100;

        this._cardPrevBtn.reactive = player.canGoPrevious;
        this._cardPrevBtn.opacity = player.canGoPrevious ? 255 : 100;
        this._cardNextBtn.reactive = player.canGoNext;
        this._cardNextBtn.opacity = player.canGoNext ? 255 : 100;

        // Popover card details
        const stateText = isPlaying ? 'Reproduciendo' : 'En pausa';
        this._playerBadgeLabel.set_text(`${player.identity} · ${stateText}`);
        this._cardTitleLabel.set_text(title);
        this._cardArtistLabel.set_text(artist || 'Artista desconocido');
        this._cardAlbumLabel.set_text(album || '');
        this._cardAlbumLabel.visible = Boolean(album);

        // Multi-player switcher pills
        this._rebuildPlayerSwitcher(player);
    }

    _rebuildPlayerSwitcher(activePlayer) {
        const allPlayers = this._mpris.players;
        this._switcherBox.destroy_all_children();

        if (allPlayers.length <= 1) {
            this._switcherBox.visible = false;
            return;
        }

        this._switcherBox.visible = true;
        for (const p of allPlayers) {
            const btn = new St.Button({
                style_class: p.busName === activePlayer.busName
                    ? 'aurora-switcher-pill aurora-switcher-active'
                    : 'aurora-switcher-pill',
                label: p.identity,
                reactive: true,
                can_focus: true,
                track_hover: true,
            });
            btn.connect('clicked', () => {
                this._mpris.selectPlayer(p.busName);
            });
            this._switcherBox.add_child(btn);
        }
    }

    destroy() {
        if (this._mpris) {
            this._mpris.disconnectObject(this);
            this._mpris.destroy();
            this._mpris = null;
        }
        super.destroy();
    }
});
