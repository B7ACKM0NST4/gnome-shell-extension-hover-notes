// Zeichnet das Papier: Haftnotiz, abgerissene Seite, Spiralblock, Karte, Nadel und Linien.
import Cairo from 'cairo';
import Gio from 'gi://Gio';

import {effects} from './effects.js';
import {mix, paperColor} from './palette.js';
import {baseColor, drawBorder, drawSurface, drawTrim, isDark, lineColor, outline, randomFrom} from './styles.js';

/** Platz rund um das Papier für Schatten, Nadel und Klebeband. */
export const MARGIN = 24;

const GRAIN = Gio.File.new_for_uri(import.meta.url).resolve_relative_path('../../assets/grain.png').get_path();
let grain = null;

const rgba = (cr, [r, g, b], a = 1) => cr.setSourceRGBA(r / 255, g / 255, b / 255, a);

function gradient(cr, x0, y0, x1, y1, stops) {
    const pattern = new Cairo.LinearGradient(x0, y0, x1, y1);
    for (const [at, [r, g, b], a] of stops)
        pattern.addColorStopRGBA(at, r / 255, g / 255, b / 255, a);
    cr.setSource(pattern);
}
const WHITE = [255, 255, 255], BLACK = [0, 0, 0];

/** Weicher Schatten aus mehreren breiter werdenden Umrissen, Cairo kann nicht weichzeichnen. */
function shadow(cr, path, dx, dy, blur, strength = 0.045) {
    if (!effects.shadows)
        return;
    cr.save();
    cr.translate(dx, dy);
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    rgba(cr, BLACK, strength);
    for (let i = blur; i > 0; i -= 2) {
        path(cr);
        cr.fillPreserve();
        cr.setLineWidth(i * 2);
        cr.stroke();
    }
    cr.restore();
}

/** Farbe, Licht und Faser; danach ist der Bereich noch auf das Papier begrenzt. */
function fillPaper(cr, path, color, w, h) {
    path(cr);
    cr.clip();
    rgba(cr, color);
    cr.paint();
    gradient(cr, 0, 0, w * 0.6, h, [[0, WHITE, 0.3], [0.45, WHITE, 0], [1, BLACK, 0.09]]);
    cr.paint();
    grain ??= Cairo.ImageSurface.createFromPNG(GRAIN);
    const pattern = new Cairo.SurfacePattern(grain);
    pattern.setExtend(Cairo.Extend.REPEAT);
    cr.setSource(pattern);
    cr.paint();
}

/** Papier im Stil der Notiz. look ist {color, style, id}. */
function fillStyled(cr, path, {color, style, id}, w, h) {
    fillPaper(cr, path, baseColor(style, color), w, h);
    // Der Glanz des Papiers passt nicht auf Tafel und Bauplan
    if (isDark(style)) {
        rgba(cr, baseColor(style, color), 0.75);
        cr.paint();
    }
    drawSurface(cr, style, w, h, color, id);
}

export function dropGrain() {
    grain = null;
}

function rounded(cr, x, y, w, h, r) {
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    cr.closePath();
}

export function drawSticky(cr, w, h, look) {
    const {color, style, id} = look, path = outline(style, w, h, id);
    shadow(cr, path, 1, 6, 12);
    cr.save();
    fillStyled(cr, path, look, w, h);
    if (style === 'classic') {
        // Klebestreifen oben, aufgebogene Kante unten
        gradient(cr, 0, 0, 0, 32, [[0, BLACK, 0.1], [0.8, BLACK, 0.1], [1, BLACK, 0]]);
        cr.paint();
        gradient(cr, w * 0.3, h * 0.6, w * 0.36, h, [[0, WHITE, 0], [0.7, WHITE, 0.38], [1, BLACK, 0.14]]);
        cr.paint();
    }
    cr.restore();
    drawTrim(cr, style, w, h, color, id);
}

/** Winkel in der Ecke, an der man den Zettel größer zieht. */
export function drawCorner(cr, w, h, right, bottom) {
    const x = right ? w - 4 : 4, y = bottom ? h - 4 : 4;
    cr.setLineWidth(2.5);
    cr.moveTo(right ? 5 : w - 5, y);
    cr.lineTo(x, y);
    cr.lineTo(x, bottom ? 5 : h - 5);
    rgba(cr, BLACK, 0.55);
    cr.stroke();
}

/** Abgelaufene Notiz: vergilbt, aus dem Heft gerissen und angeklebt. */
export function drawTorn(cr, w, h, color, id) {
    const random = randomFrom(id);
    const points = [[0, 0], [w, 0]];
    for (let y = 16; y < h - 14; y += 16)
        points.push([w - random() * 2, y]);
    for (let x = w; x >= 0; x -= 6)
        points.push([x, h - random() * 12]);
    for (let y = h - 14; y > 0; y -= 9)
        points.push([random() * 6, y]);
    const path = c => {
        points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
        c.closePath();
    };
    shadow(cr, path, 2, 6, 10);
    cr.save();
    fillPaper(cr, path, mix(paperColor(color), [150, 115, 65], 0.28), w, h);
    rgba(cr, [210, 80, 90], 0.8);
    cr.rectangle(28, 0, 1.2, h);
    cr.fill();
    // Knick quer über das Blatt
    gradient(cr, w * 0.42, h * 0.45, w * 0.58, h * 0.55, [[0.4, BLACK, 0], [0.49, BLACK, 0.13], [0.51, WHITE, 0.4], [0.62, WHITE, 0]]);
    cr.paint();
    cr.restore();

    cr.save();
    cr.translate(w / 2, 1);
    cr.rotate(-0.07);
    cr.moveTo(-43, -13);
    for (let i = 0; i <= 5; i++)
        cr.lineTo(43 - (i % 2) * 3, -13 + i * 5.2);
    for (let i = 5; i >= 0; i--)
        cr.lineTo(-43 + (i % 2) * 3, -13 + i * 5.2);
    cr.closePath();
    rgba(cr, [239, 230, 195], 0.72);
    cr.fill();
    cr.restore();
}

/** Innenseite des Spiralblocks. */
export function drawPad(cr, w, h, look) {
    const path = c => rounded(c, 0, 0, w, h, 5);
    shadow(cr, c => rounded(c, 0, 0, w, h + 6, 6), 0, 6, 12);
    for (const [y, shade] of [[6, [200, 195, 180]], [3, [232, 228, 216]]]) {
        rounded(cr, 1, y, w - 2, h, 6);
        rgba(cr, shade);
        cr.fill();
    }
    cr.save();
    fillStyled(cr, path, look, w, h);
    drawBorder(cr, look.style, w, h, look.color);
    cr.restore();
}

export function drawCover(cr, w, h, {color, style}) {
    const path = c => rounded(c, 0, 0, w, h, 5);
    cr.save();
    fillPaper(cr, path, mix(baseColor(style, color), [74, 48, 32], 0.24), w, h);
    gradient(cr, 0, 0, w, h * 0.5, [[0, WHITE, 0.2], [0.45, WHITE, 0], [1, BLACK, 0.2]]);
    cr.paint();
    cr.restore();
}

/** Drahtspirale samt Löchern; die Fläche ist 28 hoch und sitzt halb über dem Blatt. */
export function drawWire(cr, w) {
    const step = 20, count = Math.floor((w - 16) / step), start = (w - (count - 1) * step) / 2;
    for (let i = 0; i < count; i++) {
        const x = start + i * step;
        rgba(cr, [23, 23, 26]);
        cr.arc(x, 21, 3.6, 0, Math.PI * 2);
        cr.fill();
        gradient(cr, x - 2.5, 0, x + 2.5, 0, [[0, [130, 133, 140], 1], [0.4, [246, 247, 249], 1], [1, [125, 128, 135], 1]]);
        rounded(cr, x - 2.5, 0, 5, 21, 2.4);
        cr.fill();
    }
}

export function drawCard(cr, w, h, look, tabX, tabW, tabH) {
    const path = c => {
        c.moveTo(0, tabH);
        c.lineTo(tabX, tabH);
        c.lineTo(tabX, 6);
        c.curveTo(tabX, 1, tabX + 1, 0, tabX + 6, 0);
        c.lineTo(tabX + tabW - 6, 0);
        c.curveTo(tabX + tabW - 1, 0, tabX + tabW, 1, tabX + tabW, 6);
        c.lineTo(tabX + tabW, tabH);
        c.lineTo(w, tabH);
        c.lineTo(w, h);
        c.lineTo(0, h);
        c.closePath();
    };
    shadow(cr, path, 0, -1, 8, 0.03);
    cr.save();
    fillStyled(cr, path, look, w, h);
    rgba(cr, [210, 80, 90]);
    cr.rectangle(0, tabH + 28, w, 2);
    cr.fill();
    cr.translate(0, tabH);
    drawBorder(cr, look.style, w, h - tabH, look.color);
    cr.restore();
}

export function drawBox(cr, w, h) {
    const path = c => rounded(c, 0, 0, w, h + 10, 5);
    cr.save();
    fillPaper(cr, path, [158, 106, 61], w, h);
    cr.setLineWidth(2);
    rgba(cr, [74, 38, 11], 0.18);
    for (let y = 8; y < h + 20; y += 11) {
        cr.moveTo(0, y);
        cr.curveTo(w * 0.3, y - 7, w * 0.6, y + 6, w, y - 4);
        cr.stroke();
    }
    rgba(cr, [224, 181, 138]);
    cr.rectangle(0, 0, w, 2);
    cr.fill();
    cr.restore();
}

/** Die Seite am Bildschirmrand bleibt eckig, ihre Rundung liegt außerhalb der Fläche. */
export function drawFlag(cr, w, h, look, edge) {
    const [x, y, moreW, moreH] = {right: [0, 0, 8, 0], left: [-8, 0, 8, 0], top: [0, -8, 0, 8], bottom: [0, 0, 0, 8]}[edge];
    cr.save();
    fillStyled(cr, c => rounded(c, x, y, w + moreW, h + moreH, 4), look, w, h);
    cr.restore();
}

export function drawSheet(cr, w, h, look) {
    const path = c => c.rectangle(0, 0, w, h);
    shadow(cr, path, 0, 4, 10);
    cr.save();
    fillStyled(cr, path, look, w, h);
    drawBorder(cr, look.style, w, h, look.color);
    cr.restore();
}

/** Rote Pinnnadel, 40 × 40, Kopf oben links der Mitte, Schatten nach rechts unten. */
export function drawNeedle(cr) {
    shadow(cr, c => c.arc(14, 14, 7, 0, Math.PI * 2), 8, 11, 6, 0.09);
    const head = new Cairo.RadialGradient(10, 9, 1, 14, 14, 13);
    head.addColorStopRGBA(0, 1, 1, 1, 1);
    head.addColorStopRGBA(0.25, 1, 0.48, 0.44, 1);
    head.addColorStopRGBA(0.6, 0.83, 0.13, 0.18, 1);
    head.addColorStopRGBA(1, 0.49, 0.05, 0.09, 1);
    cr.setSource(head);
    cr.arc(14, 14, 12.5, 0, Math.PI * 2);
    cr.fill();
}

export function drawLines(cr, w, h, kind, {color, style}, spacing) {
    if (kind === 'none')
        return;
    // Etwas über der rechnerischen Zeilengrenze, damit die Schrift auf der Linie steht
    const offset = -Math.round(spacing * 0.2);
    rgba(cr, lineColor(style, color));
    const cell = spacing / 2;
    if (kind === 'dots') {
        for (let y = offset + spacing; y < h; y += cell) {
            for (let x = cell; x < w; x += cell) {
                cr.arc(x, y, 1.2, 0, Math.PI * 2);
                cr.fill();
            }
        }
        return;
    }
    const step = kind === 'grid' ? cell : spacing;
    for (let y = offset + spacing; y < h; y += step)
        cr.rectangle(0, Math.round(y), w, 1);
    if (kind === 'grid') {
        for (let x = cell; x < w; x += cell)
            cr.rectangle(Math.round(x), 0, 1, h);
    }
    cr.fill();
}

/** Kleines Blatt als Zeichen für ein Muster, kräftiger als die echten Linien. */
export function drawPattern(cr, w, h, kind, color) {
    rounded(cr, 0, 0, w, h, 3);
    rgba(cr, paperColor(color));
    cr.fill();
    rgba(cr, mix(paperColor(color), [35, 60, 105], 0.8));
    const at = [w * 0.25, w * 0.5, w * 0.75];
    for (const y of at) {
        if (kind === 'dots')
            at.forEach(x => cr.rectangle(x - 1, y - 1, 2, 2));
        else if (kind !== 'none')
            cr.rectangle(3, Math.round(y) - 0.5, w - 6, 1);
    }
    if (kind === 'grid')
        at.forEach(x => cr.rectangle(Math.round(x) - 0.5, 3, 1, h - 6));
    cr.fill();
}
