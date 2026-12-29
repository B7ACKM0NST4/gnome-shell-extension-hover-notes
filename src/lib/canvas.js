// Zeichenfläche in der Shell. Getrennt von paper.js, das nur Cairo braucht und deshalb auch außerhalb der Shell läuft.
import St from 'gi://St';

import {px} from './compat.js';

/** Zeichenfläche, die fn(cr, breite, höhe) aufruft; Maße sind Entwurfsmaße. */
export function canvas(width, height, fn, params = {}) {
    const area = new St.DrawingArea({width: px(width), height: px(height), ...params});
    area.connect('repaint', () => {
        const cr = area.get_context();
        const scale = px(100) / 100;
        const [w, h] = area.get_surface_size();
        cr.scale(scale, scale);
        try {
            fn(cr, w / scale, h / scale);
        } finally {
            cr.$dispose();
        }
    });
    return area;
}
