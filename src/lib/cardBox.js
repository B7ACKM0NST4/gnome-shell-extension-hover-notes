// Karteikasten am unteren Rand: jede Karte hat einen Reiter und zieht sich beim Darüberfahren heraus.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {CORNER_ROOM} from './cornerMenu.js';
import {CARD_SORTS, sorted, title} from './cardSort.js';
import {canvas} from './canvas.js';
import {clamp, px} from './compat.js';
import {Editor, paperStyle} from './editor.js';
import {ms} from './effects.js';
import {_} from './i18n.js';
import {dockCenter} from './layout.js';
import {MARGIN, drawBox, drawCard} from './paper.js';
import {inkOf, lookOf, styleOf} from './styles.js';
import {TOOLBAR_HEIGHT, Toolbar} from './toolbar.js';
import {HoverZone, move} from './zone.js';

const WIDTH = 336, FRONT = 64, CARD_W = 304, CARD_H = 230, TAB_H = 26, STEP = 24, TOOLBAR_W = 250, TEXT_TOP = TAB_H + 34;
/** So viel der offenen Karte ragt über die Reiter der anderen. */
const LIFT = 176;
/** So weit schaut die Karte unter der Maus heraus, bevor man sie anklickt. */
const HOVER_LIFT = 9;
/** So nah an der Bildschirmmitte rastet der Kasten ein. */
const DOCK_REACH = 36;
const EDITOR_H = LIFT - 34;

export const CardBox = GObject.registerClass(
class CardBox extends HoverZone {
    constructor(board, notes) {
        super(board);
        this._active = null;
        this._dragged = null;
        this._tabW = Math.min(92, (CARD_W - 12) / notes.length);
        this._tabStep = (CARD_W - 12 - this._tabW) / Math.max(1, notes.length - 1);
        this._cards = sorted(notes, this._sort).map(note => this._createCard(note));
        this.connect('destroy', () => {
            this._endTabDrag();
            this._boxDrag?.grab.dismiss();
        });
        this._front = new St.Widget({width: px(WIDTH), height: px(FRONT), reactive: true, layout_manager: new Clutter.BinLayout()});
        this._front.add_child(canvas(WIDTH, FRONT, (cr, w, h) => drawBox(cr, w, h)));
        const label = new St.Label({text: _('Notes'), style_class: 'hover-notes-box-label', style: paperStyle(board.settings), x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        this._front.add_child(label);
        this._watchBoxDrag();
        this.add_child(this._front);
        this.clip_to_allocation = true;
        this._placeCards();
    }

    get opensOnClick() {
        return this.board.opensOnClick('card');
    }

    /** Der Kasten hat nur eine Ebene; eine Karte, die oben bleiben soll, hält ihn oben. */
    get onTop() {
        return this._cards.some(({note}) => this.board.isOnTop(note));
    }

    noteAt(actor) {
        return this._cards.find(card => card.actor.contains(actor))?.note;
    }

    get _sort() {
        return this.board.settings.get_string('card-sort');
    }

    /** Nach einer neuen Sortierung oder geänderten Titeln. */
    arrange() {
        const order = sorted(this.board.store.notes.filter(note => note.type === 'card'), this._sort);
        this._cards.sort((a, b) => order.indexOf(a.note) - order.indexOf(b.note));
        this._placeCards();
        this._apply(true);
    }

    _placeCards() {
        this._cards.forEach((card, index) => {
            card.index = index;
            card.tabX = 6 + index * this._tabStep;
            card.tab.x = px(card.tabX + 6);
            card.handle.x = px(card.tabX);
            card.paper.queue_repaint();
            this.set_child_at_index(card.actor, index);
        });
    }

    /** Reiter seitlich ziehen: die Karten tauschen dabei sofort die Plätze. */
    _dragTab(card, event) {
        const [stageX, stageY] = event.get_coords(), drag = this._dragged;
        if (Math.abs(stageX - drag.startX) < px(6) || this._cards.length < 2)
            return;
        const [, x] = this.transform_stage_point(stageX, stageY);
        const index = clamp(Math.round((x - px((WIDTH - CARD_W) / 2 + 6 + this._tabW / 2)) / px(this._tabStep)), 0, this._cards.length - 1);
        if (index === card.index)
            return;
        this._cards.splice(card.index, 1);
        this._cards.splice(index, 0, card);
        // Karten belegen im Speicher dieselben Plätze wie vorher, nur in neuer Reihenfolge
        const {store, settings} = this.board, order = this._cards.map(({note}) => note), here = new Set(order);
        store.notes.forEach((note, i) => {
            if (here.has(note))
                store.notes[i] = order.shift();
        });
        store.save();
        this._placeCards();
        this._apply(true);
        settings.set_string('card-sort', 'own');
    }

    _endTabDrag() {
        const drag = this._dragged;
        this._dragged = null;
        drag?.grab.dismiss();
        this._keepOpen = false;
    }

    /** Am Holz gezogen wandert der Kasten am unteren Rand entlang, nie nach oben. */
    _watchBoxDrag() {
        const front = this._front;
        front.connect('button-press-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_PRIMARY || this._boxDrag)
                return Clutter.EVENT_PROPAGATE;
            this._keepOpen = true;
            this._boxDrag = {pointerX: event.get_coords()[0], boxX: this.x, grab: global.stage.grab(front)};
            return Clutter.EVENT_STOP;
        });
        front.connect('motion-event', (_actor, event) => {
            const drag = this._boxDrag;
            if (!drag)
                return Clutter.EVENT_PROPAGATE;
            const moved = event.get_coords()[0] - drag.pointerX;
            // Ein Klick mit unruhiger Hand soll den Kasten nicht verrücken
            if (drag.x === undefined && Math.abs(moved) < px(6))
                return Clutter.EVENT_STOP;
            drag.x = this._boxPlace(drag.boxX + moved, px(DOCK_REACH));
            this.x = drag.x;
            return Clutter.EVENT_STOP;
        });
        front.connect('button-release-event', () => {
            const drag = this._boxDrag;
            if (!drag)
                return Clutter.EVENT_PROPAGATE;
            drag.grab.dismiss();
            this._boxDrag = null;
            this._keepOpen = false;
            if (drag.x !== undefined) {
                const {area, settings} = this.board;
                settings.set_double('box-x', clamp((drag.x - area.x) / Math.max(1, area.width - px(WIDTH)), 0, 1));
            }
            if (!this.hover)
                this._hoverChanged();
            return Clutter.EVENT_STOP;
        });
    }

    /** Lässt die Ecke zum Anlegen frei, falls sie unten liegt. */
    _boxPlace(x, reach) {
        const {area, settings} = this.board, corner = settings.get_string('corner');
        const min = area.x + (corner === 'bottom-left' ? px(CORNER_ROOM) : 0);
        const max = area.x + area.width - px(WIDTH) - (corner === 'bottom-right' ? px(CORNER_ROOM) : 0);
        return dockCenter(x, px(WIDTH), area, min, max, reach);
    }

    get _restHeight() {
        return FRONT + TAB_H + 10 + HOVER_LIFT + (this._cards.length - 1) * STEP;
    }

    _createCard(note) {
        const {settings, store} = this.board;
        const tabW = this._tabW, card = {note, index: 0, tabX: 0, grow: 0};
        const actor = new St.Widget({x: px((WIDTH - CARD_W) / 2), width: px(CARD_W), height: px(CARD_H), reactive: true, track_hover: true});
        const paper = canvas(CARD_W + MARGIN * 2, CARD_H + MARGIN * 2, (cr, _w, h) => {
            cr.translate(MARGIN, MARGIN);
            drawCard(cr, CARD_W, h - MARGIN * 2, lookOf(note), card.tabX, tabW, TAB_H);
        }, {x: -px(MARGIN), y: -px(MARGIN)});
        actor.add_child(paper);
        const tab = new St.Label({y: px(2), width: px(tabW - 12)});
        tab.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        actor.add_child(tab);
        const nameTab = () => (tab.text = title(note) || _('New'));
        const inkTab = () => (tab.style = paperStyle(settings, 17, inkOf(styleOf(note))));
        nameTab();
        inkTab();
        const editor = new Editor({
            settings, note, x: 0, y: TEXT_TOP, width: CARD_W, height: EDITOR_H,
            onChange: text => {
                note.text = text;
                nameTab();
                store.save();
                if (this._active === card && this._fitText(card))
                    this._apply(true);
            },
            onEscape: () => this.close(),
        });
        actor.add_child(editor.actor);
        const handle = new St.Widget({width: px(tabW), height: px(TAB_H), reactive: true});
        handle.connect('button-press-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_PRIMARY || this._dragged)
                return Clutter.EVENT_PROPAGATE;
            this._next = card;
            this.open();
            this._activate(card);
            this._keepOpen = true;
            this._dragged = {startX: event.get_coords()[0], grab: global.stage.grab(handle)};
            return Clutter.EVENT_STOP;
        });
        handle.connect('motion-event', (_actor, event) => {
            if (!this._dragged)
                return Clutter.EVENT_PROPAGATE;
            this._dragTab(card, event);
            return Clutter.EVENT_STOP;
        });
        handle.connect('button-release-event', () => {
            if (!this._dragged)
                return Clutter.EVENT_PROPAGATE;
            this._endTabDrag();
            if (!this.hover)
                this._hoverChanged();
            return Clutter.EVENT_STOP;
        });
        // Unter der Schrift, sonst verblasst der Titel beim Hervorheben
        actor.insert_child_below(handle, tab);
        Object.assign(card, {actor, editor, paper, tab, handle, refresh: () => {
            paper.queue_repaint();
            inkTab();
            editor.refresh();
        }});
        this.watchFocus(editor.text);
        editor.text.connect('key-focus-in', () => this._activate(card));
        actor.connect('notify::hover', () => {
            this._highlight(card);
            // Beim Schreiben soll eine zufällig berührte Nachbarkarte nicht dazwischenkommen
            if (actor.hover && !this.opensOnClick && !this.typing && !this._dragged)
                this.isOpen ? this._after(this.board.settings.get_int('hover-delay'), () => this._activate(card)) : (this._next = card);
        });
        // Auch der sichtbare Streifen neben dem Reiter gehört zur Karte
        actor.connect('button-press-event', () => {
            if (this.isOpen && this._active === card)
                return Clutter.EVENT_PROPAGATE;
            this._next = card;
            this.open();
            this._activate(card);
            return Clutter.EVENT_STOP;
        });
        this.add_child(actor);
        return card;
    }

    /** Lässt die Karte mit langem Text wachsen, höchstens bis zum oberen Bildschirmrand. true, wenn sich etwas geändert hat. */
    _fitText(card) {
        const mode = this.board.settings.get_string('card-long');
        const missing = Math.max(0, card.editor.textHeight + px(6) - px(EDITOR_H));
        const room = Math.max(0, this.board.area.height - px(this._restHeight + LIFT + TOOLBAR_HEIGHT + 18));
        const grow = mode === 'grow' ? Math.min(missing, room) : 0;
        card.editor.showScrollbar(mode === 'scrollbar' || mode === 'grow' && missing > room);
        if (card.grow === grow)
            return false;
        card.grow = grow;
        card.actor.height = px(CARD_H) + grow;
        card.paper.height = px(CARD_H + MARGIN * 2) + grow;
        card.editor.setHeight(px(EDITOR_H) + grow);
        return true;
    }

    _offset(card) {
        if (this.isOpen && card === this._active)
            return -px(LIFT) - card.grow;
        return card.actor.hover ? -px(HOVER_LIFT) : 0;
    }

    /** Zeigt, welche Karte ein Klick öffnen würde. */
    _highlight(card) {
        const active = this.isOpen && card === this._active;
        card.handle.style = card.actor.hover && !active ? 'background-color: rgba(255, 255, 255, 0.45); border-radius: 5px 5px 0 0;' : null;
        if (!active && !this._dragged)
            card.actor.ease({translation_y: this._offset(card), duration: ms(110), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    _activate(card) {
        if (this._active === card)
            return;
        this._active = card;
        if (this.isOpen)
            this._apply(true);
    }

    open() {
        if (!this.isOpen)
            this._active = this._next ?? this._active;
        super.open();
    }

    close() {
        const wasOpen = this.isOpen;
        this._active = this._next = null;
        super.close();
        // Erst jetzt, beim Tippen des Titels soll die Karte nicht wegspringen
        if (wasOpen)
            this.arrange();
    }

    startTyping(note) {
        this._next = this._cards.find(card => card.note === note);
        this.open();
        this._next?.editor.text.grab_key_focus();
    }

    restRect() {
        const {area, settings} = this.board;
        const x = this._boxDrag?.x ?? this._boxPlace(area.x + settings.get_double('box-x') * (area.width - px(WIDTH)), 1);
        const height = px(this._restHeight);
        return {x, y: area.y + area.height - height, width: px(WIDTH), height};
    }

    _apply(animate) {
        const rect = this.restRect(), oldHeight = this.height;
        if (this.isOpen && this._active)
            this._fitText(this._active);
        const extra = this.isOpen ? px(LIFT + TOOLBAR_HEIGHT + 8) + (this._active?.grow ?? 0) : 0;
        this.set_position(rect.x, rect.y - extra);
        this.set_size(rect.width, rect.height + extra);
        const shift = this.height - oldHeight;
        this._front.y = this.height - px(FRONT);
        for (const card of this._cards) {
            const y = this.height - px(FRONT + TAB_H + 8 + (this._cards.length - 1 - card.index) * STEP);
            const seen = card.actor.y + shift + card.actor.translation_y;
            card.actor.y = y;
            if (animate) {
                card.actor.remove_all_transitions();
                card.actor.translation_y = seen - y;
            }
            move(card.actor, {translation_y: this._offset(card)}, animate, Clutter.AnimationMode.EASE_OUT_CUBIC);
            card.handle.style = null;
        }
        this._showToolbar();
    }

    _showToolbar() {
        this._toolbar?.actor.destroy();
        this._toolbar = null;
        const card = this._active;
        if (!this.isOpen || !card)
            return;
        this._toolbar = new Toolbar({
            ...this.board.toolbarActions(card.note),
            note: card.note, width: TOOLBAR_W, tools: ['lines', 'sort'], dropDown: true, sort: this._sort,
            onSort: () => this.board.settings.set_string('card-sort', CARD_SORTS[(CARD_SORTS.indexOf(this._sort) + 1) % CARD_SORTS.length]),
            onChange: () => {
                this.board.store.save();
                card.refresh();
            },
            onDelete: () => this.board.removeNote(card.note),
        });
        const bar = this._toolbar.actor;
        bar.set_position(px((WIDTH - TOOLBAR_W) / 2), card.actor.y - px(LIFT + TOOLBAR_HEIGHT) - card.grow);
        this.add_child(bar);
    }

    refresh() {
        this._cards.forEach(card => card.refresh());
    }
});
