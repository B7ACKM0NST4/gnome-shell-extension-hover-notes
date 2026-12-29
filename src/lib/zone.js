// Gemeinsames Verhalten aller Zettel: aufgehen beim Darüberfahren, offen bleiben beim Schreiben.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {ms} from './effects.js';
import {altPressed} from './tabDrag.js';

const CLOSE_DELAY_MS = 350;
export const ANIMATION_MS = 260;

/**
 * Die Zone ist genau so groß wie der gerade sichtbare Zettel. Unter X11 meldet die Shell
 * diese Fläche als klickbar an, alles außerhalb gehört weiter den Fenstern darunter.
 */
export const HoverZone = GObject.registerClass(
class HoverZone extends St.Widget {
    constructor(board) {
        super({reactive: true, track_hover: true});
        this.board = board;
        this.isOpen = false;
        this._timer = 0;
        this._keepOpen = false;
        this.connect('notify::hover', () => this._hoverChanged());
        this.connect('destroy', () => this._clearTimer());
        this.connect('captured-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.BUTTON_PRESS && event.get_button() === Clutter.BUTTON_PRIMARY &&
                event.get_state() & Clutter.ModifierType.MOD1_MASK && this.tab?.actor.contains(global.stage.get_event_actor(event))) {
                this._clearTimer();
                this.board.dragTabs(this, ...event.get_coords());
                return Clutter.EVENT_STOP;
            }
            if (event.type() !== Clutter.EventType.BUTTON_PRESS || event.get_button() !== Clutter.BUTTON_SECONDARY || this._keepOpen)
                return Clutter.EVENT_PROPAGATE;
            const note = this.noteAt(global.stage.get_event_actor(event));
            if (!note)
                return Clutter.EVENT_PROPAGATE;
            this.board.openMenu(this, note, ...event.get_coords());
            return Clutter.EVENT_STOP;
        });
    }

    /** Notiz unter der Maus, für das Rechtsklick-Menü. */
    noteAt(_actor) {
        return this.note;
    }

    /** Hält den Zettel fest, solange sein Menü offen ist. */
    holdOpen(hold) {
        this._keepOpen = hold;
        if (!hold && !this.hover)
            this._hoverChanged();
    }

    _clearTimer() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }

    _after(ms, fn) {
        this._clearTimer();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            fn();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Öffnet erst ein Klick statt schon die Maus darüber? */
    get opensOnClick() {
        return false;
    }

    _hoverChanged() {
        if (this.hover && (this.isOpen || this.opensOnClick || this.tab && altPressed()))
            this._clearTimer();
        else if (this.hover)
            this._after(this.board.settings.get_int('hover-delay'), () => this.board.pointerMoved && this.open());
        else
            this._after(CLOSE_DELAY_MS, () => this.closeUnlessBusy());
        this.board.hoverChanged();
    }

    get typing() {
        const focus = global.stage.key_focus;
        return !!focus && this.contains(focus);
    }

    closeUnlessBusy() {
        if (!this.hover && !this.typing && !this._keepOpen)
            this.close();
    }

    open() {
        this._clearTimer();
        if (this.isOpen)
            return;
        this.board.closeOthers(this);
        this.isOpen = true;
        this.setShown(true);
        this.board.raise(this);
        this._apply(true);
    }

    close() {
        this._clearTimer();
        if (!this.isOpen)
            return;
        this.isOpen = false;
        if (this.typing)
            global.stage.set_key_focus(null);
        this._apply(true);
        this.board.sync();
    }

    /** Ein Textfeld verliert den Fokus, etwa weil ein Fenster angeklickt wurde. */
    watchFocus(actor) {
        actor.connect('key-focus-in', () => this.open());
        actor.connect('key-focus-out', () => {
            if (!this.hover)
                this._after(CLOSE_DELAY_MS, () => this.closeUnlessBusy());
        });
    }

    /** Lage und Aussehen für offen/zu herstellen; Unterklassen füllen das. */
    _apply(_animate) {}

    /** Fläche in Ruhe, für die Prüfung, ob ein Fenster darüber liegt. */
    restRect() {
        return {x: 0, y: 0, width: 0, height: 0};
    }

    /** Liegt über Fenstern, statt sich zu verstecken. */
    get onTop() {
        return false;
    }

    setShown(shown, opacity = 255) {
        const target = shown ? opacity : 0;
        if (this._target === target)
            return;
        this._target = target;
        this.remove_transition('opacity');
        if (shown)
            this.show();
        this.ease({
            opacity: target,
            duration: ms(140),
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (!shown)
                    this.hide();
            },
        });
    }
});

/** Setzt Werte sofort oder weich. */
export function move(actor, values, animate, mode = Clutter.AnimationMode.EASE_OUT_BACK, extra = {}) {
    if (animate) {
        actor.ease({...values, duration: ms(ANIMATION_MS), mode, ...extra});
        return;
    }
    actor.remove_all_transitions();
    actor.set(values);
}
