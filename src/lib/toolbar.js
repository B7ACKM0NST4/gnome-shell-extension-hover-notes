// Kleine Leiste am offenen Zettel: gleiche Art neu anlegen, Farbe, Stil, Linien, wichtig, Erinnerung, löschen.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {canvas} from './canvas.js';
import {clamp, icon, px, verticalBox} from './compat.js';
import {_} from './i18n.js';
import {COLORS, LINES, MAX_LETTERS, MIN_LETTERS, TAB_TITLES, cardSortNames, colorNames, css, lineNames, paperColor, tabTitleNames} from './palette.js';
import {drawPattern, drawSticky} from './paper.js';
import {addDays, shortDate, today} from './store.js';
import {STYLES, priorityColors, styleNames, styleOf} from './styles.js';
import {PRIORITIES} from './taskTree.js';

export const TOOLBAR_HEIGHT = 44;
const DOUBLE_CLICK_MS = 450, LIST_ROW = 34, LIST_WIDTH = 160, STYLE_COLUMNS = 4, STYLE_SIZE = 37;

export const priorityNames = () => [_('No priority'), _('Low priority'), _('Medium priority'), _('High priority')];

const newNames = () => ({
    note: _('New sticky note'), tasks: _('New task pad'), card: _('New index card'), flag: _('New edge flag'),
});

export class Toolbar {
    /** onAdd legt einen neuen Zettel derselben Art an, onChange kommt nach jeder Änderung, onDelete nach der Rückfrage. dropDown klappt Listen nach unten auf statt nach oben. */
    constructor({note, width, tools, dropDown = false, tabDefaults, sort, onSort, onAdd, isOnTop, onToggleTop, onChange, onDelete}) {
        Object.assign(this, {_dropDown: dropDown, _tabDefaults: tabDefaults, _note: note, _tools: tools, _sort: sort, _onSort: onSort, _onAdd: onAdd, _isOnTop: isOnTop, _onToggleTop: onToggleTop, _onChange: onChange, _onDelete: onDelete});
        this.actor = new St.BoxLayout({
            style_class: 'hover-notes-toolbar', reactive: true, width: px(width), height: px(TOOLBAR_HEIGHT - 8),
        });
        this.actor.layout_manager.homogeneous = false;
        this.actor.connect('destroy', () => this._closeList());
        this.showMain();
    }

    _button({name, label, child, active = false, onClick, expand = true}) {
        const button = new St.Button({
            style_class: 'hover-notes-tool', accessible_name: label, can_focus: true, x_expand: expand,
            y_align: Clutter.ActorAlign.CENTER,
            child: child ?? new St.Icon({gicon: icon(name), style_class: 'hover-notes-tool-icon'}),
        });
        if (active)
            button.add_style_class_name('active');
        button.connect('clicked', onClick);
        this.actor.add_child(button);
        return button;
    }

    _swatch(color, active) {
        const dot = new St.Bin({style_class: 'hover-notes-swatch', style: `background-color: ${css(paperColor(color))};`});
        if (active)
            dot.add_style_class_name('active');
        return dot;
    }

    _changed() {
        this._onChange();
    }

    _showLines(button) {
        const note = this._note, list = this._openList(button, LINES.length);
        for (const kind of LINES) {
            const row = new St.BoxLayout({style: 'spacing: 10px;', x_expand: true});
            row.add_child(canvas(24, 24, (cr, w, h) => drawPattern(cr, w, h, kind, note.color), {y_align: Clutter.ActorAlign.CENTER}));
            row.add_child(new St.Label({text: lineNames()[kind], style: 'color: #f2f2f3;', y_align: Clutter.ActorAlign.CENTER}));
            const entry = new St.Button({
                style_class: 'hover-notes-corner-entry', child: row, can_focus: true, accessible_name: lineNames()[kind],
                height: px(LIST_ROW), x_align: Clutter.ActorAlign.FILL,
            });
            if (kind === note.lines)
                entry.add_style_class_name('active');
            entry.connect('clicked', () => {
                note.lines = kind;
                // Zuletzt melden: der Zettel baut daraufhin die ganze Leiste neu
                this.showMain();
                this._changed();
            });
            list.add_child(entry);
        }
    }

    /** Kleine Vorschaubilder aller Stile in der Farbe der Notiz, das letzte Feld nimmt wieder den aus den Einstellungen. */
    _showStyles(button) {
        const note = this._note, names = {...styleNames(), auto: _('As in settings')}, choices = [...STYLES, 'auto'], rows = Math.ceil(choices.length / STYLE_COLUMNS);
        const list = this._openList(button, (rows * STYLE_SIZE + LIST_ROW - 6) / LIST_ROW);
        const name = new St.Label({style: 'color: #f2f2f3;', height: px(LIST_ROW - 6), x_align: Clutter.ActorAlign.CENTER});
        const current = note.style ?? 'auto';
        name.clutter_text.y_align = Clutter.ActorAlign.CENTER;
        const showName = style => (name.text = names[style]);
        let row;
        choices.forEach((style, i) => {
            if (i % STYLE_COLUMNS === 0) {
                row = new St.BoxLayout();
                list.add_child(row);
            }
            const child = style === 'auto' ? this._label(_('Auto')) : canvas(30, 30, cr => {
                cr.translate(2, 2);
                cr.scale(26 / 120, 26 / 120);
                drawSticky(cr, 120, 120, {color: note.color, style, id: note.id});
            }, {x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
            const entry = new St.Button({
                style_class: 'hover-notes-style-entry', child, can_focus: true, track_hover: true, accessible_name: names[style], width: px(STYLE_SIZE), height: px(STYLE_SIZE),
            });
            if (style === current)
                entry.add_style_class_name('active');
            const point = () => showName(entry.hover || entry.has_key_focus() ? style : current);
            entry.connect('notify::hover', point);
            entry.connect('key-focus-in', point);
            entry.connect('clicked', () => {
                note.style = style === 'auto' ? null : style;
                // Zuletzt melden: der Zettel baut daraufhin die ganze Leiste neu
                this.showMain();
                this._changed();
            });
            row.add_child(entry);
        });
        showName(current);
        list.add_child(name);
    }

    /** Beschriftung eines Haftstreifens. Die Liste bleibt offen, damit man die Anzahl gleich mit einstellen kann. */
    _showTabText(button) {
        const note = this._note, defaults = this._tabDefaults, list = this._openList(button, TAB_TITLES.length + 1);
        const entries = TAB_TITLES.map(mode => {
            const entry = new St.Button({
                style_class: 'hover-notes-corner-entry', can_focus: true, accessible_name: tabTitleNames()[mode], height: px(LIST_ROW), x_align: Clutter.ActorAlign.FILL,
                child: new St.Label({text: tabTitleNames()[mode], style: 'color: #f2f2f3;', x_expand: true, x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER}),
            });
            entry.connect('clicked', () => set(mode));
            list.add_child(entry);
            return entry;
        });
        const row = new St.BoxLayout({height: px(LIST_ROW)});
        const count = new St.Label({style: 'color: #f2f2f3;', x_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        const step = (text, name, by) => {
            const stepper = new St.Button({style_class: 'hover-notes-corner-entry', label: text, accessible_name: name, can_focus: true, style: 'color: #f2f2f3;'});
            stepper.connect('clicked', () => set('short', clamp((note.tabLetters ?? defaults.letters) + by, MIN_LETTERS, MAX_LETTERS)));
            return stepper;
        };
        [step('−', _('Fewer letters'), -1), count, step('+', _('More letters'), 1)].forEach(actor => row.add_child(actor));
        list.add_child(row);
        const show = () => {
            const current = note.tabTitle ?? defaults.title;
            entries.forEach((entry, i) => entry[TAB_TITLES[i] === current ? 'add_style_class_name' : 'remove_style_class_name']('active'));
            count.text = _('Letters: {count}').replace('{count}', note.tabLetters ?? defaults.letters);
            row.opacity = current === 'short' ? 255 : 130;
        };
        const set = (mode, letters = note.tabLetters) => {
            Object.assign(note, {tabTitle: mode, tabLetters: letters});
            show();
            this._changed();
        };
        show();
    }

    /** Leere Liste über dem Papier: nur dort nimmt der Zettel unter X11 Klicks an. */
    _openList(button, rows) {
        const parent = this.actor.get_parent(), height = rows * LIST_ROW + 12;
        const list = verticalBox({style_class: 'hover-notes-corner', reactive: true, width: px(LIST_WIDTH), height: px(height)});
        const bar = this.actor, middle = bar.x + button.x + button.width / 2;
        list.set_position(
            clamp(Math.round(middle - px(LIST_WIDTH) / 2), 0, parent.width - px(LIST_WIDTH)),
            this._dropDown ? bar.y + bar.height + px(4) : bar.y - px(height + 4));
        parent.add_child(list);
        // Ein Klick daneben klappt die Liste zu; auf dem Knopf selbst erledigt das der Knopf
        const id = parent.connect('captured-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.BUTTON_PRESS) {
                const target = global.stage.get_event_actor(event);
                if (!list.contains(target) && !button.contains(target))
                    this._closeList();
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._list = {actor: list, parent, id};
        // Räumt der Zettel sich selbst ab, ist die Liste mit weg
        list.connect('destroy', () => (this._list = null));
        return list;
    }

    _closeList() {
        if (!this._list)
            return;
        const {actor, parent, id} = this._list;
        parent.disconnect(id);
        actor.destroy();
    }

    showMain() {
        const note = this._note;
        this.datingTask = null;
        this._closeList();
        this.actor.destroy_all_children();
        this._button({name: 'plus', label: newNames()[note.type], onClick: () => this._onAdd()});
        this._button({label: _('Color'), child: this._swatch(note.color, true), onClick: () => this._showColors()});
        const styles = this._button({
            name: 'style', label: `${_('Style')}: ${styleNames()[styleOf(note)]}`, onClick: () => this._list ? this._closeList() : this._showStyles(styles),
        });
        if (this._tools.includes('lines')) {
            const button = this._button({
                name: 'lines', label: `${_('Lines')}: ${lineNames()[note.lines]}`, active: note.lines !== 'none',
                onClick: () => this._list ? this._closeList() : this._showLines(button),
            });
        }
        if (this._tools.includes('tab')) {
            const button = this._button({
                label: _('Text on the tab'), child: this._label('Aa'), onClick: () => this._list ? this._closeList() : this._showTabText(button),
            });
        }
        if (this._tools.includes('sort')) {
            // „↕“ steht für die eigene Reihenfolge
            const sign = {own: '↕', name: 'A–Z', number: '1–9'}[this._sort];
            this._button({
                label: `${_('Order of the cards')}: ${cardSortNames()[this._sort]}`, child: this._label(sign),
                active: this._sort !== 'own', onClick: () => this._onSort(),
            });
        }
        if (this._tools.includes('important')) {
            this._button({
                name: 'pin', label: _('Important'), active: note.important,
                onClick: () => {
                    note.important = !note.important;
                    this._changed();
                    this.showMain();
                },
            });
        }
        if (this._tools.includes('reminder')) {
            this._button({
                name: 'bell', label: _('Remind me until a date'), active: !!note.remind,
                onClick: () => {
                    const change = date => {
                        note.remind = date;
                        note.reminded = null;
                        this._changed();
                    };
                    if (!note.remind)
                        change(addDays(today(), 1));
                    this._showDate(() => note.remind, change, _('No reminder'), () => this.showMain());
                },
            });
        }
        this._button({
            name: 'top', label: _('Above windows'), active: this._isOnTop(),
            onClick: () => {
                this._onToggleTop();
                this.showMain();
            },
        });
        this._button({name: 'trash', label: _('Delete'), onClick: () => this._showConfirm()});
    }

    _showColors() {
        this.actor.destroy_all_children();
        const names = colorNames();
        for (const color of Object.keys(COLORS)) {
            this._button({
                label: names[color], child: this._swatch(color, color === this._note.color),
                onClick: () => {
                    this._note.color = color;
                    this._changed();
                    this.showMain();
                },
            });
        }
    }

    _label(text, style = 'hover-notes-tool-label') {
        return new St.Label({text, style_class: style, y_align: Clutter.ActorAlign.CENTER, x_align: Clutter.ActorAlign.CENTER, x_expand: true});
    }

    /** Datum in Schritten einstellen; get liest es, set schreibt es (null entfernt es). */
    _showDate(get, set, clearLabel, onDone) {
        this.actor.destroy_all_children();
        const step = (label, text, days) => this._button({
            label, child: this._label(text), expand: false,
            onClick: () => {
                set(addDays(get(), days));
                this._showDate(get, set, clearLabel, onDone);
            },
        });
        step(_('One day earlier'), '−', -1);
        this.actor.add_child(this._label(shortDate(get()), 'hover-notes-date'));
        step(_('One day later'), '+', 1);
        step(_('One week later'), '+7', 7);
        this._button({
            name: 'close', label: clearLabel, expand: false,
            onClick: () => {
                set(null);
                onDone();
            },
        });
        this._button({name: 'check', label: _('Done'), expand: false, onClick: onDone});
    }

    /**
     * Werkzeuge für die ausgewählte Aufgabe. actions: indent, outdent, nest (null, wenn gerade nicht möglich),
     * changed nach jeder Änderung und back zum Abwählen.
     */
    showTask(task, actions) {
        this.actor.destroy_all_children();
        // Solange das Datum offen ist, darf ein Neuaufbau der Liste die Leiste nicht zurücksetzen
        this.datingTask = null;
        const again = () => this.showTask(task, actions);
        const flag = this._button({
            name: 'flag', label: priorityNames()[task.priority], active: task.priority > 0,
            onClick: () => {
                // Erster Klick gleich auf „hoch“, danach abwärts bis „keine“
                task.priority = (task.priority + PRIORITIES) % (PRIORITIES + 1);
                actions.changed();
                again();
            },
        });
        if (task.priority)
            flag.style = `background-color: ${priorityColors()[task.priority]};`;
        this._button({
            name: 'calendar', label: _('Due date'), active: !!task.due,
            onClick: () => {
                const change = date => {
                    task.due = date;
                    task.reminded = null;
                    actions.changed();
                };
                this.datingTask = task;
                if (!task.due)
                    change(today());
                this._showDate(() => task.due, change, _('No due date'), again);
            },
        });
        for (const [name, label, action] of [
            ['outdent', _('Move left'), actions.outdent],
            ['indent', _('Make subtask'), actions.indent],
            ['subtask', _('Add subtask'), actions.nest],
        ]) {
            const button = this._button({name, label, onClick: () => action?.()});
            button.reactive = !!action;
            button.opacity = action ? 255 : 90;
        }
        this._button({name: 'check', label: _('Done'), onClick: actions.back});
    }

    _showConfirm() {
        this.actor.destroy_all_children();
        this._button({label: _('Keep'), child: this._label(_('Keep')), onClick: () => this.showMain()});
        // Liegt unter dem Papierkorb, ein Doppelklick dort darf nicht gleich löschen
        const shownAt = Date.now();
        this._button({
            label: _('Delete'), child: this._label(_('Delete')),
            onClick: () => Date.now() - shownAt > DOUBLE_CLICK_MS && this._onDelete(),
        }).add_style_class_name('danger');
    }
}
