// Rechnet, wo Zettel liegen: freie Plätze, Stapel und Reihe. Ohne GNOME-Importe, damit es sich mit Node testen lässt.
export const overlap = (a, b, gap = 0) =>
    a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

/** Der dem Wunschplatz nächste freie Platz, lieber daneben als darunter. null, wenn nichts frei ist. */
export function nearestFree(wish, taken, area, gap) {
    if (!taken.some(rect => overlap(rect, wish, gap)))
        return wish;
    const step = Math.max(8, Math.round(wish.width / 12));
    let best = null, bestCost = Infinity;
    for (let y = area.y; y + wish.height <= area.y + area.height; y += step) {
        for (let x = area.x; x + wish.width <= area.x + area.width; x += step) {
            const cost = Math.abs(x - wish.x) + 2 * Math.abs(y - wish.y);
            const spot = {...wish, x, y};
            if (cost < bestCost && !taken.some(rect => overlap(rect, spot, gap)))
                [best, bestCost] = [spot, cost];
        }
    }
    return best;
}

/**
 * Platz für einen neuen Zettel in einer Ecke oder der Mitte. Ist er belegt, rückt der Zettel daneben, aber höchstens um
 * seine eigene Größe, sonst wäre er nicht mehr da, wo man ihn haben will. hurdles sind Listen belegter Flächen, von
 * streng bis nachsichtig. Ist nichts frei, liegt er leicht versetzt auf den anderen.
 */
export function placeAt(place, size, hurdles, area, gap) {
    const [right, bottom] = [place.includes('right'), place.includes('bottom')];
    const roomX = area.width - size.width, roomY = area.height - size.height;
    const at = (room, end) => place === 'center' ? room / 2 : end ? Math.max(0, room - gap) : Math.min(gap, Math.max(0, room));
    const wish = {...size, x: Math.round(area.x + at(roomX, right)), y: Math.round(area.y + at(roomY, bottom))};
    for (const taken of hurdles) {
        const spot = nearestFree(wish, taken, area, gap);
        if (spot && Math.abs(spot.x - wish.x) <= size.width + 2 * gap && Math.abs(spot.y - wish.y) <= size.height + 2 * gap)
            return spot;
    }
    const spot = {...wish}, close = rect => Math.abs(rect.x - spot.x) < gap / 2 && Math.abs(rect.y - spot.y) < gap / 2;
    for (let i = 0; i < 6 && hurdles[0].some(close); i++) {
        spot.x = Math.max(area.x, Math.min(area.x + roomX, spot.x + (right ? -gap : gap)));
        spot.y = Math.max(area.y, Math.min(area.y + roomY, spot.y + (bottom ? -gap : gap)));
    }
    return spot;
}

/**
 * Platz Nummer index eines Stapels aus count gleich großen Blöcken. Zugeklappt liegen sie leicht versetzt
 * übereinander, aufgefächert nebeneinander. Am rechten oder unteren Rand geht es zur freien Seite hin.
 */
export function stackSlot({origin, size, index, count, spread, area, gap, offset}) {
    const right = origin.x + size.width / 2 < area.x + area.width / 2 ? 1 : -1;
    const down = origin.y + size.height / 2 < area.y + area.height / 2 ? 1 : -1;
    const clampTo = (value, start, length, own) => Math.max(start, Math.min(start + length - own, value));
    let x, y;
    if (spread) {
        const room = right > 0 ? area.x + area.width - origin.x : origin.x + size.width - area.x;
        const perRow = Math.max(1, Math.min(count, Math.floor((room + gap) / (size.width + gap))));
        x = origin.x + right * (index % perRow) * (size.width + gap);
        y = origin.y + down * Math.floor(index / perRow) * (size.height + gap);
    } else {
        // Ab dem fünften Block sieht man keinen Unterschied mehr, der Stapel soll nicht wandern
        x = origin.x + right * Math.min(index, 4) * offset;
        y = origin.y + down * Math.min(index, 4) * offset;
    }
    return {x: Math.round(clampTo(x, area.x, area.width, size.width)), y: Math.round(clampTo(y, area.y, area.height, size.height)), ...size};
}

/**
 * Neue Fläche, wenn man eine Ecke um dx, dy zieht: die gegenüberliegende bleibt liegen. corner ist {right, bottom},
 * bounds die Fläche, in der der Zettel bleiben muss, min seine kleinste Größe.
 */
export function resizeFrom(rect, {right, bottom}, dx, dy, min, bounds) {
    const side = (start, size, delta, positive, least, from, length) => {
        const room = positive ? from + length - start : start + size - from;
        const next = Math.round(Math.max(least, Math.min(room, size + (positive ? delta : -delta))));
        return [positive ? start : start + size - next, next];
    };
    const [x, width] = side(rect.x, rect.width, dx, right, min.width, bounds.x, bounds.width);
    const [y, height] = side(rect.y, rect.height, dy, bottom, min.height, bounds.y, bounds.height);
    return {x, y, width, height};
}

/** Waagrechter Platz des Karteikastens: bleibt zwischen min und max und rastet nahe der Bildschirmmitte dort ein. */
export function dockCenter(x, width, area, min, max, reach) {
    const center = Math.round(area.x + (area.width - width) / 2);
    return Math.abs(x - center) <= reach ? center : Math.max(min, Math.min(max, Math.round(x)));
}

export const nearestEdge = (x, y, area) => [
    ['left', x - area.x], ['right', area.x + area.width - x], ['top', y - area.y], ['bottom', area.y + area.height - y],
].sort((a, b) => a[1] - b[1])[0][0];

/** Kleinste Fläche um alle Rechtecke. */
export function around(rects) {
    const x = Math.min(...rects.map(rect => rect.x)), y = Math.min(...rects.map(rect => rect.y));
    return {
        x, y, width: Math.max(...rects.map(rect => rect.x + rect.width)) - x, height: Math.max(...rects.map(rect => rect.y + rect.height)) - y,
    };
}

/** Schiebt eine Reihe am unteren Rand neben den Kasten, zur näheren Seite. null, wenn sie auf keine passt. */
export function besideRow(slots, box, area, gap) {
    const row = around(slots);
    if (row.x >= box.x + box.width + gap || row.x + row.width + gap <= box.x)
        return slots;
    const left = box.x - gap - row.width, right = box.x + box.width + gap;
    const fits = [left, right].filter(x => x >= area.x && x + row.width <= area.x + area.width);
    if (!fits.length)
        return null;
    const [x] = fits.sort((a, b) => Math.abs(a - row.x) - Math.abs(b - row.x));
    return slots.map(slot => ({...slot, x: slot.x + x - row.x}));
}

/** Der breitere freie Streifen neben dem Kasten, links bei Gleichstand. side bleibt an den Bildschirmecken frei. */
export function besideBox(box, area, side, gap) {
    const left = area.x + side, right = box.x + box.width + gap;
    const leftWidth = box.x - gap - left, rightWidth = area.x + area.width - side - right;
    return {...area, ...leftWidth >= rightWidth ? {x: left, width: leftWidth} : {x: right, width: rightWidth}};
}

/**
 * Plätze der Reiter an einem Rand. sizes sind {width, height}; reicht der Platz nicht, schieben sie sich übereinander.
 * align 0 beginnt am Anfang des Randes, 0.5 liegt mittig, 1 am Ende.
 */
export function tabSlots(edge, sizes, area, gap, align = 0.5) {
    const side = edge === 'left' || edge === 'right';
    const length = size => side ? size.height : size.width;
    const [from, room] = side ? [area.y, area.height] : [area.x, area.width];
    const total = sizes.reduce((sum, size) => sum + length(size) + gap, -gap);
    const last = sizes.length ? length(sizes.at(-1)) : 0;
    const squeeze = total > room ? (room - last) / (total - last) : 1;
    const start = total > room ? 0 : (room - total) * align;
    let offset = 0;
    return sizes.map(size => {
        const along = Math.round(from + start + offset * squeeze);
        offset += length(size) + gap;
        const {width, height} = size;
        if (side)
            return {x: edge === 'left' ? area.x : area.x + area.width - width, y: along, width, height};
        return {x: along, y: edge === 'top' ? area.y : area.y + area.height - height, width, height};
    });
}
