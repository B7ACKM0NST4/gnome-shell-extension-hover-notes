// Rechtsklick auf eine Notiz oder ihren Reiter: Arbeitsflächen wählen und löschen.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {_} from './i18n.js';
import {toggled} from './workspaces.js';

const DOUBLE_CLICK_MS = 450;

export class NoteMenu {
    /** onChange kommt nach jeder Auswahl, onDelete nach der Rückfrage, onClosed zum Schluss. */
    constructor({note, x, y, onChange, onDelete, onClosed}) {
        this._note = note;
        // Unsichtbarer Anker der Shell, auch ihre eigenen Desktopmenüs hängen daran
        Main.layoutManager.setDummyCursorGeometry(x, y, 0, 0);
        const anchor = Main.layoutManager.dummyCursor;
        this._menu = new PopupMenu.PopupMenu(anchor, 0, St.Side.TOP);
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        this._manager = new PopupMenu.PopupMenuManager(anchor);
        this._manager.addMenu(this._menu);
        // Offen lassen, damit man mehrere Arbeitsflächen nacheinander wählen kann
        this._menu.itemActivated = () => {};

        const {workspace_manager: manager} = global, active = manager.get_active_workspace_index();
        const choose = workspaces => {
            note.workspaces = workspaces;
            mark();
            onChange();
        };
        const all = this._menu.addAction(_('On all workspaces'), () => choose(null));
        const here = this._menu.addAction(_('Only on this workspace'), () => choose([active]));
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const items = Array.from({length: manager.n_workspaces}, (_item, index) =>
            this._menu.addAction(Meta.prefs_get_workspace_name(index), () => choose(toggled(note.workspaces, index))));
        const mark = () => {
            const {workspaces} = note, {DOT, CHECK, NONE} = PopupMenu.Ornament;
            all.setOrnament(workspaces ? NONE : DOT);
            here.setOrnament(workspaces?.length === 1 && workspaces[0] === active ? DOT : NONE);
            items.forEach((item, index) => item.setOrnament(workspaces?.includes(index) ? CHECK : NONE));
        };
        mark();

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        let asked = 0;
        const remove = this._menu.addAction(_('Delete'), () => {
            const now = GLib.get_monotonic_time() / 1000;
            if (!asked) {
                asked = now;
                remove.label.text = _('Really delete?');
                remove.label.style = 'color: #ff7b7b; font-weight: bold;';
            } else if (now - asked > DOUBLE_CLICK_MS) {
                this._menu.close();
                onDelete();
            }
        });
        this._menu.connect('open-state-changed', (_menu, isOpen) => {
            if (!isOpen)
                onClosed();
        });
    }

    open() {
        this._menu.open();
    }

    destroy() {
        this._menu.destroy();
    }
}
