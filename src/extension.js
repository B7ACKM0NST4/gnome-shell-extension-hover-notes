// Hover Notes: Papierzettel auf dem Desktop, die beim Darüberfahren aufgehen.
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Board} from './lib/board.js';
import {_} from './lib/i18n.js';
import {Indicator} from './lib/indicator.js';
import {dropGrain} from './lib/paper.js';
import {Reminders} from './lib/reminders.js';
import {Store} from './lib/store.js';

export default class HoverNotes extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._store = new Store();
        if (this._store.isNew)
            this._store.add({type: 'note', text: _('Hover me and start writing.\nDrag me by the top edge.'), color: 'yellow', x: 0.12, y: 0.12, tilt: -4});
        this._board = new Board(this._settings, this._store);
        this._store.watchInbox(() => {
            this._settings.set_boolean('hidden', false);
            this._board.rebuild();
        });
        this._reminders = new Reminders(this._settings, this._store, () => this._board.refresh());
        this._indicator = new Indicator(this._board, this._settings, () => this.openPreferences());
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    // Läuft auch beim Sperren des Bildschirms: Notizen gehören nicht auf den Sperrbildschirm.
    disable() {
        this._indicator.destroy();
        this._reminders.destroy();
        this._board.destroy();
        this._store.destroy();
        this._indicator = this._reminders = this._board = this._store = this._settings = null;
        dropGrain();
    }
}
