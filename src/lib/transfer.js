// Notizen in eine Datei speichern und daraus laden. Ohne GNOME-Importe, damit es sich mit Node testen lässt.

/** Inhalt der Datei. Dasselbe Format wie notes.json, deshalb lässt sich auch die laden. */
export const toFile = notes => JSON.stringify({format: 'hover-notes', version: 1, notes}, null, 2);

/** Rohe Notizen aus einer Datei; wirft, wenn es keine Notizdatei ist. */
export function fromFile(text) {
    const {notes} = JSON.parse(text) ?? {};
    if (!Array.isArray(notes))
        throw new Error('notes is missing');
    return notes.filter(note => note && typeof note === 'object');
}

/** Ist diese Notiz schon da? 'new', 'same' oder 'changed' (dieselbe Notiz, inzwischen mit anderem Inhalt). */
export function stateOf(note, existing) {
    const old = existing.find(({id}) => id === note.id);
    if (!old)
        return 'new';
    const content = ({text, tasks}) => JSON.stringify([text, tasks]);
    return content(old) === content(note) ? 'same' : 'changed';
}

/** Anteil des Bildschirms, um den eine Kopie neben ihrem Original liegt. */
const SHIFT = 0.03;

/** Schon vergebene Kennungen ersetzen: Geladenes kommt immer dazu, überschreibt nie etwas und verdeckt auch kein Original. */
export function withFreshIds(notes, existing, newId) {
    const all = [...existing];
    return notes.map(note => {
        const copy = {...note};
        if (all.some(({id}) => id === copy.id))
            copy.id = newId();
        while (all.some(({x, y}) => Number.isFinite(x) && x === copy.x && y === copy.y))
            Object.assign(copy, {x: (copy.x + SHIFT) % 1, y: (copy.y + SHIFT) % 1});
        all.push(copy);
        return copy;
    });
}
