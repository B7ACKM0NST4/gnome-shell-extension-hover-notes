// Hält alle Zettel auf dem Bildschirm, legt sie an und blendet sie hinter Fenstern aus.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {CardBox} from './cardBox.js';
import {clamp, px} from './compat.js';
import {CORNER_ROOM, CornerMenu} from './cornerMenu.js';
import {EdgeFlag} from './edgeFlag.js';
import {readEffects} from './effects.js';
import {NOTE_SIZE, StickyNote, TOP_GAP, restScale} from './freeNote.js';
import {around, besideBox, besideRow, nearestEdge, nearestFree, overlap, placeAt, stackSlot, tabSlots} from './layout.js';
import {NoteMenu} from './noteMenu.js';
import {TabDrag} from './tabDrag.js';
import {PAD_SIZE, TaskPad} from './taskPad.js';
import {look} from './styles.js';
import {TOOLBAR_HEIGHT} from './toolbar.js';
import {isOnWorkspace} from './workspaces.js';

const PEEK_END_MS = 1200;
const COVERING = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG, Meta.WindowType.UTILITY];

const STACK_END_MS = 600;
const TAB_GAP = 8, PAD_GAP = 14, STACK_OFFSET = 9;

export class Board {
    constructor(settings, store) {
        this.settings = settings;
        this.store = store;
        this._zones = [];
        this._shown = [];
        this._menu = this._tabDrag = null;
        this._peek = false;
        this._peekTimer = 0;
        this._syncId = 0;
        this.spread = false;
        this.spreadAt = 0;
        this._stackTimer = 0;

        const sync = () => this.queueSync();
        const rebuild = () => this.rebuild();
        this._signals = [
            [global.display, ['restacked', 'grab-op-end', 'in-fullscreen-changed'], sync],
            [global.window_manager, ['size-changed', 'minimize', 'unminimize', 'map', 'destroy', 'switch-workspace'], sync],
            [global.workspace_manager, ['active-workspace-changed', 'notify::n-workspaces'], () => {
                // Nur neu aufbauen, wenn hier wirklich andere Notizen liegen
                const {visibleNotes} = this;
                if (visibleNotes.length === this._shown.length && visibleNotes.every((note, i) => note === this._shown[i]))
                    sync();
                else
                    rebuild();
            }],
            [Main.overview, ['showing', 'hidden'], sync],
            [global.display, ['workareas-changed'], () => this.relayout()],
            [Main.layoutManager, ['monitors-changed'], rebuild],
            [settings, ['changed'], (_settings, key) => {
                // Die Lage des Stapels ändert sich beim Ziehen, da darf nichts neu gebaut werden
                if (key === 'card-sort')
                    this._zones.find(zone => zone instanceof CardBox)?.arrange();
                else if (key === 'box-x' || key.startsWith('tab-place-'))
                    this.relayout();
                else if (key === 'hidden' || key === 'overlay-opacity' || key.startsWith('on-top-'))
                    this.sync();
                else if (key !== 'stack-x' && key !== 'stack-y')
                    rebuild();
            }],
        ].flatMap(([object, names, handler]) => names.map(name => [object, object.connect(name, handler)]));
        this.rebuild();
    }

    /** Notizen auf der gerade sichtbaren Arbeitsfläche. */
    get visibleNotes() {
        const {workspace_manager: manager} = global, active = manager.get_active_workspace_index();
        return this.store.notes.filter(note => isOnWorkspace(note, active, manager.n_workspaces));
    }

    /** Rechtsklick-Menü einer Notiz. */
    openMenu(zone, note, x, y) {
        this._menu?.destroy();
        let changed = false;
        zone.holdOpen(true);
        this._menu = new NoteMenu({
            note, x, y,
            onChange: () => {
                changed = true;
                this.store.save();
            },
            onDelete: () => this.removeNote(note),
            onClosed: () => {
                // Inzwischen kann alles neu gebaut worden sein
                if (this._zones.includes(zone))
                    zone.holdOpen(false);
                if (changed)
                    this._rebuildSoon();
            },
        });
        this._menu.open();
    }

    get _pads() {
        return this._zones.filter(zone => zone instanceof TaskPad);
    }

    get _padNotes() {
        return this.visibleNotes.filter(({type}) => type === 'tasks');
    }

    /** Aufgabenblöcke liegen gemeinsam auf einem Stapel. */
    get stacked() {
        return this.settings.get_boolean('tasks-stacked') && this._padNotes.length > 1;
    }

    stackRect(note, {width, height}) {
        const {space} = this, notes = this._padNotes;
        return stackSlot({
            origin: {
                x: Math.round(space.x + this.settings.get_double('stack-x') * (space.width - width)),
                y: Math.round(space.y + this.settings.get_double('stack-y') * (space.height - height)),
            },
            size: {width, height}, index: notes.indexOf(note), count: notes.length, spread: this.spread, area: space,
            gap: px(PAD_GAP), offset: px(STACK_OFFSET),
        });
    }

    moveStack(x, y) {
        this.settings.set_double('stack-x', x);
        this.settings.set_double('stack-y', y);
        this._applyPads();
    }

    _applyPads() {
        this._pads.filter(pad => !pad.isOpen).forEach(pad => pad._apply(true));
        this.queueSync();
    }

    /** Der erste Block liegt oben, dann bleibt er beim Auffächern unter der Maus. */
    _orderStack() {
        if (this.stacked)
            this._pads.reverse().forEach(pad => this.raise(pad));
    }

    _setSpread(spread) {
        if (this._stackTimer)
            GLib.source_remove(this._stackTimer);
        this._stackTimer = 0;
        if (this.spread === spread)
            return;
        this.spread = spread;
        this.spreadAt = GLib.get_monotonic_time() / 1000;
        if (!spread)
            this._orderStack();
        this._applyPads();
    }

    _updateSpread() {
        if (!this.stacked) {
            this.spread = false;
            return;
        }
        const busy = () => this._pads.some(pad => pad.hover || pad.isOpen);
        if (busy()) {
            this._setSpread(true);
        } else if (this.spread && !this._stackTimer) {
            // Zwischen zwei Blöcken ist eine Lücke, die Maus darf sie überqueren
            this._stackTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, STACK_END_MS, () => {
                this._stackTimer = 0;
                if (!busy())
                    this._setSpread(false);
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    /** Aufgabenblöcke sollen nebeneinander liegen: rückt einen Block neben die anderen, falls er sie verdeckt. */
    separate(pad, others = this._pads.filter(other => other !== pad)) {
        if (this.stacked || !others.length)
            return;
        const rect = pad.restRect(), {space} = this, gap = px(PAD_GAP);
        const pads = others.map(other => other.restRect());
        if (!pads.some(other => overlap(other, rect, gap)))
            return;
        const all = [...pads, ...this._zones.filter(zone => zone !== pad && !(zone instanceof TaskPad)).map(zone => zone.restRect())];
        const spot = nearestFree(rect, all, space, gap) ?? nearestFree(rect, pads, space, gap);
        if (!spot)
            return;
        pad.note.x = (spot.x - space.x) / Math.max(1, space.width - rect.width);
        pad.note.y = (spot.y - space.y) / Math.max(1, space.height - rect.height);
        this.store.save();
        if (!pad.isOpen)
            pad._apply(false);
    }

    /** Fläche für frei liegende Zettel. In voller Größe bleibt Platz für Spirale und Leiste, sonst rückt der Zettel beim Öffnen. */
    get space() {
        const {area} = this;
        if (restScale(this.settings) < 1)
            return area;
        const top = px(TOP_GAP);
        return {x: area.x, y: area.y + top, width: area.width, height: area.height - top - px(TOOLBAR_HEIGHT)};
    }

    get area() {
        return Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
    }

    rebuild() {
        readEffects(this.settings);
        look.fallback = this.settings.get_string('default-style');
        this._zones.forEach(zone => zone.destroy());
        this._zones = [];
        // Ohne Bildschirm (etwa beim Abstecken) gibt es keinen Platz zum Zeichnen
        if (!Main.layoutManager.primaryMonitor)
            return;
        const notes = this._shown = this.visibleNotes;
        // Neuere liegen über älteren, sonst rutschte eine neue Notiz beim nächsten Aufbau unter einen Block
        for (const note of notes.filter(({type}) => type === 'note' || type === 'tasks'))
            this._add(note.type === 'note' ? new StickyNote(this, note) : new TaskPad(this, note));
        const cards = notes.filter(({type}) => type === 'card');
        if (cards.length)
            this._add(new CardBox(this, cards));
        notes.filter(({type}) => type === 'flag').forEach(note => this._add(new EdgeFlag(this, note, this.settings.get_string('tab-flag'))));
        const corner = this.settings.get_string('corner');
        if (corner !== 'off')
            this._add(new CornerMenu(this, corner));
        this.layoutTabs();
        // Erst jetzt stehen alle Zettel fest, denen die Blöcke ausweichen
        this._pads.forEach((pad, index, pads) => this.separate(pad, pads.slice(0, index)));
        this._orderStack();
        this.sync();
    }

    _add(zone) {
        zone.opacity = 0;
        zone.hide();
        Main.layoutManager.addChrome(zone);
        this._zones.push(zone);
        zone._apply(false);
        this.raise(zone);
    }

    raise(zone) {
        // Über den anderen Zetteln, aber unter den Meldungen von GNOME und den Menüs der Programme
        const above = [Main.messageTray, global.top_window_group].find(actor => actor.get_parent() === Main.uiGroup);
        if (above)
            Main.uiGroup.set_child_below_sibling(zone, above);
    }

    closeOthers(zone) {
        this._zones.filter(other => other !== zone).forEach(other => other.close());
    }

    /** Beschriftung der Haftstreifen ohne eigene Wahl. */
    get tabDefaults() {
        return {title: this.settings.get_string('tab-title'), letters: this.settings.get_int('tab-letters')};
    }

    get _flags() {
        return this._zones.filter(zone => zone instanceof EdgeFlag);
    }

    /** Einmal für alle Reiter rechnen, denn jeder schiebt die folgenden weiter. */
    layoutTabs() {
        const flags = this._flags, edge = this.settings.get_string('tab-flag');
        flags.forEach(flag => flag.tab.update());
        const rects = this._tabRow(flags, edge, this.settings.get_double(`tab-place-${edge}`));
        this._tabRects = new Map(flags.map((flag, index) => [flag, rects[index]]));
        flags.filter(flag => !flag.isOpen).forEach(flag => flag._apply(false));
    }

    /** Fläche für Reiter an diesem Rand; die Ecke zum Anlegen neuer Zettel bleibt frei. */
    _edgeArea(edge) {
        const {x, y, width, height} = this.area, area = {x, y, width, height};
        const corner = this.settings.get_string('corner'), room = px(CORNER_ROOM), side = edge === 'left' || edge === 'right';
        if (corner.split('-').includes(edge)) {
            const [start, length] = side ? ['y', 'height'] : ['x', 'width'];
            area[length] -= room;
            if (corner.includes(side ? 'top' : 'left'))
                area[start] += room;
        }
        return area;
    }

    /** Plätze einer Reihe von Reitern an einem Rand; place 0 ist sein Anfang, 1 sein Ende. */
    _tabRow(row, edge, place) {
        const sizes = row.map(({tab}) => ({width: tab.width, height: tab.height})), gap = px(TAB_GAP);
        const area = this._edgeArea(edge), slots = tabSlots(edge, sizes, area, gap, place);
        const box = row.length && edge === 'bottom' && this._zones.find(zone => zone instanceof CardBox)?.restRect();
        if (!box)
            return slots;
        return besideRow(slots, box, area, px(12)) ?? tabSlots(edge, sizes, besideBox(box, area, 0, px(12)), gap);
    }

    /** Alle Reiter auf einmal verschieben, am Rand entlang oder an einen anderen. */
    dragTabs(zone, startX, startY) {
        const row = this._flags, from = zone.edge;
        const isSide = edge => edge === 'left' || edge === 'right';
        const old = around(row.map(other => this.tabRect(other)));
        const held = isSide(from) ? startY - old.y : startX - old.x;
        this._tabDrag?.destroy();
        this._tabDrag = new TabDrag({
            actor: zone.tab.actor,
            spotAt: (x, y) => {
                const edge = nearestEdge(x, y, this.area), side = isSide(edge), area = this._edgeArea(edge);
                const {width, height} = around(this._tabRow(row, edge, 0));
                const [at, start, room, length] = side ? [y, area.y, area.height, height] : [x, area.x, area.width, width];
                // Die Gruppe bleibt da angefasst, wo man sie gegriffen hat; quer dazu nimmt man sie in der Mitte
                const grip = side === isSide(from) ? held : length / 2;
                const place = clamp((at - grip - start) / Math.max(1, room - length), 0, 1);
                return {edge, place, rect: around(this._tabRow(row, edge, place))};
            },
            onDrop: ({edge, place}) => {
                // Erst nach dem Loslassen, denn dabei werden die Reiter neu gebaut
                GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    if (this._destroyed)
                        return GLib.SOURCE_REMOVE;
                    this.settings.set_double(`tab-place-${edge}`, place);
                    this.settings.set_string('tab-flag', edge);
                    return GLib.SOURCE_REMOVE;
                });
            },
        });
    }

    tabRect(zone) {
        return this._tabRects?.get(zone) ?? {x: this.area.x, y: this.area.y, width: px(34), height: px(36)};
    }

    /** Eigene Einstellung der Notiz, sonst die für ihre Art. */
    isOnTop(note) {
        return note.onTop ?? this.settings.get_boolean(`on-top-${note.type}`);
    }

    /** Öffnet diese Art erst ein Klick statt schon die Maus darüber? */
    opensOnClick(type) {
        return this.settings.get_string(`open-${type}`) === 'click';
    }

    /** Was jede Leiste gleich macht, egal welche Art. */
    toolbarActions(note) {
        return {
            onAdd: () => this.createSoon(note.type),
            isOnTop: () => this.isOnTop(note),
            onToggleTop: () => {
                const wanted = !this.isOnTop(note);
                note.onTop = wanted === this.settings.get_boolean(`on-top-${note.type}`) ? null : wanted;
                this.store.save();
                this.queueSync();
            },
        };
    }

    relayout() {
        this.layoutTabs();
        this._zones.forEach(zone => zone._apply(false));
        this.queueSync();
    }

    refresh() {
        this._zones.forEach(zone => zone.refresh());
    }

    /** Legt einen Zettel an, zeigt ihn und setzt den Schreibcursor hinein. */
    create(type) {
        this.settings.set_boolean('hidden', false);
        const color = this.settings.get_string('default-color');
        const note = this.store.add({
            type, color, lines: this.settings.get_string('default-lines'),
            tilt: Math.round((Math.random() * 10 - 5) * 10) / 10,
            ...this._newSpot(type),
        });
        this.rebuild();
        const zone = this._zones.find(other => other.note === note) ?? this._zones.find(other => other instanceof CardBox);
        zone.setShown(true);
        this._createdAt = global.get_pointer();
        zone.startTyping(note);
        this.sync();
    }

    /**
     * Nach dem Anlegen liegt die ruhende Maus oft auf einem anderen Zettel, der unter dem Menü lag. Der soll nicht
     * aufgehen und dem neuen den Schreibcursor nehmen, bevor sich die Maus bewegt.
     */
    get pointerMoved() {
        const [x, y] = global.get_pointer(), [oldX, oldY] = this._createdAt ?? [-Infinity, 0];
        if (Math.hypot(x - oldX, y - oldY) < px(12))
            return false;
        this._createdAt = null;
        return true;
    }

    /** Für Knöpfe, die beim Anlegen selbst neu gebaut werden: erst nach ihrem Klick. */
    createSoon(type) {
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            if (!this._destroyed)
                this.create(type);
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Platz für einen neuen Zettel: der eingestellte, sonst der erste freie, zeilenweise von oben links. */
    _newSpot(type) {
        const {space} = this, size = type === 'tasks' ? PAD_SIZE : NOTE_SIZE, scale = restScale(this.settings), gap = px(24);
        const width = Math.round(px(size.width) * scale), height = Math.round(px(size.height) * scale);
        const rects = zones => zones.map(zone => zone.restRect()), taken = rects(this._zones);
        const place = ['note', 'tasks'].includes(type) ? this.settings.get_string(`place-${type}`) : 'free';
        const spot = place === 'free'
            ? nearestFree({x: space.x + gap, y: space.y + gap, width, height}, taken, space, gap)
            : placeAt(place, {width, height}, type === 'tasks' ? [taken, rects(this._pads)] : [taken], space, gap);
        if (!spot)
            return {x: Math.random() * 0.8, y: Math.random() * 0.7};
        return {x: (spot.x - space.x) / Math.max(1, space.width - width), y: (spot.y - space.y) / Math.max(1, space.height - height)};
    }

    remove(zone) {
        this.removeNote(zone.note);
    }

    removeNote(note) {
        this.store.remove(note);
        this._rebuildSoon();
    }

    /** Erst nach dem Klick aufräumen, der Knopf steckt noch in seinem eigenen Signal. */
    _rebuildSoon() {
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            if (!this._destroyed)
                this.rebuild();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Solange die Maus auf dem Panel-Symbol oder einem Zettel ist, liegen alle über den Fenstern. */
    peek(active) {
        if (this._peekTimer)
            GLib.source_remove(this._peekTimer);
        this._peekTimer = 0;
        if (active) {
            this._peek = true;
            this.sync();
            return;
        }
        this._peekTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PEEK_END_MS, () => {
            this._peekTimer = 0;
            if (!this._zones.some(zone => zone.hover || zone.isOpen))
                this._peek = false;
            this.sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    hoverChanged() {
        this._updateSpread();
        if (this._peek)
            this.peek(this._zones.some(zone => zone.hover));
    }

    /** Mehrere Fenstersignale kommen auf einmal; einmal rechnen reicht. */
    queueSync() {
        if (this._syncId)
            return;
        this._syncId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
            this._syncId = 0;
            this.sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    sync() {
        this._updateSpread();
        const hidden = Main.overview.visible || Main.layoutManager.primaryMonitor?.inFullscreen || this.settings.get_boolean('hidden');
        const faded = Math.round(this.settings.get_int('overlay-opacity') * 2.55);
        const windows = this._windowRects();
        for (const zone of this._zones) {
            const inUse = this._peek || zone.isOpen || this.spread && zone instanceof TaskPad;
            const covering = !inUse && windows.some(rect => overlap(rect, zone.restRect()));
            zone.setShown(!hidden && (!covering || zone.onTop), covering ? faded : 255);
        }
    }

    _windowRects() {
        return global.workspace_manager.get_active_workspace().list_windows()
            .filter(window => !window.minimized && COVERING.includes(window.get_window_type()))
            .map(window => window.get_frame_rect());
    }

    destroy() {
        this._destroyed = true;
        this._menu?.destroy();
        this._tabDrag?.destroy();
        this._menu = this._tabDrag = null;
        for (const id of [this._peekTimer, this._syncId, this._stackTimer]) {
            if (id)
                GLib.source_remove(id);
        }
        this._signals.forEach(([object, id]) => object.disconnect(id));
        this._zones.forEach(zone => zone.destroy());
        this._zones = [];
    }
}
