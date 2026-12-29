// Auf welchen Arbeitsflächen eine Notiz liegt: null heißt auf allen, sonst eine Liste von Nummern ab 0.
// Ohne GNOME-Importe, damit es sich mit Node testen lässt.

/** Gibt es keine ihrer Arbeitsflächen mehr, liegt die Notiz auf der letzten, sonst wäre sie verloren. */
export function isOnWorkspace(note, active, count) {
    if (!note.workspaces)
        return true;
    return note.workspaces.includes(active) || active === count - 1 && !note.workspaces.some(index => index < count);
}

/** Arbeitsfläche dazunehmen oder weglassen. Bleibt keine übrig, liegt die Notiz wieder auf allen. */
export function toggled(workspaces, index) {
    const next = workspaces?.includes(index) ? workspaces.filter(other => other !== index) : [...workspaces ?? [], index];
    return next.length ? next.sort((a, b) => a - b) : null;
}

export function cleanWorkspaces(raw) {
    const valid = Array.isArray(raw) ? [...new Set(raw)].filter(index => Number.isInteger(index) && index >= 0 && index < 100) : [];
    return valid.length ? valid.sort((a, b) => a - b) : null;
}
