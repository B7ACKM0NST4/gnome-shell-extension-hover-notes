// Unterschiede zwischen den GNOME-Versionen und kleine Helfer für die Shell.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import St from 'gi://St';

// Clutter.Color gibt es ab GNOME 47 nicht mehr, dafür Cogl.Color mit denselben Feldern
const Color = Clutter.Color ?? Cogl.Color;
export const makeColor = ([red, green, blue], alpha = 255) => new Color({red, green, blue, alpha});

/** Kasten mit Kindern untereinander. Das Layout kennt „orientation“ in allen Versionen, St.BoxLayout nicht. */
export function verticalBox(params = {}) {
    const box = new St.BoxLayout(params);
    box.layout_manager.orientation = Clutter.Orientation.VERTICAL;
    return box;
}

/** Rechnet Entwurfsmaße in Bildpunkte um (doppelte Größe bei 200 % unter X11). */
export const px = value => Math.round(value * St.ThemeContext.get_for_stage(global.stage).scale_factor);

const ICONS = Gio.File.new_for_uri(import.meta.url).resolve_relative_path('../../assets/icons').get_path();
export const icon = name => Gio.icon_new_for_string(`${ICONS}/hn-${name}-symbolic.svg`);

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
