// Aufgaben als Baum: sortieren, einrücken, abhaken. Ohne GNOME-Importe, damit es sich mit Node testen lässt.
export const MAX_DEPTH = 4;
export const PRIORITIES = 3;

/** Alle Aufgaben samt Unterpunkten in Anzeigereihenfolge. */
export const flat = tasks => tasks.flatMap(task => [task, ...flat(task.children)]);

/** Aufgabe mit Ebene (ab 0) und Geschwisterliste, dazu die übergeordneten Aufgaben von oben nach unten. */
export function locate(tasks, wanted, parents = []) {
    for (const task of tasks) {
        if (task === wanted)
            return {siblings: tasks, index: tasks.indexOf(task), parents};
        const found = locate(task.children, wanted, [...parents, task]);
        if (found)
            return found;
    }
    return null;
}

const height = task => 1 + Math.max(0, ...task.children.map(height));

/** Offenes vor Erledigtem, dann hohe Priorität zuerst, dann die frühere Fälligkeit. */
function compare(a, b) {
    const [dueA, dueB] = [a.due ?? '9999', b.due ?? '9999'];
    return a.done - b.done || b.priority - a.priority || (dueA < dueB ? -1 : dueA > dueB ? 1 : 0);
}

/** Rückt nur diese Aufgabe an den passenden Platz, die von Hand gewählte Reihenfolge der anderen bleibt. */
export function place(tasks, task) {
    const {siblings, index} = locate(tasks, task);
    siblings.splice(index, 1);
    const next = siblings.findIndex(other => compare(task, other) < 0);
    siblings.splice(next < 0 ? siblings.length : next, 0, task);
}

/** Eine erledigte Aufgabe hakt ihre Unterpunkte mit ab; ein wieder offener Unterpunkt öffnet auch alles darüber. */
export function setDone(tasks, task, done) {
    task.done = done;
    if (done)
        flat(task.children).forEach(child => (child.done = true));
    else
        locate(tasks, task).parents.forEach(parent => (parent.done = false));
}

/** Haken setzen oder wegnehmen und alles einordnen, was sich dadurch ändert. */
export function toggle(tasks, task) {
    setDone(tasks, task, !task.done);
    [task, ...locate(tasks, task).parents].forEach(changed => place(tasks, changed));
}

export function canIndent(tasks, task) {
    const {index, parents} = locate(tasks, task);
    return index > 0 && parents.length + 1 + height(task) <= MAX_DEPTH;
}

/** Wird Unterpunkt der Aufgabe direkt darüber. */
export function indent(tasks, task) {
    if (!canIndent(tasks, task))
        return false;
    const {siblings, index} = locate(tasks, task);
    siblings.splice(index, 1);
    const parent = siblings[index - 1];
    parent.children.push(task);
    if (!task.done)
        setDone(tasks, task, false);
    return true;
}

export const canOutdent = (tasks, task) => locate(tasks, task).parents.length > 0;

/** Rückt eine Ebene nach links, direkt hinter die bisher übergeordnete Aufgabe. */
export function outdent(tasks, task) {
    const {siblings, index, parents} = locate(tasks, task);
    if (!parents.length)
        return false;
    siblings.splice(index, 1);
    const parent = locate(tasks, parents.at(-1));
    parent.siblings.splice(parent.index + 1, 0, task);
    return true;
}

export const canNest = (tasks, task) => locate(tasks, task).parents.length + 1 < MAX_DEPTH;

export function remove(tasks, task) {
    const found = locate(tasks, task);
    found?.siblings.splice(found.index, 1);
}

/** Leere Aufgaben ohne Unterpunkte wegräumen, sie entstehen beim Anlegen und Abbrechen. */
export function dropEmpty(tasks, keep = null) {
    for (let i = tasks.length - 1; i >= 0; i--) {
        dropEmpty(tasks[i].children, keep);
        if (tasks[i] !== keep && !tasks[i].text.trim() && !tasks[i].children.length)
            tasks.splice(i, 1);
    }
}

/** Sichtbare Zeilen mit Ebene, ohne die Aufgabe selbst und ihre Unterpunkte. */
export function rowsWithout(tasks, moved, depth = 0) {
    return tasks.filter(task => task !== moved).flatMap(task => [{task, depth}, ...rowsWithout(task.children, moved, depth + 1)]);
}

/** Wohin die Aufgabe käme, wenn sie vor Zeile gap (aus rowsWithout) losgelassen wird. null, wenn sie dort nicht hinpasst. */
export function dropSpot(tasks, moved, gap, wantedDepth) {
    const rows = rowsWithout(tasks, moved), before = rows[gap - 1];
    const min = rows[gap]?.depth ?? 0;
    const max = before ? Math.min(before.depth + 1, MAX_DEPTH - height(moved)) : 0;
    if (max < min)
        return null;
    const depth = Math.max(min, Math.min(max, wantedDepth));
    // Die nächste Zeile darüber auf gleicher Ebene ist die Nachbarin, sonst ist es die übergeordnete Aufgabe
    const anchor = rows.slice(0, gap).findLast(row => row.depth <= depth);
    return {depth, after: anchor?.depth === depth ? anchor.task : null, parent: anchor && anchor.depth < depth ? anchor.task : null};
}

export function drop(tasks, moved, gap, wantedDepth) {
    const spot = dropSpot(tasks, moved, gap, wantedDepth);
    if (!spot)
        return false;
    remove(tasks, moved);
    if (spot.after) {
        const {siblings, index} = locate(tasks, spot.after);
        siblings.splice(index + 1, 0, moved);
    } else {
        (spot.parent?.children ?? tasks).unshift(moved);
    }
    if (!moved.done)
        setDone(tasks, moved, false);
    return true;
}
