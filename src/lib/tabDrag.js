// Mit gedrückter Alt-Taste gezogene Reiter: ein Schatten zeigt, wo die ganze Gruppe beim Loslassen landet.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ms} from './effects.js';

export const altPressed = () => !!(global.get_pointer()[2] & Clutter.ModifierType.MOD1_MASK);

export class TabDrag {
    /** spotAt liefert zu einer Mausposition den Rand, die Lage darauf und die Fläche der Gruppe; onDrop kommt nur nach einer echten Bewegung. */
    constructor({actor, spotAt, onDrop}) {
        Object.assign(this, {_actor: actor, _spotAt: spotAt, _onDrop: onDrop, _spot: null});
        this._marker = new St.Widget({style_class: 'hover-notes-dock', visible: false});
        Main.uiGroup.add_child(this._marker);
        this._grab = global.stage.grab(actor);
        this._ids = [
            actor.connect('motion-event', (_actor, event) => this._motion(...event.get_coords())),
            actor.connect('button-release-event', () => {
                const spot = this._spot;
                this.destroy();
                if (spot)
                    this._onDrop(spot);
                return Clutter.EVENT_STOP;
            }),
            actor.connect('destroy', () => {
                this._ids = [];
                this.destroy();
            }),
        ];
    }

    _motion(x, y) {
        const old = this._spot, {rect} = this._spot = this._spotAt(x, y);
        // Am Rand entlang folgt der Schatten der Maus, zu einem anderen Rand gleitet er
        if (old && old.edge !== this._spot.edge) {
            this._marker.ease({...rect, duration: ms(140), mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        } else {
            this._marker.remove_all_transitions();
            this._marker.set(rect);
            this._marker.show();
        }
        return Clutter.EVENT_STOP;
    }

    destroy() {
        this._ids.forEach(id => this._actor.disconnect(id));
        this._ids = [];
        this._grab?.dismiss();
        this._marker?.destroy();
        this._grab = this._marker = null;
    }
}
