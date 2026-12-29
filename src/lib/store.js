// Notizen im Speicher und als JSON-Datei unter ~/.local/share/hover-notes/.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {MAX_LETTERS, MIN_LETTERS, TAB_TITLES} from './palette.js';
import {cleanWorkspaces} from './workspaces.js';
import {MAX_DEPTH, PRIORITIES} from './taskTree.js';
import {STYLES} from './styles.js';
import {fromFile, toFile, withFreshIds} from './transfer.js';

const SAVE_DELAY_MS = 600;
export const TYPES = ['note', 'tasks', 'card', 'flag'];

export const today = () => GLib.DateTime.new_now_local().format('%Y-%m-%d');

/** Verschiebt ein Datum „JJJJ-MM-TT“ um Tage. */
export function addDays(date, days) {
    const [year, month, day] = date.split('-').map(Number);
    return GLib.DateTime.new_local(year, month, day, 12, 0, 0).add_days(days).format('%Y-%m-%d');
}

/** Datum kurz in der Sprache des Systems, etwa „2. Jan.“. */
export function shortDate(date) {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day, 12).toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
}

export const isExpired = note => !!note.remind && note.remind < today();

const cleanDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

export const newTask = (text = '') => ({text, done: false, due: null, reminded: null, priority: 0, children: []});

function cleanTasks(raw, depth = 1) {
    if (!Array.isArray(raw) || depth > MAX_DEPTH)
        return [];
    return raw.filter(task => task && typeof task === 'object').map(task => ({
        text: typeof task.text === 'string' ? task.text : '',
        done: task.done === true,
        due: cleanDate(task.due),
        reminded: cleanDate(task.reminded),
        priority: Number.isInteger(task.priority) ? Math.max(0, Math.min(PRIORITIES, task.priority)) : 0,
        children: cleanTasks(task.children, depth + 1),
    }));
}

/** Fehlende oder kaputte Felder ergänzen, damit eine von Hand geänderte Datei nichts zum Absturz bringt. */
export function clean(raw) {
    const text = value => typeof value === 'string' ? value : '';
    const share = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.2;
    // null: Standardgröße
    const size = value => Number.isFinite(value) && value > 0 ? value : null;
    return {
        id: text(raw.id) || GLib.uuid_string_random(),
        type: TYPES.includes(raw.type) ? raw.type : 'note',
        text: text(raw.text),
        color: text(raw.color) || 'yellow',
        lines: text(raw.lines) || 'none',
        // null: der Stil aus den Einstellungen
        style: STYLES.includes(raw.style) ? raw.style : null,
        x: share(raw.x),
        y: share(raw.y),
        width: size(raw.width),
        height: size(raw.height),
        tilt: Number.isFinite(raw.tilt) ? raw.tilt : 0,
        important: raw.important === true,
        remind: cleanDate(raw.remind),
        reminded: cleanDate(raw.reminded),
        // null: so wie für die ganze Art eingestellt
        onTop: typeof raw.onTop === 'boolean' ? raw.onTop : null,
        // Beschriftung eines Haftstreifens; null: wie in den Einstellungen
        tabTitle: TAB_TITLES.includes(raw.tabTitle) ? raw.tabTitle : null,
        tabLetters: Number.isInteger(raw.tabLetters) ? Math.max(MIN_LETTERS, Math.min(MAX_LETTERS, raw.tabLetters)) : null,
        workspaces: cleanWorkspaces(raw.workspaces),
        tasks: cleanTasks(raw.tasks),
    };
}

const FOLDER = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_data_dir(), 'hover-notes']));
/** Hier legt das Einstellungsfenster geladene Notizen ab. notes.json selbst schreibt nur die Shell, sonst überschrieben sich beide. */
const INBOX = FOLDER.get_child('import.json');

const isMissing = error => error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND);

function readNotes(file) {
    return fromFile(new TextDecoder().decode(file.load_contents(null)[1])).map(clean);
}

/** Leere Liste, wenn es die Datei nicht gibt oder sie unlesbar ist. */
function readOr(file) {
    try {
        return readNotes(file);
    } catch (error) {
        if (!isMissing(error))
            console.error(`Hover Notes: could not read ${file.get_path()}: ${error.message}`);
        return [];
    }
}

/** Stand auf der Platte, fürs Einstellungsfenster. */
export const readSaved = () => readOr(FOLDER.get_child('notes.json'));

/** Übergibt Notizen an die Shell. Läuft die Extension gerade nicht, warten sie dort auf sie. */
export function dropOff(notes) {
    GLib.mkdir_with_parents(FOLDER.get_path(), 0o700);
    const bytes = new TextEncoder().encode(toFile([...readOr(INBOX), ...notes])), draft = FOLDER.get_child('import.tmp');
    // Erst fertig schreiben, dann umbenennen, damit die Shell nie eine halbe Datei liest
    draft.replace_contents(bytes, null, false, Gio.FileCreateFlags.PRIVATE, null);
    draft.move(INBOX, Gio.FileCopyFlags.OVERWRITE, null, null);
}

export class Store {
    constructor() {
        this._file = FOLDER.get_child('notes.json');
        this._timer = 0;
        this.isNew = false;
        this.notes = this._load();
    }

    _load() {
        try {
            return readNotes(this._file);
        } catch (error) {
            if (isMissing(error)) {
                this.isNew = true;
                return [];
            }
            // Nie überschreiben, was wir nicht lesen konnten: Original beiseitelegen
            console.error(`Hover Notes: could not read ${this._file.get_path()}: ${error.message}`);
            const backup = this._file.get_parent().get_child(`notes-unreadable-${Date.now()}.json`);
            this._file.copy(backup, Gio.FileCopyFlags.NONE, null, null);
            return [];
        }
    }

    /** Nimmt geladene Notizen an, gleich und sobald neue kommen. */
    watchInbox(onLoaded) {
        GLib.mkdir_with_parents(FOLDER.get_path(), 0o700);
        const take = () => {
            if (!INBOX.query_exists(null))
                return;
            const notes = withFreshIds(readOr(INBOX), this.notes, GLib.uuid_string_random);
            INBOX.delete(null);
            if (!notes.length)
                return;
            this.notes.push(...notes);
            this.save();
            onLoaded();
        };
        this._monitor = INBOX.monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._monitor.connect('changed', take);
        take();
    }

    add(values) {
        const note = clean(values);
        this.notes.push(note);
        this.save();
        return note;
    }

    remove(note) {
        this.notes = this.notes.filter(other => other !== note);
        this.save();
    }

    /** Gesammelt speichern, damit nicht jeder Tastendruck auf die Platte schreibt. */
    save() {
        if (this._timer)
            return;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_DELAY_MS, () => {
            this._timer = 0;
            this._write();
            return GLib.SOURCE_REMOVE;
        });
    }

    _write() {
        try {
            GLib.mkdir_with_parents(this._file.get_parent().get_path(), 0o700);
            const bytes = new TextEncoder().encode(toFile(this.notes));
            // PRIVATE: Notizen gehen andere Benutzer des Rechners nichts an
            this._file.replace_contents(bytes, null, true, Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            console.error(`Hover Notes: could not save: ${error.message}`);
        }
    }

    destroy() {
        this._monitor?.cancel();
        this._monitor = null;
        if (!this._timer)
            return;
        GLib.source_remove(this._timer);
        this._timer = 0;
        this._write();
    }
}
