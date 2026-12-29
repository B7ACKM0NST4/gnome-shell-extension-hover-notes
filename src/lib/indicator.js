// Symbol in der Leiste: Darüberfahren holt alle Zettel nach vorn, ein Klick legt neue an.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {icon} from './compat.js';
import {_} from './i18n.js';
import {newEntries, paperIcon} from './kinds.js';

/** Das Menü gibt beim Schließen den Tastaturfokus zurück; erst danach darf der neue Zettel ihn nehmen. */
const AFTER_MENU_MS = 250;

export const Indicator = GObject.registerClass(
class HoverNotesIndicator extends PanelMenu.Button {
    constructor(board, settings, openPreferences) {
        super(0.5, 'Hover Notes');
        const symbol = new St.Icon({gicon: icon('note'), style_class: 'system-status-icon'});
        this.add_child(symbol);
        this.connect('notify::hover', () => board.peek(this.hover));

        for (const entry of newEntries()) {
            const item = this.menu.addAction(entry.label, () => this._createLater(board, entry.type));
            item.insert_child_below(paperIcon(entry, 'hover-notes-corner-paper'), item.label);
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const hide = this.menu.addAction(_('Hide all'), () => settings.set_boolean('hidden', true));
        const show = this.menu.addAction(_('Show all'), () => settings.set_boolean('hidden', false));
        const update = () => {
            const hidden = settings.get_boolean('hidden');
            hide.setSensitive(!hidden);
            show.setSensitive(hidden);
            symbol.opacity = hidden ? 120 : 255;
        };
        settings.connectObject('changed::hidden', update, this);
        update();
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        for (const [key, label] of [['keep-size', _('Always full size')], ['tilted', _('Tilted notes')]]) {
            const item = new PopupMenu.PopupSwitchMenuItem(label, settings.get_boolean(key));
            settings.bind(key, item._switch, 'state', Gio.SettingsBindFlags.DEFAULT);
            this.menu.addMenuItem(item);
        }
        this.menu.addAction(_('Settings'), openPreferences);
        this.connect('destroy', () => this._clearTimer());
    }

    _clearTimer() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }

    _createLater(board, type) {
        this._clearTimer();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, AFTER_MENU_MS, () => {
            this._timer = 0;
            board.create(type);
            return GLib.SOURCE_REMOVE;
        });
    }
});
