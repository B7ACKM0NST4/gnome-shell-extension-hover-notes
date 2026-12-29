// Erinnert einmal am Tag, bis das eingestellte Datum vorbei ist.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {_} from './i18n.js';
import {isExpired, today} from './store.js';
import {flat} from './taskTree.js';

const CHECK_SECONDS = 60;

export class Reminders {
    /** onNewDay: Zettel neu zeichnen, denn über Nacht kann einer abgelaufen sein. */
    constructor(settings, store, onNewDay) {
        Object.assign(this, {_settings: settings, _store: store, _onNewDay: onNewDay, _day: today()});
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, CHECK_SECONDS, () => {
            this.check();
            return GLib.SOURCE_CONTINUE;
        });
        this.check();
    }

    check() {
        const day = today();
        if (day !== this._day) {
            this._day = day;
            this._onNewDay();
        }
        if (GLib.DateTime.new_now_local().get_hour() < this._settings.get_int('reminder-hour'))
            return;
        for (const note of this._store.notes) {
            if (!note.remind || isExpired(note) || note.reminded === day)
                continue;
            note.reminded = day;
            this._store.save();
            Main.notify(note.remind === day ? _('Reminder: last day') : _('Reminder'), note.text.trim() || _('Empty note'));
        }
        this._checkTasks(day);
    }

    /** Jede Fälligkeit meldet sich einmal, auch verspätet, wenn der Rechner an dem Tag aus war. */
    _checkTasks(day) {
        for (const note of this._store.notes) {
            for (const task of flat(note.tasks)) {
                if (task.done || !task.due || task.due > day || task.reminded === task.due)
                    continue;
                task.reminded = task.due;
                this._store.save();
                Main.notify(task.due === day ? _('Task due today') : _('Task overdue'), task.text);
            }
        }
    }

    destroy() {
        GLib.source_remove(this._timer);
    }
}
