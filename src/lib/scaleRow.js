import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

const SCALE_WIDTH = 220;
const VALUE_WIDTH_CHARS = 10;

/** Einstellungszeile mit Schieberegler und Anzeige des aktuellen Werts. */
export const ScaleRow = GObject.registerClass(
class ScaleRow extends Adw.ActionRow {
    /**
     * @param {object} options
     * @param {string} options.title Überschrift der Zeile
     * @param {string} options.subtitle Erklärung unter der Überschrift
     * @param {Gio.Settings} options.settings Einstellungen der Extension
     * @param {string} options.key Schlüssel, aus dem auch der Bereich stammt
     * @param {number} options.step Schrittweite der Pfeiltasten
     * @param {Function} options.format macht aus dem Wert den angezeigten Text
     */
    constructor({title, subtitle, settings, key, step, format}) {
        super({title, subtitle});

        const [min, max] = readRange(settings, key);
        const scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, min, max, step);
        scale.set({
            draw_value: false,
            round_digits: 0,
            width_request: SCALE_WIDTH,
            valign: Gtk.Align.CENTER,
        });
        disableScrolling(scale);

        const label = new Gtk.Label({width_chars: VALUE_WIDTH_CHARS, xalign: 1});
        label.add_css_class('numeric');
        const updateLabel = () => label.set_label(format(Math.round(scale.get_value())));
        scale.connect('value-changed', updateLabel);
        settings.bind(key, scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        updateLabel();

        this.add_suffix(scale);
        this.add_suffix(label);
        this.activatable_widget = scale;
    }
});

function readRange(settings, key) {
    const [, limits] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
    return limits;
}

/** Das Mausrad soll über einem Regler die Seite scrollen, nicht den Wert ändern. */
function disableScrolling(scale) {
    const controllers = scale.observe_controllers();
    for (let i = 0; i < controllers.get_n_items(); i++) {
        const controller = controllers.get_item(i);
        if (controller instanceof Gtk.EventControllerScroll)
            controller.propagation_phase = Gtk.PropagationPhase.NONE;
    }
}
