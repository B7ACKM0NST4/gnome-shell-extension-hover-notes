// Zeichnet einen Zettel erst gerade in ein Bild und dreht dann dieses Bild. Direkt gedreht bekämen Kanten und Schrift Treppchen.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

export const SmoothEffect = GObject.registerClass(
class HoverNotesSmoothEffect extends Clutter.OffscreenEffect {
    vfunc_paint_target(node, paintContext) {
        // Clutter nimmt bei ganzzahliger Bildschirmskalierung sonst den nächsten Bildpunkt, ohne zu mitteln
        this.get_pipeline()?.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        super.vfunc_paint_target(node, paintContext);
    }
});
