// Zettel, die frei auf der Arbeitsfläche liegen: in Ruhe schräg und je nach Einstellung groß oder verkleinert.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {canvas} from './canvas.js';
import {clamp, px} from './compat.js';
import {Editor} from './editor.js';
import {effects, ms} from './effects.js';
import {resizeFrom} from './layout.js';
import {MARGIN, drawCorner, drawNeedle, drawSticky, drawTorn} from './paper.js';
import {SmoothEffect} from './smooth.js';
import {isExpired} from './store.js';
import {lookOf, styleOf, textLeft} from './styles.js';
import {TOOLBAR_HEIGHT, Toolbar} from './toolbar.js';
import {ANIMATION_MS, HoverZone, move} from './zone.js';

const SMALL = 0.58;
const HANDLE = 30;
const CORNER = 20, DOUBLE_CLICK_MS = 400, MAX_TOOLBAR = 300;
/** Platz für Nadel, Klebeband oder Spirale, die oben überstehen. */
export const TOP_GAP = 14;
export const NOTE_SIZE = {width: 224, height: 234};

/** Größe in Ruhe im Verhältnis zur offenen. */
export const restScale = settings => settings.get_boolean('keep-size') ? 1 : SMALL;

export const FreeNote = GObject.registerClass(
class FreeNote extends HoverZone {
    constructor(board, note, width, height) {
        super(board);
        this.note = note;
        this._w = width;
        this._h = height;
        this.inner = new St.Widget({width: px(width), height: px(height), pivot_point: new Graphene.Point({x: 0.5, y: 0.5})});
        this.inner.add_effect(new SmoothEffect());
        this.add_child(this.inner);
        // Vor den Kindern, damit ein Klick irgendwo auf dem Papier öffnet und trotzdem ankommt
        this.connect('captured-event', (_actor, event) => {
            if (!this.isOpen && this.opensOnClick && event.type() === Clutter.EventType.BUTTON_PRESS && event.get_button() === Clutter.BUTTON_PRIMARY)
                this.open();
            return Clutter.EVENT_PROPAGATE;
        });
        this._build();
        this._handle = new St.Widget({reactive: true, width: px(width), height: px(HANDLE)});
        this._handle.connect('button-press-event', (_actor, event) => this._startDrag(event));
        this.inner.add_child(this._handle);
    }

    _build() {}

    _tools() {
        return ['lines', 'important', 'reminder'];
    }

    get opensOnClick() {
        return this.board.opensOnClick(this.note.type);
    }

    get onTop() {
        return this.board.isOnTop(this.note);
    }

    restRect() {
        const {space, settings} = this.board, scale = restScale(settings);
        const width = Math.round(px(this._w) * scale), height = Math.round(px(this._h) * scale);
        return {
            x: Math.round(space.x + this.note.x * (space.width - width)),
            y: Math.round(space.y + this.note.y * (space.height - height)),
            width, height,
        };
    }

    _openRect() {
        const area = this.board.area, rest = this.restRect();
        const width = px(this._w), height = px(this._h + TOOLBAR_HEIGHT);
        return {
            x: clamp(Math.round(rest.x + (rest.width - width) / 2), area.x, area.x + area.width - width),
            y: clamp(Math.round(rest.y + (rest.height - px(this._h)) / 2), area.y + px(TOP_GAP), area.y + area.height - height),
            width, height,
        };
    }

    _apply(animate) {
        const {isOpen, inner} = this, scale = isOpen ? 1 : restScale(this.board.settings);
        const rect = isOpen ? this._openRect() : this.restRect();
        const before = [this.x + inner.translation_x, this.y + inner.translation_y];
        this.set_position(rect.x, rect.y);
        this.set_size(rect.width, rect.height);
        const target = isOpen ? [0, 0] : [(rect.width - px(this._w)) / 2, (rect.height - px(this._h)) / 2];
        if (animate) {
            // Die Zone springt, das Papier gleicht den Sprung aus und gleitet dann
            inner.remove_all_transitions();
            inner.translation_x = before[0] - rect.x;
            inner.translation_y = before[1] - rect.y;
        }
        move(inner, {
            translation_x: target[0], translation_y: target[1],
            scale_x: scale, scale_y: scale,
            rotation_angle_z: this._angle(isOpen ? -1 : this.note.tilt),
        }, animate);
        this._toolbar?.actor.destroy();
        this._toolbar = null;
        if (!isOpen)
            return;
        this._toolbar = new Toolbar({
            ...this.board.toolbarActions(this.note),
            note: this.note, width: Math.min(this._w, MAX_TOOLBAR), tools: this._tools(),
            onChange: () => {
                this.board.store.save();
                this.refresh();
            },
            onDelete: () => this.board.remove(this),
        });
        const bar = this._toolbar.actor;
        this._placeToolbar();
        this.add_child(bar);
        bar.opacity = 0;
        bar.ease({opacity: 255, delay: ms(ANIMATION_MS / 2), duration: ms(120), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    _placeToolbar() {
        const width = Math.min(this._w, MAX_TOOLBAR);
        this._toolbar?.actor.set({width: px(width), x: px((this._w - width) / 2), y: px(this._h + 10)});
    }

    /** Neue Lage als Anteil des freien Platzes. */
    _dropped(x, y) {
        Object.assign(this.note, {x, y});
        this.board.store.save();
    }

    /** Alle Winkel laufen hier durch, damit „gerade“ wirklich überall gilt. */
    _angle(degrees) {
        return this.board.settings.get_boolean('tilted') ? degrees : 0;
    }

    refresh() {}

    _startDrag(event) {
        if (event.get_button() !== Clutter.BUTTON_PRIMARY || this._grab)
            return Clutter.EVENT_PROPAGATE;
        this.open();
        const [startX, startY] = event.get_coords();
        const [x, y] = [this.x, this.y];
        this._keepOpen = true;
        this._grab = global.stage.grab(this._handle);
        const ids = [
            this._handle.connect('motion-event', (_actor, motion) => {
                const [nowX, nowY] = motion.get_coords();
                const {area, space} = this.board;
                this.set_position(
                    clamp(Math.round(x + nowX - startX), area.x, area.x + area.width - this.width),
                    clamp(Math.round(y + nowY - startY), space.y, area.y + area.height - this.height));
                return Clutter.EVENT_STOP;
            }),
            this._handle.connect('button-release-event', () => {
                ids.forEach(id => this._handle.disconnect(id));
                this._endDrag();
                return Clutter.EVENT_STOP;
            }),
        ];
        return Clutter.EVENT_STOP;
    }

    _endDrag() {
        this._grab?.dismiss();
        this._grab = null;
        this._keepOpen = false;
        this._keepPlace();
        if (!this.hover)
            this._hoverChanged();
    }

    _keepPlace() {
        const {space} = this.board, rest = this.restRect();
        // Falls der Zettel beim Schließen schrumpft, dann um seine jetzige Mitte
        const share = (start, size, from, length, own) =>
            clamp((start + size / 2 - own / 2 - from) / Math.max(1, length - own), 0, 1);
        this._dropped(
            share(this.x, px(this._w), space.x, space.width, rest.width),
            share(this.y, px(this._h), space.y, space.height, rest.height));
    }

    /** Vier Ecken zum Größerziehen; ein Doppelklick stellt die Standardgröße wieder her. */
    _addCorners(standard) {
        this._standard = standard;
        this._corners = [[false, false], [true, false], [false, true], [true, true]].map(([right, bottom]) => {
            const actor = new St.Widget({width: px(CORNER), height: px(CORNER), reactive: true, track_hover: true, opacity: 0});
            actor.add_child(canvas(CORNER, CORNER, (cr, w, h) => drawCorner(cr, w, h, right, bottom)));
            actor.connect('notify::hover', () => (actor.opacity = actor.hover ? 255 : 0));
            const corner = {actor, right, bottom, pressedAt: 0};
            actor.connect('button-press-event', (_actor, event) => this._startResize(corner, event));
            this.inner.add_child(actor);
            return corner;
        });
        this._placeCorners();
    }

    _placeCorners() {
        for (const {actor, right, bottom} of this._corners)
            actor.set_position(right ? px(this._w - CORNER) : 0, bottom ? px(this._h - CORNER) : 0);
    }

    /** Unterklassen passen ihr Papier an die neue Größe an. */
    _resized() {
        this.inner.set_size(px(this._w), px(this._h));
        this._handle.width = px(this._w);
        this._placeCorners();
        this._placeToolbar();
    }

    _setSize(width, height) {
        this._w = width;
        this._h = height;
        this._resized();
    }

    _startResize(corner, event) {
        if (event.get_button() !== Clutter.BUTTON_PRIMARY || this._grab)
            return Clutter.EVENT_PROPAGATE;
        this.open();
        const now = event.get_time(), isDouble = now - corner.pressedAt < DOUBLE_CLICK_MS;
        corner.pressedAt = isDouble ? 0 : now;
        const {area} = this.board, scale = px(1000) / 1000, inset = px(TOP_GAP);
        const bounds = {x: area.x, y: area.y + inset, width: area.width, height: area.height - inset - px(TOOLBAR_HEIGHT)};
        const start = {x: this.x, y: this.y, width: px(this._w), height: px(this._h)};
        const min = {width: px(this._standard.width), height: px(this._standard.height)};
        const resize = (dx, dy) => {
            const rect = resizeFrom(start, corner, dx, dy, min, bounds);
            this._setSize(rect.width / scale, rect.height / scale);
            this._placeOpen({...rect, height: rect.height + px(TOOLBAR_HEIGHT)});
        };
        const finish = () => {
            const {note} = this, size = {width: Math.round(this._w), height: Math.round(this._h)};
            note.width = size.width === this._standard.width ? null : size.width;
            note.height = size.height === this._standard.height ? null : size.height;
            this._setSize(size.width, size.height);
            this._keepPlace();
            this._apply(false);
        };
        if (isDouble) {
            // So weit nach innen, dass überall die kleinste Größe herauskommt
            resize(corner.right ? -start.width : start.width, corner.bottom ? -start.height : start.height);
            finish();
            return Clutter.EVENT_STOP;
        }
        const [startX, startY] = event.get_coords(), {actor} = corner;
        this._keepOpen = true;
        this._grab = global.stage.grab(actor);
        let moved = false;
        const ids = [
            actor.connect('motion-event', (_actor, motion) => {
                const [x, y] = motion.get_coords(), dx = x - startX, dy = y - startY;
                if (!moved && Math.hypot(dx, dy) < px(4))
                    return Clutter.EVENT_STOP;
                if (!moved)
                    this.inner.remove_all_transitions();
                moved = true;
                corner.pressedAt = 0;
                resize(dx, dy);
                return Clutter.EVENT_STOP;
            }),
            actor.connect('button-release-event', () => {
                ids.forEach(id => actor.disconnect(id));
                this._grab?.dismiss();
                this._grab = null;
                this._keepOpen = false;
                if (moved)
                    finish();
                if (!this.hover)
                    this._hoverChanged();
                return Clutter.EVENT_STOP;
            }),
        ];
        return Clutter.EVENT_STOP;
    }

    _placeOpen(rect) {
        this.set_position(rect.x, rect.y);
        this.set_size(rect.width, rect.height);
        this.inner.set({
            translation_x: 0, translation_y: 0, scale_x: 1, scale_y: 1, rotation_angle_z: this._angle(-1),
        });
    }
});

/** Haftnotiz. Wichtige tragen eine Nadel, abgelaufene sehen aus wie ein altes, abgerissenes Blatt. */
export const StickyNote = GObject.registerClass(
class StickyNote extends FreeNote {
    constructor(board, note) {
        // Auf einem kleineren Bildschirm als beim Vergrößern muss der Zettel trotzdem ganz zu sehen sein
        const {area} = board, scale = px(1000) / 1000;
        const width = Math.min(note.width ?? 0, area.width / scale), height = Math.min(note.height ?? 0, area.height / scale - TOP_GAP - TOOLBAR_HEIGHT);
        super(board, note, Math.max(NOTE_SIZE.width, width), Math.max(NOTE_SIZE.height, height));
        this._addCorners(NOTE_SIZE);
        this.refresh();
    }

    _build() {
        const {note, board} = this;
        const w = this._w, h = this._h;
        this._paper = canvas(w + MARGIN * 2, h + MARGIN * 2, cr => {
            cr.translate(MARGIN, MARGIN);
            if (isExpired(note))
                drawTorn(cr, this._w, this._h, note.color, note.id);
            else
                drawSticky(cr, this._w, this._h, lookOf(note));
        }, {x: -px(MARGIN), y: -px(MARGIN)});
        this.inner.add_child(this._paper);
        this._editor = new Editor({
            settings: board.settings, note, x: 0, y: 34, width: w, height: h - 52, left: 34,
            onChange: text => {
                note.text = text;
                board.store.save();
            },
            onEscape: () => this.close(),
        });
        this._editor.showScrollbar(true);
        this.watchFocus(this._editor.text);
        this.inner.add_child(this._editor.actor);
        this._needle = canvas(40, 40, cr => drawNeedle(cr), {x: px(w / 2 - 14), y: -px(9)});
        this.inner.add_child(this._needle);
    }

    _resized() {
        super._resized();
        this._paper.set_size(px(this._w + MARGIN * 2), px(this._h + MARGIN * 2));
        this._paper.queue_repaint();
        this._editor.setWidth(px(this._w));
        this._editor.setHeight(px(this._h - 52));
        this._needle.x = px(this._w / 2 - 14);
    }

    startTyping() {
        this.open();
        this._editor.text.grab_key_focus();
    }

    refresh() {
        const old = isExpired(this.note);
        this._needle.visible = this.note.important;
        // Der alte Zettel hat links einen roten Rand, die Haftnotiz nicht
        const style = old ? 'classic' : styleOf(this.note);
        this._editor.text.margin_left = px(old ? 36 : textLeft(style));
        this._paper.queue_repaint();
        this._editor.refresh(lookOf(this.note, style));
    }

    open() {
        const wasOpen = this.isOpen;
        super.open();
        if (!wasOpen && this.note.important && effects.animations)
            this._swing();
    }

    /** Hängt an der Nadel, also pendelt der Zettel beim Öffnen kurz aus. */
    _swing() {
        const {inner} = this;
        const swing = angles => {
            if (!angles.length || !this.isOpen)
                return;
            inner.ease({
                rotation_angle_z: angles[0], duration: ms(150), mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
                onComplete: () => swing(angles.slice(1)),
            });
        };
        swing([5, -3.5, 1.5, this._angle(-1)]);
    }
});
