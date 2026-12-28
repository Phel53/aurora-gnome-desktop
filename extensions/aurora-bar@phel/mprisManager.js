import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import {loadInterfaceXML} from 'resource:///org/gnome/shell/misc/fileUtils.js';

const DBusIface = loadInterfaceXML('org.freedesktop.DBus');
const DBusProxy = Gio.DBusProxy.makeProxyWrapper(DBusIface);

const MprisIface = loadInterfaceXML('org.mpris.MediaPlayer2');
const MprisProxy = Gio.DBusProxy.makeProxyWrapper(MprisIface);

const MprisPlayerIface = loadInterfaceXML('org.mpris.MediaPlayer2.Player');
const MprisPlayerProxy = Gio.DBusProxy.makeProxyWrapper(MprisPlayerIface);

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';

export const TrackPlayer = GObject.registerClass({
    Signals: {
        'changed': {},
        'closed': {},
    },
}, class TrackPlayer extends GObject.Object {
    constructor(busName) {
        super();

        this._busName = busName;
        this._closed = false;
        this._title = '';
        this._artists = [];
        this._album = '';
        this._coverUrl = '';
        this._status = 'Stopped';
        this._canPlay = false;
        this._canGoNext = false;
        this._canGoPrevious = false;
        this._identity = busName.replace(MPRIS_PREFIX, '').split('.')[0];
        this._app = null;

        this._mprisProxy = new MprisProxy(
            Gio.DBus.session,
            busName,
            '/org/mpris/MediaPlayer2',
            this._onMprisReady.bind(this)
        );
        this._playerProxy = new MprisPlayerProxy(
            Gio.DBus.session,
            busName,
            '/org/mpris/MediaPlayer2',
            this._onPlayerReady.bind(this)
        );
    }

    get busName() {
        return this._busName;
    }

    get title() {
        return this._title;
    }

    get artists() {
        return this._artists;
    }

    get artistText() {
        return this._artists.filter(Boolean).join(', ');
    }

    get album() {
        return this._album;
    }

    get coverUrl() {
        return this._coverUrl;
    }

    get status() {
        return this._status;
    }

    get isPlaying() {
        return this._status === 'Playing';
    }

    get canPlay() {
        return this._canPlay;
    }

    get canGoNext() {
        return this._canGoNext;
    }

    get canGoPrevious() {
        return this._canGoPrevious;
    }

    get identity() {
        return this._identity;
    }

    get app() {
        return this._app;
    }

    get hasTrack() {
        return Boolean(this._title) || this._canPlay;
    }

    playPause() {
        this._playerProxy?.PlayPauseAsync().catch(logError);
    }

    next() {
        this._playerProxy?.NextAsync().catch(logError);
    }

    previous() {
        this._playerProxy?.PreviousAsync().catch(logError);
    }

    raise() {
        if (this._app) {
            this._app.activate();
        } else if (this._mprisProxy?.CanRaise) {
            this._mprisProxy.RaiseAsync().catch(logError);
        }
    }

    _onMprisReady(_proxy, error) {
        if (error || this._closed)
            return;

        this._mprisProxy.connectObject(
            'notify::g-name-owner',
            () => {
                if (!this._mprisProxy?.g_name_owner)
                    this.destroy();
            },
            this
        );

        if (!this._mprisProxy.g_name_owner) {
            this.destroy();
            return;
        }

        this._updateIdentity();
        this.emit('changed');
    }

    _onPlayerReady(_proxy, error) {
        if (error || this._closed)
            return;

        this._playerProxy.connectObject(
            'g-properties-changed',
            this._updateState.bind(this),
            this
        );
        this._updateState();
    }

    _updateIdentity() {
        if (!this._mprisProxy)
            return;

        if (this._mprisProxy.DesktopEntry) {
            const desktopId = `${this._mprisProxy.DesktopEntry}.desktop`;
            this._app = Shell.AppSystem.get_default().lookup_app(desktopId);
        } else {
            this._app = null;
        }

        const appName = this._app?.get_name();
        const rawIdentity = this._mprisProxy.Identity;
        if (appName)
            this._identity = appName;
        else if (rawIdentity)
            this._identity = rawIdentity;
    }

    _updateState() {
        if (this._closed || !this._playerProxy)
            return;

        this._updateIdentity();

        const metadata = {};
        const rawMetadata = this._playerProxy.Metadata;
        if (rawMetadata) {
            for (const prop in rawMetadata) {
                try {
                    metadata[prop] = rawMetadata[prop].deepUnpack();
                } catch {
                    // Ignore malformed metadata properties
                }
            }
        }

        const rawArtists = metadata['xesam:artist'];
        if (Array.isArray(rawArtists) && rawArtists.every(a => typeof a === 'string'))
            this._artists = rawArtists;
        else if (typeof rawArtists === 'string')
            this._artists = [rawArtists];
        else
            this._artists = [];

        this._title = typeof metadata['xesam:title'] === 'string' ? metadata['xesam:title'] : '';
        this._album = typeof metadata['xesam:album'] === 'string' ? metadata['xesam:album'] : '';
        this._coverUrl = typeof metadata['mpris:artUrl'] === 'string' ? metadata['mpris:artUrl'] : '';

        this._status = this._playerProxy.PlaybackStatus || 'Stopped';
        this._canPlay = Boolean(this._playerProxy.CanPlay);
        this._canGoNext = Boolean(this._playerProxy.CanGoNext);
        this._canGoPrevious = Boolean(this._playerProxy.CanGoPrevious);

        this.emit('changed');
    }

    destroy() {
        if (this._closed)
            return;
        this._closed = true;

        if (this._mprisProxy) {
            this._mprisProxy.disconnectObject(this);
            this._mprisProxy = null;
        }
        if (this._playerProxy) {
            this._playerProxy.disconnectObject(this);
            this._playerProxy = null;
        }

        this.emit('closed');
    }
});

export const MprisManager = GObject.registerClass({
    Signals: {
        'updated': {},
    },
}, class MprisManager extends GObject.Object {
    constructor() {
        super();

        this._players = new Map();
        this._pinnedBusName = null;
        this._nameOwnerSignalId = 0;
        this._destroyed = false;

        this._dbusProxy = new DBusProxy(
            Gio.DBus.session,
            'org.freedesktop.DBus',
            '/org/freedesktop/DBus',
            this._onDBusReady.bind(this)
        );
    }

    get players() {
        return [...this._players.values()].filter(p => p.hasTrack);
    }

    get activePlayer() {
        const available = this.players;
        if (available.length === 0)
            return null;

        if (this._pinnedBusName) {
            const pinned = available.find(p => p.busName === this._pinnedBusName);
            if (pinned)
                return pinned;
            this._pinnedBusName = null;
        }

        const playing = available.find(p => p.isPlaying);
        if (playing)
            return playing;

        const withTitle = available.find(p => Boolean(p.title));
        return withTitle || available[0];
    }

    selectPlayer(busName) {
        if (this._players.has(busName)) {
            this._pinnedBusName = busName;
            this.emit('updated');
        }
    }

    async _onDBusReady(_proxy, error) {
        if (error || this._destroyed || !this._dbusProxy)
            return;

        try {
            const [names] = await this._dbusProxy.ListNamesAsync();
            if (this._destroyed)
                return;

            for (const name of names) {
                if (name.startsWith(MPRIS_PREFIX))
                    this._addPlayer(name);
            }

            this._nameOwnerSignalId = this._dbusProxy.connectSignal(
                'NameOwnerChanged',
                this._onNameOwnerChanged.bind(this)
            );
        } catch (e) {
            logError(e, 'AuroraBar: failed to list MPRIS players');
        }
    }

    _onNameOwnerChanged(_proxy, _sender, [name, oldOwner, newOwner]) {
        if (this._destroyed || !name.startsWith(MPRIS_PREFIX))
            return;

        if (oldOwner)
            this._removePlayer(name);

        if (newOwner)
            this._addPlayer(name);
    }

    _addPlayer(busName) {
        if (this._players.has(busName))
            return;

        const player = new TrackPlayer(busName);
        this._players.set(busName, player);

        player.connectObject(
            'changed',
            () => this.emit('updated'),
            'closed',
            () => this._removePlayer(busName),
            this
        );
    }

    _removePlayer(busName) {
        const player = this._players.get(busName);
        if (!player)
            return;

        this._players.delete(busName);
        if (this._pinnedBusName === busName)
            this._pinnedBusName = null;

        player.disconnectObject(this);
        player.destroy();
        this.emit('updated');
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;

        if (this._dbusProxy && this._nameOwnerSignalId) {
            this._dbusProxy.disconnectSignal(this._nameOwnerSignalId);
            this._nameOwnerSignalId = 0;
        }
        this._dbusProxy = null;

        for (const player of this._players.values()) {
            player.disconnectObject(this);
            player.destroy();
        }
        this._players.clear();
    }
});
