// Papierfarben und Linienarten. Läuft in der Shell und im Einstellungsfenster.
import {_} from './i18n.js';

export const COLORS = {
    yellow: [251, 228, 101],
    pink: [247, 159, 184],
    green: [184, 221, 122],
    blue: [148, 205, 240],
    orange: [251, 181, 101],
    purple: [203, 180, 236],
    white: [248, 245, 234],
};
export const LINES = ['none', 'lined', 'grid', 'dots'];
export const INK = [35, 38, 47];

export const colorNames = () => ({
    yellow: _('Yellow'), pink: _('Pink'), green: _('Green'), blue: _('Blue'),
    orange: _('Orange'), purple: _('Purple'), white: _('White'),
});
export const lineNames = () => ({none: _('Blank'), lined: _('Lined'), grid: _('Squared'), dots: _('Dotted')});

export const CORNERS = ['off', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
export const cornerNames = () => ({
    off: _('Off'), 'top-left': _('Top left'), 'top-right': _('Top right'), 'bottom-left': _('Bottom left'), 'bottom-right': _('Bottom right'),
});

export const EDGES = ['right', 'left', 'top', 'bottom'];
export const edgeNames = () => ({right: _('Right edge'), left: _('Left edge'), top: _('Top edge'), bottom: _('Bottom edge')});
/** Wie viele Buchstaben bei „Einige Buchstaben“ möglich sind; dieselben Grenzen stehen im Schema. */
export const MIN_LETTERS = 2, MAX_LETTERS = 30;
export const TAB_TITLES = ['letter', 'short', 'full'];
export const tabTitleNames = () => ({letter: _('First letter'), short: _('Some letters'), full: _('Whole title')});

export const LONG_CARDS = ['grow', 'scrollbar', 'scroll'];
export const longCardNames = () => ({grow: _('Card grows'), scrollbar: _('Scroll with a scrollbar'), scroll: _('Scroll without a scrollbar')});

export const cardSortNames = () => ({own: _('Own order'), name: _('Alphabetical'), number: _('By number in the title')});

export const paperColor = name => COLORS[name] ?? COLORS.yellow;
export const mix = (a, b, share) => a.map((value, i) => Math.round(value * (1 - share) + b[i] * share));
export const css = ([r, g, b]) => `rgb(${r},${g},${b})`;

export const OPENING = ['hover', 'click'];
export const openingNames = () => ({hover: _('By hovering'), click: _('By clicking')});

/** Wo neue Zettel erscheinen, die frei auf dem Desktop liegen. */
export const PLACES = ['free', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'];
export const placeNames = () => ({...cornerNames(), free: _('First free spot'), center: _('Center')});
