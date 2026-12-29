// Reihenfolge der Karten im Kasten. Ohne GNOME-Importe, damit es sich mit Node testen lässt.
export const CARD_SORTS = ['own', 'name', 'number'];

export const title = note => note.text.split('\n', 1)[0].trim();

const byName = (a, b) => title(a).localeCompare(title(b), undefined, {sensitivity: 'base', numeric: true});

/** Erste Zahl im Titel, „Rechnung 12“ zählt also als 12. Ohne Zahl kommt die Karte nach allen anderen. */
function number(note) {
    const found = title(note).match(/\d+(?:[.,]\d+)?/);
    return found ? Number(found[0].replace(',', '.')) : Infinity;
}

/** Neue Liste in der gewünschten Reihenfolge. Karten ohne Titel stehen hinten, dort landen auch neue. */
export function sorted(notes, mode) {
    if (mode === 'own')
        return [...notes];
    return [...notes].sort((a, b) => {
        const [x, y] = mode === 'number' ? [number(a), number(b)] : [0, 0];
        return !title(a) - !title(b) || (x === y ? 0 : x - y) || byName(a, b);
    });
}
