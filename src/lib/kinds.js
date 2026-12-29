// Alle Zettelarten für Menüs, jede mit ihrem Zeichen auf farbigem Papier.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {icon} from './compat.js';
import {_} from './i18n.js';
import {css, paperColor} from './palette.js';

export const newEntries = () => [
    {type: 'note', name: 'note', color: 'yellow', label: _('New sticky note')},
    {type: 'tasks', name: 'check', color: 'blue', label: _('New task pad')},
    {type: 'card', name: 'card', color: 'pink', label: _('New index card')},
    {type: 'flag', name: 'flag', color: 'green', label: _('New edge flag')},
];

export const paperIcon = ({name, color}, styleClass) => new St.Bin({
    style_class: styleClass, style: `background-color: ${css(paperColor(color))};`, y_align: Clutter.ActorAlign.CENTER,
    child: new St.Icon({gicon: icon(name), icon_size: 15, style: 'color: #23262f;'}),
});
