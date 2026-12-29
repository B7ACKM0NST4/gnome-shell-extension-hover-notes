// Spiralblock mit Aufgabenliste. Verkleinert zeigt der Deckel Titel und offene Aufgaben.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

import {canvas} from './canvas.js';
import {icon, px, verticalBox} from './compat.js';
import {editableText, markDark, paperScroll, paperStyle, setInk} from './editor.js';
import {ms} from './effects.js';
import {FreeNote, restScale} from './freeNote.js';
import {_, fill, n_} from './i18n.js';
import {MARGIN, drawCover, drawPad, drawWire} from './paper.js';
import {newTask, shortDate, today} from './store.js';
import {inkOf, lookOf, priorityColors, styleOf} from './styles.js';
import * as tree from './taskTree.js';

export const PAD_SIZE = {width: 290, height: 340};
const {width: WIDTH, height: HEIGHT} = PAD_SIZE, INDENT = 20, SPREAD_WAIT_MS = 700;

export const TaskPad = GObject.registerClass(
class TaskPad extends FreeNote {
    constructor(board, note) {
        super(board, note, WIDTH, HEIGHT);
        this._selected = null;
        this._refreshId = 0;
        this._scrollId = 0;
        this._drag = null;
        this.connect('destroy', () => {
            this._stopTaskDrag();
            this._clearSources();
        });
        this.refresh();
    }

    _tools() {
        return [];
    }

    _build() {
        const {note, inner, board: {settings, store}} = this;
        this._page = canvas(WIDTH + MARGIN * 2, HEIGHT + MARGIN * 2, cr => {
            cr.translate(MARGIN, MARGIN);
            drawPad(cr, WIDTH, HEIGHT, lookOf(note));
        }, {x: -px(MARGIN), y: -px(MARGIN)});
        inner.add_child(this._page);

        this._title = editableText({
            settings, text: note.text, size: 23, single_line_mode: true, activatable: true, line_wrap: false,
            x: px(16), y: px(28), width: px(WIDTH - 32),
            onChange: text => {
                note.text = text;
                store.save();
                this._refreshCover();
            },
            onEscape: () => this.close(),
        });
        this._title.connect('activate', () => this._entry.grab_key_focus());
        this.watchFocus(this._title);
        this._title.connect('key-focus-in', () => this._select(null));
        inner.add_child(this._title);

        this._list = verticalBox({x_expand: true});
        this._scroll = paperScroll(this._list, {x: 0, y: px(62), width: px(WIDTH), height: px(HEIGHT - 110)});
        inner.add_child(this._scroll);
        this._marker = new St.Widget({style_class: 'hover-notes-task-marker', height: px(4), visible: false});
        inner.add_child(this._marker);

        this._hint = new St.Label({text: _('New task, then Enter'), opacity: 160, x: px(16), y: px(HEIGHT - 38)});
        inner.add_child(this._hint);
        this._entry = editableText({
            settings, single_line_mode: true, activatable: true, line_wrap: false,
            x: px(16), y: px(HEIGHT - 38), width: px(WIDTH - 32), height: px(30),
            onChange: text => (this._hint.visible = !text),
            onEscape: () => this.close(),
        });
        this._entry.connect('activate', () => this._addTask());
        this.watchFocus(this._entry);
        this._entry.connect('key-focus-in', () => this._select(null));
        inner.add_child(this._entry);

        this._cover = new St.Widget({
            width: px(WIDTH), height: px(HEIGHT),
            pivot_point: new Graphene.Point({x: 0.5, y: 0.02}),
        });
        this._coverPaper = canvas(WIDTH + MARGIN * 2, HEIGHT + MARGIN * 2, cr => {
            cr.translate(MARGIN, MARGIN);
            drawCover(cr, WIDTH, HEIGHT, lookOf(note));
        }, {x: -px(MARGIN), y: -px(MARGIN)});
        this._cover.add_child(this._coverPaper);
        const label = verticalBox({style_class: 'hover-notes-cover-label', x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, x_expand: true, y_expand: true});
        this._coverTitle = new St.Label({style: paperStyle(settings, 30), x_align: Clutter.ActorAlign.CENTER});
        this._coverCount = new St.Label({style: paperStyle(settings, 23), x_align: Clutter.ActorAlign.CENTER});
        this._coverTitle.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        label.add_child(this._coverTitle);
        label.add_child(this._coverCount);
        this._coverDue = new St.Label({style: `${paperStyle(settings, 23)} color: ${priorityColors()[3]};`, x_align: Clutter.ActorAlign.CENTER});
        label.add_child(this._coverDue);
        const middle = new St.Widget({width: px(WIDTH), height: px(HEIGHT), layout_manager: new Clutter.BinLayout()});
        middle.add_child(label);
        this._cover.add_child(middle);
        inner.add_child(this._cover);
        inner.add_child(canvas(WIDTH, 28, (cr, w) => drawWire(cr, w), {y: -px(11)}));
    }

    restRect() {
        const rect = super.restRect();
        return this.board.stacked ? this.board.stackRect(this.note, rect) : rect;
    }

    _dropped(x, y) {
        if (this.board.stacked) {
            this.board.moveStack(x, y);
            return;
        }
        super._dropped(x, y);
        this.board.separate(this);
    }

    /** Im Stapel fächert die Maus erst alle Blöcke auf; der Block darunter öffnet erst, wenn sie bleibt. */
    _hoverChanged() {
        if (this.hover && !this.isOpen && this.board.stacked) {
            this.board.hoverChanged();
            if (this.opensOnClick)
                return;
            // Auch wenn die Maus auf dem Weg hierher schon einen anderen Block des Stapels berührt hat
            const wait = this.board.spreadAt + SPREAD_WAIT_MS - GLib.get_monotonic_time() / 1000;
            this._after(Math.max(wait, this.board.settings.get_int('hover-delay')), () => this.hover && this.board.pointerMoved && this.open());
            return;
        }
        super._hoverChanged();
    }

    startTyping() {
        this.open();
        this._title.grab_key_focus();
    }

    _apply(animate) {
        super._apply(animate);
        const cover = this._cover;
        cover.remove_all_transitions();
        // In voller Größe bleibt die Liste auch in Ruhe lesbar
        const uncovered = this.isOpen || restScale(this.board.settings) === 1;
        const flat = uncovered ? {rotation_angle_x: -110, opacity: 0} : {rotation_angle_x: 0, opacity: 255};
        if (uncovered && (!animate || !cover.visible)) {
            cover.set(flat);
            cover.hide();
            return;
        }
        cover.show();
        if (!animate) {
            cover.set(flat);
            return;
        }
        cover.ease({
            ...flat, duration: ms(380), mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            // Unsichtbar würde der Deckel weiter Klicks auf die Aufgaben abfangen
            onComplete: () => (cover.visible = !uncovered),
        });
    }

    close() {
        if (this.isOpen) {
            this._selected = null;
            tree.dropEmpty(this.note.tasks);
            this._changed();
        }
        super.close();
    }

    _clearSources() {
        for (const id of [this._refreshId, this._scrollId]) {
            if (id)
                GLib.source_remove(id);
        }
        this._refreshId = this._scrollId = 0;
    }

    /** Speichert und baut die Liste gleich neu, aber nicht mitten im Signal einer Zeile, die dabei verschwindet. */
    _changed() {
        this.board.store.save();
        if (this._refreshId)
            return;
        this._refreshId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._refreshId = 0;
            this.refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _addTask() {
        const text = this._entry.text.trim();
        if (!text)
            return;
        const task = newTask(text);
        this.note.tasks.push(task);
        tree.place(this.note.tasks, task);
        this._entry.text = '';
        this._changed();
    }

    /** Neue leere Aufgabe in dieser Liste, gleich zum Beschriften. */
    _insert(siblings, index) {
        const task = newTask();
        siblings.splice(index, 0, task);
        this._selected = task;
        this._changed();
    }

    _select(task) {
        if (this._selected === task)
            return;
        this._selected = task;
        this._updateToolbar();
    }

    _updateToolbar() {
        if (!this._toolbar)
            return;
        const task = this._selected, {tasks} = this.note;
        if (!task || !tree.locate(tasks, task)) {
            this._toolbar.showMain();
            return;
        }
        if (this._toolbar.datingTask === task)
            return;
        const act = fn => () => {
            fn();
            this._changed();
        };
        this._toolbar.showTask(task, {
            changed: act(() => tree.place(tasks, task)),
            outdent: tree.canOutdent(tasks, task) ? act(() => tree.outdent(tasks, task)) : null,
            indent: tree.canIndent(tasks, task) ? act(() => tree.indent(tasks, task)) : null,
            nest: tree.canNest(tasks, task) ? () => {
                tree.setDone(tasks, task, false);
                this._insert(task.children, task.children.length);
            } : null,
            back: () => this._entry.grab_key_focus(),
        });
    }

    /** Enter: nächste Aufgabe auf derselben Ebene. Auf einer leeren Zeile beendet es die Eingabe. */
    _enter(task) {
        if (!task.text.trim()) {
            tree.remove(this.note.tasks, task);
            this._entry.grab_key_focus();
            this._changed();
            return;
        }
        const {siblings, index} = tree.locate(this.note.tasks, task);
        this._insert(siblings, index + 1);
    }

    _taskKey(task, event) {
        const key = event.get_key_symbol();
        const back = key === Clutter.KEY_ISO_Left_Tab;
        if (key !== Clutter.KEY_Tab && !back)
            return Clutter.EVENT_PROPAGATE;
        const {tasks} = this.note;
        if (back ? tree.outdent(tasks, task) : tree.indent(tasks, task))
            this._changed();
        return Clutter.EVENT_STOP;
    }

    _row(task, depth) {
        const {settings, store} = this.board;
        const row = new St.BoxLayout({
            style_class: 'hover-notes-task', style: `padding-left: ${14 + depth * INDENT}px;`, x_expand: true, reactive: true, track_hover: true,
        });
        const box = new St.Button({
            style_class: 'hover-notes-check', can_focus: true, accessible_name: task.text, y_align: Clutter.ActorAlign.START,
            child: new St.Icon({gicon: icon('check'), style_class: 'hover-notes-check-icon', opacity: task.done ? 255 : 0}),
        });
        if (task.priority && !task.done)
            box.style = `border-color: ${this._colors[task.priority]};`;
        box.connect('clicked', () => {
            tree.toggle(this.note.tasks, task);
            this._changed();
        });
        row.add_child(box);

        const column = verticalBox({x_expand: true});
        const text = editableText({
            settings, text: task.text, ink: this._ink, activatable: true, x_expand: true,
            onChange: value => {
                task.text = value;
                store.save();
            },
            onEscape: () => this.close(),
        });
        text.connect('activate', () => this._enter(task));
        text.connect('key-press-event', (_actor, event) => this._taskKey(task, event));
        this.watchFocus(text);
        text.connect('key-focus-in', () => this._select(task));
        if (task.done) {
            const attributes = Pango.AttrList.new();
            attributes.insert(Pango.attr_strikethrough_new(true));
            text.set_attributes(attributes);
            text.opacity = 150;
        }
        column.add_child(text);
        const details = this._details(task);
        if (details)
            column.add_child(details);
        row.add_child(column);
        row.add_child(this._grip(task, depth, row));
        row.add_child(this._removeButton(task, row));
        this._rows.set(task, row);
        this._texts.set(task, text);
        return row;
    }

    /** Zeile unter der Aufgabe: Priorität als Ausrufezeichen und Fälligkeit, Überfälliges in Rot. */
    _details(task) {
        if (task.done || !task.priority && !task.due)
            return null;
        const line = new St.BoxLayout({style: 'spacing: 7px;'});
        const add = (text, color) => line.add_child(new St.Label({
            text, style: `${paperStyle(this.board.settings, 16, this._ink)}${color ? ` color: ${color}; font-weight: bold;` : ''}`,
        }));
        if (task.priority)
            add('!'.repeat(task.priority), this._colors[task.priority]);
        if (task.due) {
            const day = today();
            if (task.due < day)
                add(fill(_('overdue since {date}'), {date: shortDate(task.due)}), this._colors[3]);
            else
                add(task.due === day ? _('due today') : fill(_('due {date}'), {date: shortDate(task.due)}), task.due === day ? this._colors[2] : null);
        }
        return line;
    }

    _removeButton(task, row) {
        const remove = new St.Button({
            style_class: 'hover-notes-task-remove', accessible_name: _('Delete task'), y_align: Clutter.ActorAlign.START, opacity: 0,
            child: new St.Icon({gicon: icon('close'), style_class: 'hover-notes-check-icon'}),
        });
        let armed = !task.children.length;
        remove.connect('clicked', () => {
            // Mit Unterpunkten erst nach einem zweiten Klick, sonst ist schnell viel weg
            if (!armed) {
                armed = true;
                remove.add_style_class_name('armed');
                return;
            }
            tree.remove(this.note.tasks, task);
            if (this._selected && !tree.locate(this.note.tasks, this._selected))
                this._selected = null;
            this._changed();
        });
        row.connect('notify::hover', () => (remove.opacity = row.hover ? 200 : 0));
        return remove;
    }

    /** Griff zum Verschieben: hoch und runter ordnet um, nach links und rechts ändert die Ebene. */
    _grip(task, depth, row) {
        const grip = new St.Bin({
            style_class: 'hover-notes-task-grip', reactive: true, accessible_name: _('Move task'), y_align: Clutter.ActorAlign.START, opacity: 70,
            child: new St.Icon({gicon: icon('grip'), style_class: 'hover-notes-check-icon'}),
        });
        row.connect('notify::hover', () => (grip.opacity = row.hover ? 200 : 70));
        grip.connect('button-press-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_PRIMARY || this._drag)
                return Clutter.EVENT_PROPAGATE;
            this.open();
            this._keepOpen = true;
            const [x, y] = event.get_coords();
            this._drag = {task, depth, x, y, startX: this._listPoint(x, y)[0], startY: y, spot: null, moved: false, grab: global.stage.grab(grip)};
            // Am Rand der Liste weiterblättern, auch wenn die Maus stillhält
            this._drag.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
                this._scrollWhileDragging();
                return GLib.SOURCE_CONTINUE;
            });
            return Clutter.EVENT_STOP;
        });
        grip.connect('motion-event', (_actor, event) => {
            if (!this._drag)
                return Clutter.EVENT_PROPAGATE;
            [this._drag.x, this._drag.y] = event.get_coords();
            this._dragTask();
            return Clutter.EVENT_STOP;
        });
        grip.connect('button-release-event', () => {
            if (!this._drag)
                return Clutter.EVENT_PROPAGATE;
            const {spot} = this._drag;
            this._stopTaskDrag();
            if (spot && tree.drop(this.note.tasks, task, spot.gap, spot.depth))
                this._changed();
            if (!this.hover)
                this._hoverChanged();
            return Clutter.EVENT_STOP;
        });
        return grip;
    }

    /** Bildschirmpunkt in Koordinaten der Liste, auch wenn der Block schräg liegt. */
    _listPoint(x, y) {
        const [, listX, listY] = this._list.transform_stage_point(x, y);
        return [listX, listY];
    }

    _dragTask() {
        const drag = this._drag, {tasks} = this.note;
        const [x, y] = this._listPoint(drag.x, drag.y);
        if (!drag.moved && Math.abs(drag.y - drag.startY) < px(4) && Math.abs(x - drag.startX) < px(4))
            return;
        if (!drag.moved) {
            drag.moved = true;
            tree.flat([drag.task]).forEach(task => (this._rows.get(task).opacity = 90));
        }
        const rows = tree.rowsWithout(tasks, drag.task).map(({task}) => this._rows.get(task).get_allocation_box());
        const gap = rows.filter(box => (box.y1 + box.y2) / 2 < y).length;
        const spot = tree.dropSpot(tasks, drag.task, gap, drag.depth + Math.round((x - drag.startX) / px(INDENT)));
        drag.spot = spot && {...spot, gap};
        this._marker.visible = !!spot;
        if (!spot)
            return;
        const {vadjustment} = this._scroll;
        const lineY = (gap > 0 ? rows[gap - 1].y2 : 0) - vadjustment.value;
        const left = px(14 + spot.depth * INDENT);
        this._marker.set_position(left, this._scroll.y + Math.max(0, Math.min(vadjustment.page_size, lineY)) - px(2));
        this._marker.width = px(WIDTH - 14) - left;
    }

    _scrollWhileDragging() {
        const {vadjustment} = this._scroll, y = this._listPoint(this._drag.x, this._drag.y)[1] - vadjustment.value, edge = px(22);
        const step = y < edge ? -px(5) : y > vadjustment.page_size - edge ? px(5) : 0;
        if (!step || !this._drag.moved)
            return;
        vadjustment.value += step;
        this._dragTask();
    }

    _stopTaskDrag() {
        const drag = this._drag;
        if (!drag)
            return;
        this._drag = null;
        GLib.source_remove(drag.timer);
        drag.grab.dismiss();
        this._keepOpen = false;
        this._marker.hide();
        this._rows.forEach(row => (row.opacity = 255));
    }

    _refreshCover() {
        const tasks = tree.flat(this.note.tasks).filter(task => !task.done), open = tasks.length;
        const due = tasks.filter(task => task.due && task.due <= today()).length;
        this._coverDue.text = n_('{count} due', '{count} due', due);
        this._coverDue.visible = due > 0;
        this._coverTitle.text = this.note.text || _('Tasks');
        this._coverCount.text = open || !this.note.tasks.length ? n_('{count} open', '{count} open', open) : _('All done');
    }

    _addRows(tasks, depth) {
        for (const task of tasks) {
            this._list.add_child(this._row(task, depth));
            this._addRows(task.children, depth + 1);
        }
    }

    refresh() {
        const task = this._selected, cursor = this._texts?.get(task)?.cursor_position ?? -1;
        this._stopTaskDrag();
        this._texts = new Map();
        this._rows = new Map();
        // Den Fokus kurz selbst halten, sonst ginge er beim Abbau der Zeilen an ein Fenster
        const focused = this.isOpen && global.stage.key_focus;
        if (focused && this._list.contains(focused))
            this.grab_key_focus();
        const style = styleOf(this.note);
        this._ink = inkOf(style);
        this._colors = priorityColors(style);
        [this._title, this._entry].forEach(actor => setInk(actor, this._ink));
        this._hint.style = paperStyle(this.board.settings, 19, this._ink);
        [this._scroll, this._marker].forEach(actor => markDark(actor, style));
        this._list.destroy_all_children();
        tree.dropEmpty(this.note.tasks, task);
        this._addRows(this.note.tasks, 0);
        this._refreshCover();
        this._page.queue_repaint();
        this._coverPaper.queue_repaint();
        const text = this.isOpen && this._texts.get(task);
        if (text) {
            text.grab_key_focus();
            // set_cursor_position ließe das andere Ende der Markierung stehen, Tippen würde dann Text löschen
            const at = cursor < 0 ? [...text.text].length : cursor;
            text.set_selection(at, at);
            this._scrollTo(text);
        } else if (this.has_key_focus()) {
            this._entry.grab_key_focus();
        }
        this._updateToolbar();
    }

    /** Erst nach dem nächsten Layout, vorher hat die neue Zeile noch keine Lage. */
    _scrollTo(actor) {
        if (this._scrollId)
            GLib.source_remove(this._scrollId);
        this._scrollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
            this._scrollId = 0;
            if ([...this._texts.values()].includes(actor))
                ensureActorVisibleInScrollView(this._scroll, actor);
            return GLib.SOURCE_REMOVE;
        });
    }
});
