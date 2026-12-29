// Text auf Papier: mehrzeilig, mit Linien, die beim Scrollen mitlaufen.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {canvas} from './canvas.js';
import {clamp, makeColor, px, verticalBox} from './compat.js';
import {INK, css} from './palette.js';
import {drawLines} from './paper.js';
import {inkOf, isDark, lookOf} from './styles.js';

const FONT = 'Patrick Hand';

/** Schrift in Entwurfsmaßen; die Handschrift wirkt kleiner und bekommt deshalb mehr Größe. */
export function paperFont(settings, size = 19) {
    const hand = settings.get_boolean('handwriting');
    const font = Pango.FontDescription.from_string(hand ? FONT : 'Sans');
    font.set_absolute_size(px(hand ? size : size * 0.76) * Pango.SCALE);
    return font;
}

/** Dasselbe als Stil für St.Label, denn dort überschreibt das Theme jede direkt gesetzte Schrift. */
export function paperStyle(settings, size = 19, ink = INK) {
    const hand = settings.get_boolean('handwriting');
    return `font-family: ${hand ? `"${FONT}", sans-serif` : 'sans-serif'}; font-size: ${Math.round(hand ? size : size * 0.76)}px; ` +
        `font-weight: normal; color: ${css(ink)};`;
}

export function setInk(actor, ink) {
    actor.set_color(makeColor(ink));
    actor.set_selected_text_color(makeColor(ink));
}

/** Auf dunklem Papier brauchen auch Kästchen, Trennlinien und Scrollbalken helle Farben, siehe stylesheet.css. */
export const markDark = (actor, style) => actor[isDark(style) ? 'add_style_class_name' : 'remove_style_class_name']('hover-notes-dark');

/** Bearbeitbarer Text mit Zwischenablage. Clutter.Text allein kennt weder Kopieren noch Einfügen. */
export function editableText({settings, text = '', size, ink = INK, onChange, onEscape, ...params}) {
    const actor = new Clutter.Text({
        text, editable: true, selectable: true, reactive: true, cursor_visible: false,
        line_wrap: true, line_wrap_mode: Pango.WrapMode.WORD_CHAR, ...params,
    });
    actor.set_font_description(paperFont(settings, size));
    setInk(actor, ink);
    actor.set_selection_color(makeColor([53, 132, 228], 110));
    actor.connect('key-focus-in', () => actor.set_cursor_visible(true));
    actor.connect('key-focus-out', () => {
        actor.set_cursor_visible(false);
        actor.set_selection(actor.cursor_position, actor.cursor_position);
    });
    actor.connect('text-changed', () => onChange?.(actor.text));
    actor.connect('key-press-event', (_actor, event) => handleKey(actor, event, onEscape));
    return actor;
}

function handleKey(actor, event, onEscape) {
    const key = event.get_key_symbol();
    if (key === Clutter.KEY_Escape) {
        onEscape?.();
        return Clutter.EVENT_STOP;
    }
    if (!(event.get_state() & Clutter.ModifierType.CONTROL_MASK))
        return Clutter.EVENT_PROPAGATE;
    const clipboard = St.Clipboard.get_default();
    const letter = String.fromCodePoint(Clutter.keysym_to_unicode(key) || 32).toLowerCase();
    if (letter === 'c' || letter === 'x') {
        const selected = actor.get_selection();
        if (selected)
            clipboard.set_text(St.ClipboardType.CLIPBOARD, selected);
        if (selected && letter === 'x')
            actor.delete_selection();
        return Clutter.EVENT_STOP;
    }
    if (letter === 'v') {
        let alive = true;
        const id = actor.connect('destroy', () => (alive = false));
        clipboard.get_text(St.ClipboardType.CLIPBOARD, (_clipboard, text) => {
            if (!alive)
                return;
            actor.disconnect(id);
            if (!text)
                return;
            actor.delete_selection();
            actor.insert_text(text, actor.cursor_position);
        });
        return Clutter.EVENT_STOP;
    }
    return Clutter.EVENT_PROPAGATE;
}

/** Scrollbereich, zunächst ohne sichtbaren Balken. */
export function paperScroll(child, params) {
    return new St.ScrollView({
        child, style_class: 'hover-notes-scroll', overlay_scrollbars: true,
        hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.EXTERNAL, ...params,
    });
}

export class Editor {
    constructor({settings, note, x, y, width, height, left = 14, onChange, onEscape}) {
        this._note = note;
        this._look = lookOf(note);
        this._spacing = settings.get_int('line-spacing');
        this.text = editableText({
            settings, text: note.text, onChange, onEscape,
            x_expand: true, y_expand: true, margin_left: px(left), margin_right: px(12),
        });
        const attributes = Pango.AttrList.new();
        attributes.insert(Pango.attr_line_height_new_absolute(px(this._spacing) * Pango.SCALE));
        this.text.set_attributes(attributes);

        this._lines = canvas(width, height, (cr, w, h) => drawLines(cr, w, h, note.lines, this._look, this._spacing), {x_expand: true, y_expand: true});
        // Die Linienfläche hält das Feld mindestens blatthoch und wächst mit langem Text mit. Nicht
        // min_height setzen: Ist die Wunschhöhe kleiner, beendet Clutter die ganze Shell.
        const stack = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true, reactive: true});
        // Das Textfeld ist nur so hoch wie der Text; ein Klick auf freies Papier soll auch zählen
        stack.connect('button-press-event', () => {
            this.text.grab_key_focus();
            this.text.set_cursor_position(-1);
            return Clutter.EVENT_STOP;
        });
        stack.add_child(this._lines);
        stack.add_child(this.text);
        const box = verticalBox({x_expand: true});
        box.add_child(stack);
        this.actor = paperScroll(box, {x: px(x), y: px(y), width: px(width), height: px(height)});
        this.text.connect('cursor-changed', () => this._followCursor());
        this.actor.vadjustment.connect('changed', () => this._followCursor());
        this.refresh();
    }

    _followCursor() {
        if (!this.text.has_key_focus())
            return;
        const {vadjustment} = this.actor;
        const rect = this.text.get_cursor_rect();
        const top = rect.origin.y, bottom = top + rect.size.height;
        const value = clamp(vadjustment.value, bottom - vadjustment.page_size, top);
        if (value !== vadjustment.value)
            vadjustment.value = value;
    }

    /** Höhe des ganzen Textes in Bildpunkten, auch des gerade weggescrollten. */
    get textHeight() {
        const width = this.actor.width - this.text.margin_left - this.text.margin_right;
        return Math.ceil(this.text.get_preferred_height(width)[1]);
    }

    setWidth(width) {
        this.actor.width = this._lines.width = width;
    }

    setHeight(height) {
        this.actor.height = this._lines.height = height;
    }

    showScrollbar(show) {
        this.actor.vscrollbar_policy = show ? St.PolicyType.AUTOMATIC : St.PolicyType.EXTERNAL;
    }

    refresh(look = lookOf(this._note)) {
        this._look = look;
        setInk(this.text, inkOf(look.style));
        markDark(this.actor, look.style);
        this._lines.queue_repaint();
    }
}
