// Zettel, der an einem Bildschirmrand steckt: nur sein Reiter schaut heraus, beim Darüberfahren gleitet er herein.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {canvas} from './canvas.js';
import {clamp, px} from './compat.js';
import {Editor} from './editor.js';
import {ms} from './effects.js';
import {drawSheet} from './paper.js';
import {lookOf} from './styles.js';
import {Tab} from './tab.js';
import {TOOLBAR_HEIGHT, Toolbar} from './toolbar.js';
import {ANIMATION_MS, HoverZone, move} from './zone.js';

const SHEET_W = 236, SHEET_H = 190, INSET = 14;

export const EdgeFlag = GObject.registerClass(
class EdgeFlag extends HoverZone {
    constructor(board, note, edge) {
        super(board);
        this.note = note;
        this.edge = edge;
        // Sonst sähe man den eingezogenen Zettel auf einem Bildschirm daneben
        this.clip_to_allocation = true;
        this.inner = new St.Widget();
        this.add_child(this.inner);
        this.tab = new Tab(board, note, edge);
        this.tab.actor.connect('button-press-event', () => {
            this.open();
            return Clutter.EVENT_STOP;
        });
        this._sheet = new St.Widget({width: px(SHEET_W), height: px(SHEET_H)});
        this._paper = canvas(SHEET_W + 24, SHEET_H + 24, cr => {
            cr.translate(12, 0);
            drawSheet(cr, SHEET_W, SHEET_H, lookOf(note));
        }, {x: -px(12)});
        this._sheet.add_child(this._paper);
        this._editor = new Editor({
            settings: board.settings, note, x: 0, y: 12, width: SHEET_W, height: SHEET_H - 22,
            onChange: text => {
                note.text = text;
                board.store.save();
            },
            onEscape: () => this.close(),
        });
        this._editor.showScrollbar(true);
        this.watchFocus(this._editor.text);
        this._sheet.add_child(this._editor.actor);
        [this._sheet, this.tab.actor].forEach(actor => this.inner.add_child(actor));
    }

    get onTop() {
        return this.board.isOnTop(this.note);
    }

    get opensOnClick() {
        return this.board.opensOnClick(this.note.type);
    }

    startTyping() {
        this.open();
        this._editor.text.grab_key_focus();
    }

    restRect() {
        return this.board.tabRect(this);
    }

    close() {
        const wasOpen = this.isOpen;
        super.close();
        // Ein neuer Titel macht den Reiter breiter oder schmaler, die Nachbarn rücken mit
        if (wasOpen)
            this.board.layoutTabs();
    }

    /** Lage der offenen Zone samt Reiter und Blatt darin. */
    _openLayout(rest) {
        const {area} = this.board, {edge, tab} = this;
        const sheetW = px(SHEET_W), sheetH = px(SHEET_H + TOOLBAR_HEIGHT);
        if (edge === 'left' || edge === 'right') {
            const right = edge === 'right', width = tab.width + sheetW;
            const y = clamp(rest.y - px(INSET), area.y, area.y + area.height - sheetH);
            return {
                rect: {x: right ? area.x + area.width - width : area.x, y, width, height: sheetH},
                tab: {x: right ? 0 : sheetW, y: clamp(rest.y - y, 0, sheetH - tab.height)},
                sheet: {x: right ? tab.width : 0, y: 0}, from: {translation_x: right ? sheetW : -sheetW},
            };
        }
        const bottom = edge === 'bottom', width = Math.max(tab.width, sheetW), height = tab.height + sheetH;
        const x = clamp(Math.round(rest.x + (rest.width - width) / 2), area.x, area.x + area.width - width);
        return {
            rect: {x, y: bottom ? area.y + area.height - height : area.y, width, height},
            tab: {x: clamp(rest.x - x, 0, width - tab.width), y: bottom ? 0 : sheetH},
            sheet: {x: Math.round((width - sheetW) / 2), y: bottom ? tab.height : 0}, from: {translation_y: bottom ? sheetH : -sheetH},
        };
    }

    _apply(animate) {
        const {isOpen, inner} = this, rest = this.restRect();
        this._toolbar?.actor.destroy();
        this._toolbar = null;
        inner.remove_all_transitions();
        inner.set({translation_x: 0, translation_y: 0});
        this._sheet.visible = isOpen;
        const layout = isOpen ? this._openLayout(rest) : {rect: rest, tab: {x: 0, y: 0}, sheet: {x: 0, y: 0}};
        this._place(layout);
        if (!isOpen)
            return;
        if (animate)
            inner.set(layout.from);
        move(inner, {translation_x: 0, translation_y: 0}, animate, Clutter.AnimationMode.EASE_OUT_CUBIC);
        this._addToolbar();
    }

    _place({rect, tab, sheet}) {
        this.set_position(rect.x, rect.y);
        this.set_size(rect.width, rect.height);
        this.tab.actor.set_position(tab.x, tab.y);
        this._sheet.set_position(sheet.x, sheet.y);
    }

    _addToolbar() {
        this._toolbar = new Toolbar({
            ...this.board.toolbarActions(this.note),
            note: this.note, width: SHEET_W - 12, tools: ['lines', 'tab'], tabDefaults: this.board.tabDefaults,
            onChange: () => {
                this.board.store.save();
                this.refresh();
                // Der Reiter kann jetzt größer oder kleiner sein; die Leiste bleibt dabei stehen
                this.board.layoutTabs();
                this._place(this._openLayout(this.restRect()));
            },
            onDelete: () => this.board.remove(this),
        });
        const bar = this._toolbar.actor;
        bar.set_position(px(4), px(SHEET_H + 6));
        this._sheet.add_child(bar);
        bar.opacity = 0;
        bar.ease({opacity: 255, delay: ms(ANIMATION_MS / 2), duration: ms(120)});
    }

    refresh() {
        this.tab.repaint();
        this._paper.queue_repaint();
        this._editor.refresh();
    }
});
