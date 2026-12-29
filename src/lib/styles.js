// Stile eines Zettels: Grundfarbe, Umriss und was auf dem Papier zu sehen ist.
import Cairo from 'cairo';

import {_} from './i18n.js';
import {INK, mix, paperColor} from './palette.js';

const WHITE = [255, 255, 255], BLACK = [0, 0, 0], CHALK = [240, 242, 236];

export const STYLES = ['classic', 'kraft', 'college', 'washi', 'parchment', 'chalkboard', 'blueprint'];
export const styleNames = () => ({
    classic: _('Classic'), kraft: _('Kraft paper'), college: _('Notebook page'), washi: _('Washi tape'),
    parchment: _('Parchment'), chalkboard: _('Chalkboard'), blueprint: _('Blueprint'),
});

/** Einstellung für alle Notizen ohne eigenen Stil: einer aus STYLES oder „random“. Das Zeichnen kennt die Einstellungen nicht. */
export const look = {fallback: 'classic'};

/** Immer dieselbe Folge je Zettel, sonst sähe er nach jedem Neuzeichnen anders aus. */
export function randomFrom(id) {
    let state = [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}

/** Eigener Stil der Notiz, sonst der eingestellte. Zufällig heißt: je Notiz ein anderer, der aber immer derselbe bleibt. */
export function styleOf(note) {
    if (note.style)
        return note.style;
    if (look.fallback !== 'random')
        return look.fallback;
    const random = randomFrom(note.id);
    // Die ersten Werte ähnlicher Kennungen liegen noch nah beieinander
    for (let i = 0; i < 5; i++)
        random();
    return STYLES[Math.floor(random() * STYLES.length)];
}

/** Alles, was das Zeichnen von einer Notiz wissen muss. */
export const lookOf = (note, style = styleOf(note)) => ({color: note.color, style, id: note.id});

export const isDark = style => style === 'chalkboard' || style === 'blueprint';
export const inkOf = style => isDark(style) ? CHALK : INK;

/** Farbe der Prioritäten 1 bis 3, auf jedem Papier gut lesbar; die Ausrufezeichen am Text sagen dasselbe ohne Farbe. */
export function priorityColors(style = 'classic') {
    if (isDark(style))
        return [null, '#99c1f1', '#ffbe6f', '#ff9c94'];
    return style === 'kraft' || style === 'parchment' ? [null, '#0e3d73', '#6e2a00', '#8a0f18'] : [null, '#1a5fb4', '#b34700', '#c01c28'];
}

/** Farbe des Papiers: die gewählte Farbe scheint in jedem Stil durch. */
export function baseColor(style, name) {
    const color = paperColor(name);
    switch (style) {
    case 'kraft': return mix(color, [186, 138, 90], 0.74);
    case 'college': return mix(color, WHITE, 0.55);
    case 'washi': return mix(color, WHITE, 0.74);
    case 'parchment': return mix(color, [228, 198, 142], 0.6);
    case 'chalkboard': return mix(color, [28, 44, 40], 0.84);
    case 'blueprint': return mix(color, [22, 62, 130], 0.84);
    default: return color;
    }
}

export const lineColor = (style, name) =>
    isDark(style) ? mix(baseColor(style, name), WHITE, 0.3) : mix(baseColor(style, name), [63, 98, 150], style === 'classic' ? 0.48 : 0.36);

const rgba = (cr, [r, g, b], a = 1) => cr.setSourceRGBA(r / 255, g / 255, b / 255, a);

function linear(cr, x0, y0, x1, y1, stops) {
    const pattern = new Cairo.LinearGradient(x0, y0, x1, y1);
    for (const [at, [r, g, b], a] of stops)
        pattern.addColorStopRGBA(at, r / 255, g / 255, b / 255, a);
    cr.setSource(pattern);
}

function blob(cr, x, y, radius, [r, g, b], a, edge = 0) {
    const pattern = new Cairo.RadialGradient(x, y, 0, x, y, radius);
    pattern.addColorStopRGBA(0, r / 255, g / 255, b / 255, a);
    // Flecken trocknen mit dunklerem Rand
    pattern.addColorStopRGBA(0.82, r / 255, g / 255, b / 255, a + edge);
    pattern.addColorStopRGBA(1, r / 255, g / 255, b / 255, 0);
    cr.setSource(pattern);
    cr.arc(x, y, radius, 0, Math.PI * 2);
    cr.fill();
}

const polygon = points => cr => {
    points.forEach(([x, y], i) => i ? cr.lineTo(x, y) : cr.moveTo(x, y));
    cr.closePath();
};

/** Rand, der um höchstens depth nach innen schwankt. */
function wobbly(w, h, random, step, depth) {
    const points = [], inside = () => random() * depth;
    for (let x = 0; x < w; x += step)
        points.push([x, inside()]);
    for (let y = 0; y < h; y += step)
        points.push([w - inside(), y]);
    for (let x = w; x > 0; x -= step)
        points.push([x, h - inside()]);
    for (let y = h; y > 0; y -= step)
        points.push([inside(), y]);
    return polygon(points);
}

/** Umriss einer Haftnotiz in diesem Stil. */
export function outline(style, w, h, id) {
    const random = randomFrom(id);
    switch (style) {
    case 'classic':
        return cr => {
            cr.moveTo(0, 0);
            cr.lineTo(w, 0);
            cr.lineTo(w, h - 9);
            cr.curveTo(w, h - 4, w - 21, h, w - 46, h);
            cr.lineTo(0, h);
            cr.closePath();
        };
    case 'parchment': return wobbly(w, h, random, 7, 5);
    case 'college':
        // Ausgefranste Kante, an der das Blatt aus dem Block gerissen wurde
        return cr => {
            cr.moveTo(3, 0);
            cr.lineTo(w, 0);
            cr.lineTo(w, h);
            cr.lineTo(3, h);
            for (let y = h; y > 0; y -= 8) {
                cr.lineTo(3, y - 2);
                cr.lineTo(0, y - 3);
                cr.lineTo(0, y - 5);
                cr.lineTo(3, y - 6);
            }
            cr.closePath();
        };
    default: {
        const r = {washi: 4, chalkboard: 5}[style] ?? 2;
        return cr => {
            cr.newSubPath();
            cr.arc(w - r, r, r, -Math.PI / 2, 0);
            cr.arc(w - r, h - r, r, 0, Math.PI / 2);
            cr.arc(r, h - r, r, Math.PI / 2, Math.PI);
            cr.arc(r, r, r, Math.PI, Math.PI * 1.5);
            cr.closePath();
        };
    }
    }
}

/** Oberfläche, auf jeder Art von Zettel; der Aufrufer hat die Fläche schon auf das Papier begrenzt. */
export function drawSurface(cr, style, w, h, name, id) {
    const random = randomFrom(id), color = paperColor(name);
    cr.save();
    if (style === 'kraft') {
        // Fasern im Packpapier
        cr.setLineWidth(0.8);
        for (let i = 0; i < w * h / 170; i++) {
            const x = random() * w, y = random() * h, angle = random() * Math.PI, length = 3 + random() * 7;
            rgba(cr, random() < 0.5 ? [84, 52, 24] : [255, 236, 206], 0.2);
            cr.moveTo(x, y);
            cr.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
            cr.stroke();
        }
    } else if (style === 'parchment') {
        for (let i = 0; i < 9; i++)
            blob(cr, random() * w, random() * h, 14 + random() * 42, [140, 92, 40], 0.05, 0.02);
        for (const [x0, y0, x1, y1] of [[0, 0, 26, 0], [w, 0, w - 26, 0], [0, 0, 0, 26], [0, h, 0, h - 26]]) {
            linear(cr, x0, y0, x1, y1, [[0, [92, 50, 16], 0.5], [0.3, [120, 72, 28], 0.2], [1, [120, 72, 28], 0]]);
            cr.paint();
        }
    } else if (style === 'chalkboard') {
        // Schlieren vom Schwamm
        for (let i = 0; i < 9; i++) {
            const y = random() * h, lift = random() * 50 - 25;
            cr.setLineWidth(12 + random() * 20);
            rgba(cr, CHALK, 0.022 + random() * 0.025);
            cr.moveTo(-10, y);
            cr.curveTo(w * 0.3, y + lift, w * 0.7, y - lift, w + 10, y + lift / 2);
            cr.stroke();
        }
    } else if (style === 'blueprint') {
        for (const [step, alpha] of [[8, 0.07], [40, 0.15]]) {
            rgba(cr, WHITE, alpha);
            for (let x = step; x < w; x += step)
                cr.rectangle(Math.round(x), 0, 1, h);
            for (let y = step; y < h; y += step)
                cr.rectangle(0, Math.round(y), w, 1);
            cr.fill();
        }
    }
    cr.restore();
}

/** Naht, Rahmen und Streifen für Blöcke, Karten und Haftstreifen: schmal, damit der Text seinen Platz behält. */
export function drawBorder(cr, style, w, h, name) {
    const color = paperColor(name);
    cr.save();
    if (style === 'college') {
        rgba(cr, [214, 78, 88], 0.75);
        cr.rectangle(8, 0, 1.3, h);
        cr.fill();
    } else if (style === 'washi') {
        cr.rectangle(0, 0, 8, h);
        cr.clip();
        rgba(cr, color);
        cr.paint();
        rgba(cr, WHITE, 0.55);
        for (let y = -10; y < h + 10; y += 11) {
            polygon([[0, y], [0, y + 5], [8, y - 3], [8, y - 8]])(cr);
            cr.fill();
        }
    } else if (style === 'kraft') {
        drawStitches(cr, w, h);
    } else if (style === 'chalkboard') {
        drawFrame(cr, w, h);
    } else if (style === 'blueprint') {
        rgba(cr, WHITE, 0.75);
        cr.setLineWidth(1.2);
        cr.rectangle(6.5, 6.5, w - 13, h - 13);
        cr.stroke();
    }
    cr.restore();
}

function drawStitches(cr, w, h) {
    cr.setLineCap(Cairo.LineCap.ROUND);
    for (const [ink, shift] of [[[70, 42, 18], 0.8], [[250, 240, 220], 0]]) {
        rgba(cr, ink, shift ? 0.45 : 0.95);
        cr.setLineWidth(1.7);
        cr.setDash([6, 5], 0);
        cr.rectangle(6.5 + shift, 6.5 + shift, w - 13, h - 13);
        cr.stroke();
    }
}

function drawFrame(cr, w, h) {
    for (const [inset, width, wood] of [[4, 8, [150, 98, 54]], [1, 1.5, [196, 142, 90]], [8.2, 1.4, [84, 50, 24]]]) {
        rgba(cr, wood);
        cr.setLineWidth(width);
        cr.setLineJoin(Cairo.LineJoin.ROUND);
        cr.rectangle(inset, inset, w - inset * 2, h - inset * 2);
        cr.stroke();
    }
}

/** Was nur zur Haftnotiz passt: Naht, Lochung, Rahmen und Klebeband. Darf über das Papier hinausragen. */
export function drawTrim(cr, style, w, h, name, id) {
    const color = paperColor(name), random = randomFrom(id);
    cr.save();
    if (style === 'kraft') {
        drawStitches(cr, w, h);
    } else if (style === 'college') {
        rgba(cr, [214, 78, 88], 0.75);
        cr.rectangle(33, 0, 1.3, h);
        cr.fill();
        for (const y of [h * 0.14, h * 0.5, h * 0.86]) {
            rgba(cr, [26, 26, 30], 0.82);
            cr.arc(17, y, 5.4, 0, Math.PI * 2);
            cr.fill();
            rgba(cr, WHITE, 0.6);
            cr.setLineWidth(1);
            cr.arc(17, y + 0.6, 5.8, 0.2, Math.PI - 0.2);
            cr.stroke();
        }
    } else if (style === 'chalkboard') {
        drawFrame(cr, w, h);
    } else if (style === 'blueprint') {
        rgba(cr, WHITE, 0.75);
        cr.setLineWidth(1.2);
        cr.rectangle(7.5, 7.5, w - 15, h - 15);
        cr.stroke();
        // Schriftfeld unten rechts wie auf einem Bauplan
        cr.rectangle(w - 73.5, h - 27.5, 66, 20);
        cr.moveTo(w - 73.5, h - 17.5);
        cr.lineTo(w - 7.5, h - 17.5);
        cr.moveTo(w - 40.5, h - 27.5);
        cr.lineTo(w - 40.5, h - 7.5);
        cr.stroke();
    } else if (style === 'washi') {
        for (const [x, y, angle] of [[14, 12, -0.72], [w - 14, 12, 0.72]]) {
            cr.save();
            cr.translate(x, y);
            cr.rotate(angle + (random() - 0.5) * 0.12);
            const edge = [];
            for (let i = 0; i <= 6; i++)
                edge.push([33 - i % 2 * 2.5, -9 + i * 3]);
            for (let i = 6; i >= 0; i--)
                edge.push([-33 + i % 2 * 2.5, -9 + i * 3]);
            polygon(edge)(cr);
            cr.clip();
            rgba(cr, color, 0.88);
            cr.paint();
            rgba(cr, WHITE, 0.5);
            for (let i = -40; i < 44; i += 11) {
                polygon([[i, 10], [i + 5, 10], [i + 13, -10], [i + 8, -10]])(cr);
                cr.fill();
            }
            linear(cr, 0, -9, 0, 9, [[0, WHITE, 0.25], [0.5, WHITE, 0], [1, BLACK, 0.12]]);
            cr.paint();
            cr.restore();
        }
    }
    cr.restore();
}

/** Abstand des Textes vom linken Rand einer Haftnotiz. */
export const textLeft = style => ({college: 42, chalkboard: 20, kraft: 18, blueprint: 18})[style] ?? 14;
