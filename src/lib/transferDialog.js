// Notizen speichern und laden: Auswahlfenster, nach Arten gegliedert, und die Dateidialoge dazu. Nur fürs Einstellungsfenster.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {title} from './cardSort.js';
import {_, fill} from './i18n.js';
import {TYPES, clean, dropOff, readSaved, today} from './store.js';
import {flat} from './taskTree.js';
import {fromFile, stateOf, toFile} from './transfer.js';

const typeNames = () => ({note: _('Sticky notes'), tasks: _('Task pads'), card: _('Index cards'), flag: _('Edge flags')});

export function transferGroup(window) {
    const group = new Adw.PreferencesGroup({title: _('Save and load notes'), description: _('You choose which notes to include')});
    const say = text => window.add_toast(new Adw.Toast({title: text, use_markup: false}));
    const add = (name, subtitle, label, onClick) => {
        const button = new Gtk.Button({label, valign: Gtk.Align.CENTER});
        button.connect('clicked', onClick);
        const row = new Adw.ActionRow({title: name, subtitle, activatable_widget: button});
        row.add_suffix(button);
        group.add(row);
    };
    add(_('Save to a file'), _('As a backup or for another computer'), _('Save…'), () => {
        const notes = readSaved();
        if (notes.length)
            chooseNotes(window, {heading: _('Save notes'), action: _('Save…'), notes}, chosen => saveTo(window, chosen, say));
        else
            say(_('There are no notes yet'));
    });
    add(_('Load from a file'), _('Loaded notes are added, nothing is overwritten'), _('Load…'), () => loadFrom(window, say));
    return group;
}

function jsonFilters() {
    const filter = new Gtk.FileFilter({name: _('Hover Notes files')});
    filter.add_suffix('json');
    const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
    filters.append(filter);
    return filters;
}

/** Ergebnis eines Dateidialogs; null, wenn der Nutzer abbricht. */
function picked(finish) {
    try {
        return finish();
    } catch (error) {
        if (!error.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED))
            console.error(`Hover Notes: ${error.message}`);
        return null;
    }
}

function saveTo(window, notes, say) {
    const dialog = new Gtk.FileDialog({title: _('Save notes'), initial_name: `hover-notes-${today()}.json`, filters: jsonFilters()});
    dialog.save(window, null, (_dialog, result) => {
        const file = picked(() => dialog.save_finish(result));
        if (!file)
            return;
        try {
            file.replace_contents(new TextEncoder().encode(toFile(notes)), null, false, Gio.FileCreateFlags.PRIVATE, null);
            say(fill(_('Saved notes: {count}'), {count: notes.length}));
        } catch (error) {
            say(fill(_('Could not save: {reason}'), {reason: error.message}));
        }
    });
}

function loadFrom(window, say) {
    const dialog = new Gtk.FileDialog({title: _('Load notes'), filters: jsonFilters()});
    dialog.open(window, null, (_dialog, result) => {
        const file = picked(() => dialog.open_finish(result));
        if (!file)
            return;
        let notes = [];
        try {
            notes = fromFile(new TextDecoder().decode(file.load_contents(null)[1])).map(clean);
        } catch (error) {
            console.error(`Hover Notes: ${error.message}`);
            say(_('This file contains no notes'));
            return;
        }
        if (!notes.length) {
            say(_('This file contains no notes'));
            return;
        }
        chooseNotes(window, {heading: _('Load notes'), action: _('Load'), notes, existing: readSaved()}, chosen => {
            try {
                dropOff(chosen);
                say(fill(_('Loaded notes: {count}'), {count: chosen.length}));
            } catch (error) {
                say(fill(_('Could not load: {reason}'), {reason: error.message}));
            }
        });
    });
}

/** Auswahl nach Arten. Beim Laden ist angehakt, was es hier noch nicht gibt. */
function chooseNotes(parent, {heading, action, notes, existing = []}, onDone) {
    const window = new Adw.Window({title: heading, transient_for: parent, modal: true, default_width: 480, default_height: 600});
    const chosen = new Set(notes.filter(note => stateOf(note, existing) === 'new'));
    const cancel = new Gtk.Button({label: _('Cancel')}), done = new Gtk.Button({label: action, css_classes: ['suggested-action']});
    const header = new Adw.HeaderBar({show_start_title_buttons: false, show_end_title_buttons: false});
    header.pack_start(cancel);
    header.pack_end(done);

    // Jeder Haken gehört zu einer Menge von Notizen; ein Klick ändert die Menge, danach richten sich alle Haken neu aus
    const checks = [];
    let updating = false;
    const update = () => {
        updating = true;
        for (const {check, group, onCount} of checks) {
            const count = group.filter(note => chosen.has(note)).length;
            check.active = count === group.length;
            check.inconsistent = count > 0 && count < group.length;
            onCount?.(count);
        }
        updating = false;
        done.sensitive = chosen.size > 0;
    };
    const addCheck = (row, group, onCount) => {
        const check = new Gtk.CheckButton({valign: Gtk.Align.CENTER});
        check.connect('toggled', () => {
            if (updating)
                return;
            const all = group.every(note => chosen.has(note));
            group.forEach(note => chosen[all ? 'delete' : 'add'](note));
            update();
        });
        row.add_prefix(check);
        checks.push({check, group, onCount});
        return check;
    };
    const counter = (row, total) => count => (row.subtitle = fill(_('{count} of {total} selected'), {count, total}));

    const list = new Adw.PreferencesGroup(), all = new Adw.ActionRow({title: _('All notes')});
    all.activatable_widget = addCheck(all, notes, counter(all, notes.length));
    list.add(all);
    const page = new Adw.PreferencesPage();
    page.add(list);
    const kinds = new Adw.PreferencesGroup();
    for (const type of TYPES) {
        const group = notes.filter(note => note.type === type);
        if (!group.length)
            continue;
        const expander = new Adw.ExpanderRow({title: typeNames()[type], expanded: true});
        addCheck(expander, group, counter(expander, group.length));
        for (const note of group) {
            const row = new Adw.ActionRow({use_markup: false, title: title(note) || _('Empty note'), title_lines: 1, subtitle: details(note, existing)});
            row.activatable_widget = addCheck(row, [note]);
            expander.add_row(row);
        }
        kinds.add(expander);
    }
    page.add(kinds);

    const view = new Adw.ToolbarView({content: page});
    view.add_top_bar(header);
    window.content = view;
    cancel.connect('clicked', () => window.close());
    done.connect('clicked', () => {
        window.close();
        onDone(notes.filter(note => chosen.has(note)));
    });
    const keys = new Gtk.ShortcutController();
    keys.add_shortcut(new Gtk.Shortcut({trigger: Gtk.ShortcutTrigger.parse_string('Escape'), action: Gtk.NamedAction.new('window.close')}));
    window.add_controller(keys);
    update();
    window.present();
}

function details(note, existing) {
    const parts = [], more = note.text.split('\n').slice(1).map(line => line.trim()).find(line => line);
    if (note.type === 'tasks')
        parts.push(fill(_('Tasks: {count}'), {count: flat(note.tasks).length}));
    else if (more)
        parts.push([...more].slice(0, 60).join(''));
    const state = stateOf(note, existing);
    if (state !== 'new')
        parts.push(state === 'same' ? _('Already there') : _('Already there with other content'));
    return parts.join(' · ');
}
