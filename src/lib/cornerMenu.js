// Kleiner Zettel mit Plus in einer Bildschirmecke; beim Darüberfahren bietet er alle Notizarten an.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {canvas} from './canvas.js';
import {icon, px, verticalBox} from './compat.js';
import {paperStyle} from './editor.js';
import {ms} from './effects.js';
import {newEntries, paperIcon} from './kinds.js';
import {drawSticky} from './paper.js';
import {HoverZone} from './zone.js';

const SIZE = 44, GAP = 10, WIDTH = 214, ROW = 40, PADDING = 6, PAPER = 34;
/** So breit bleibt der untere Rand neben der Ecke frei. */
export const CORNER_ROOM = 66;

export const CornerMenu = GObject.registerClass(
class CornerMenu extends HoverZone {
    constructor(board, corner) {
        super(board);
        this._bottom = corner.startsWith('bottom');
        this._right = corner.endsWith('right');

        this._plus = new St.Widget({width: px(SIZE), height: px(SIZE)});
        const paper = canvas(SIZE + 16, SIZE + 16, cr => {
            cr.translate(8 + (SIZE - PAPER) / 2, 8 + (SIZE - PAPER) / 2);
            // Der Zettel ist für große Maße gezeichnet, verkleinert stimmen auch Schatten und Knick
            cr.scale(PAPER / 120, PAPER / 120);
            drawSticky(cr, 120, 120, {color: 'yellow', style: 'classic', id: 'plus'});
        }, {x: -px(8), y: -px(8)});
        this._plus.add_child(paper);
        this._plus.add_child(new St.Icon({gicon: icon('plus'), icon_size: 18, style: 'color: #23262f;', x: px((SIZE - 18) / 2), y: px((SIZE - 18) / 2)}));

        this._panel = verticalBox({style_class: 'hover-notes-corner', width: px(WIDTH), height: px(this._panelHeight), visible: false});
        for (const entry of newEntries())
            this._panel.add_child(this._entry(entry));
        this.add_child(this._panel);
        this.add_child(this._plus);
    }

    get _panelHeight() {
        return newEntries().length * ROW + PADDING * 2;
    }

    _entry(entry) {
        const {type, label} = entry;
        const row = new St.BoxLayout({style: 'spacing: 10px;', x_expand: true});
        row.add_child(paperIcon(entry, 'hover-notes-corner-paper'));
        row.add_child(new St.Label({text: label, style: `${paperStyle(this.board.settings, 19)} color: #f2f2f3;`, y_align: Clutter.ActorAlign.CENTER}));
        const button = new St.Button({
            style_class: 'hover-notes-corner-entry', child: row, can_focus: true, accessible_name: label,
            height: px(ROW), x_align: Clutter.ActorAlign.FILL,
        });
        button.connect('clicked', () => {
            this.close();
            this.board.createSoon(type);
        });
        return button;
    }

    _place(width, height) {
        const {area} = this.board, gap = px(GAP);
        return {
            x: this._right ? area.x + area.width - width - gap : area.x + gap,
            y: this._bottom ? area.y + area.height - height - gap : area.y + gap,
            width, height,
        };
    }

    restRect() {
        return this._place(px(SIZE), px(SIZE));
    }

    _apply(animate) {
        const {isOpen, _panel: panel} = this;
        const rect = isOpen ? this._place(px(WIDTH), px(this._panelHeight + SIZE + 6)) : this.restRect();
        this.set_position(rect.x, rect.y);
        this.set_size(rect.width, rect.height);
        this._plus.set_position(this._right ? rect.width - px(SIZE) : 0, this._bottom ? rect.height - px(SIZE) : 0);
        panel.set_position(0, this._bottom ? 0 : px(SIZE + 6));
        panel.remove_all_transitions();
        panel.visible = isOpen;
        if (!isOpen || !animate)
            return;
        panel.set({opacity: 0, translation_y: this._bottom ? px(10) : -px(10)});
        panel.ease({opacity: 255, translation_y: 0, duration: ms(160), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    refresh() {}
});
