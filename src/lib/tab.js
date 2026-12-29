// Reiter eines Haftstreifens: Papierfarbe und so viel vom Titel wie eingestellt.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {title} from './cardSort.js';
import {canvas} from './canvas.js';
import {px} from './compat.js';
import {paperStyle} from './editor.js';
import {_} from './i18n.js';
import {drawFlag} from './paper.js';
import {inkOf, lookOf, styleOf} from './styles.js';

const MAX_TEXT = 220, PADDING = 10;

export class Tab {
    constructor(board, note, edge) {
        Object.assign(this, {_settings: board.settings, _note: note});
        this.actor = new St.Widget({reactive: true});
        this._paper = canvas(10, 10, (cr, w, h) => drawFlag(cr, w, h, lookOf(note), edge));
        this.actor.add_child(this._paper);
        this._row = new St.BoxLayout({x: px(PADDING)});
        this._label = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._row.add_child(this._label);
        this.actor.add_child(this._row);
    }

    /** Eigene Wahl des Haftstreifens, sonst die aus den Einstellungen. */
    get _mode() {
        return this._note.tabTitle ?? this._settings.get_string('tab-title');
    }

    get _text() {
        const text = title(this._note), letters = [...text];
        if (this._mode === 'letter')
            return letters[0]?.toUpperCase() ?? '+';
        if (!text)
            return _('New');
        return this._mode === 'short' ? letters.slice(0, this._note.tabLetters ?? this._settings.get_int('tab-letters')).join('').trim() : text;
    }

    /** Text und Größe neu bestimmen. Erst sinnvoll, wenn der Reiter auf dem Bildschirm hängt, vorher fehlt die Schrift. */
    update() {
        const letter = this._mode === 'letter';
        this.height = this.actor.height = this._paper.height = this._row.height = px(letter ? 46 : 36);
        this._label.style = paperStyle(this._settings, letter ? 24 : 19, inkOf(styleOf(this._note)));
        this._label.text = this._text;
        this._label.width = -1;
        const [, natural] = this._label.get_preferred_width(-1);
        // Zwei Bildpunkte Luft, sonst kürzt Pango beim Runden schon passende Titel
        const width = Math.min(Math.ceil(natural) + 2, px(MAX_TEXT));
        this._label.width = width;
        this.width = Math.max(px(34), width + px(PADDING * 2));
        this.actor.width = this._paper.width = this.width;
        // Ein einzelner schmaler Buchstabe soll mittig sitzen
        this._row.x = Math.round((this.width - width) / 2);
    }

    repaint() {
        this._paper.queue_repaint();
    }
}
