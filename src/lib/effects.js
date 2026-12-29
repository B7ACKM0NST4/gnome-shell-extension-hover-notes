// Schatten und Bewegungen, in den Einstellungen abschaltbar. Das Zeichnen kennt die Einstellungen nicht, deshalb hier gemerkt.
export const effects = {shadows: true, animations: true};

export function readEffects(settings) {
    for (const name of Object.keys(effects))
        effects[name] = settings.get_boolean(name);
}

/** Dauer einer Bewegung; ohne Animationen 0, dann springt alles sofort an seinen Platz. */
export const ms = duration => effects.animations ? duration : 0;
