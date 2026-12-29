import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {_} from './lib/i18n.js';
import {CARD_SORTS} from './lib/cardSort.js';
import {COLORS, CORNERS, EDGES, LINES, LONG_CARDS, OPENING, PLACES, TAB_TITLES, cardSortNames, colorNames, cornerNames, edgeNames, lineNames, longCardNames,
    openingNames, placeNames, tabTitleNames} from './lib/palette.js';
import {ScaleRow} from './lib/scaleRow.js';
import {STYLES, styleNames} from './lib/styles.js';
import {transferGroup} from './lib/transferDialog.js';

export default class HoverNotesPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: _('Settings'), icon_name: 'preferences-system-symbolic'});

        const show = new Adw.PreferencesGroup({title: _('Display')});
        show.add(choiceRow(settings, 'corner', _('Corner of the plus button'), CORNERS, cornerNames()));
        show.add(switchRow(settings, 'tasks-stacked', _('Stack task pads'), _('Keeps them in one pile that spreads out when you hover it')));
        show.add(choiceRow(settings, 'card-sort', _('Order of the cards'), CARD_SORTS, cardSortNames()));
        show.add(choiceRow(settings, 'card-long', _('Long index cards'), LONG_CARDS, longCardNames()));
        show.add(switchRow(settings, 'keep-size', _('Always full size'), _('Turn off to shrink sticky notes and task pads when the pointer leaves')));
        show.add(switchRow(settings, 'tilted', _('Tilted notes'), _('Turn off to show all notes straight')));
        page.add(show);

        const kinds = [['note', _('Sticky notes')], ['tasks', _('Task pads')], ['card', _('Index cards')], ['flag', _('Edge flags')]];
        const opening = new Adw.PreferencesGroup({
            title: _('Opening notes'), description: _('Applies to notes on the desktop, in the card box and at the screen edge'),
        });
        for (const [type, name] of kinds)
            opening.add(choiceRow(settings, `open-${type}`, name, OPENING, openingNames()));
        opening.add(new ScaleRow({
            title: _('Delay before opening'), subtitle: _('How long the pointer rests on a note first, when hovering opens it'),
            settings, key: 'hover-delay', step: 10, format: value => `${value} ms`,
        }));
        page.add(opening);

        const places = new Adw.PreferencesGroup({
            title: _('Place of new notes'), description: _('If the place is taken, the new note moves next to it. Does not apply to stacked task pads.'),
        });
        places.add(choiceRow(settings, 'place-note', _('Sticky notes'), PLACES, placeNames()));
        const pads = choiceRow(settings, 'place-tasks', _('Task pads'), PLACES, placeNames());
        // Der Stapel hat seinen festen Platz
        settings.bind('tasks-stacked', pads, 'sensitive', Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN);
        places.add(pads);
        page.add(places);

        const above = new Adw.PreferencesGroup({
            title: _('Above windows'), description: _('Otherwise a note hides while a window covers it. Each note can also be set on its own.'),
        });
        for (const [type, name] of kinds)
            above.add(switchRow(settings, `on-top-${type}`, name, ''));
        above.add(new ScaleRow({
            title: _('Opacity above windows'), subtitle: _('Open notes are always solid'),
            settings, key: 'overlay-opacity', step: 5, format: value => `${value} %`,
        }));
        page.add(above);

        const tabs = new Adw.PreferencesGroup({title: _('Tabs at the screen edge'), description: _('Only a small tab is visible until you open the note. Hold Alt and drag a tab to move them.')});
        tabs.add(choiceRow(settings, 'tab-flag', _('Edge flags'), EDGES, edgeNames()));
        const text = choiceRow(settings, 'tab-title', _('Text on the tabs'), TAB_TITLES, tabTitleNames());
        text.subtitle = _('For edge flags without a choice of their own');
        tabs.add(text);
        const letters = new ScaleRow({
            title: _('Number of letters'), subtitle: '', settings, key: 'tab-letters', step: 1, format: value => `${value}`,
        });
        const onlyShort = () => (letters.sensitive = settings.get_string('tab-title') === 'short');
        settings.connect('changed::tab-title', onlyShort);
        onlyShort();
        tabs.add(letters);
        page.add(tabs);

        const looks = new Adw.PreferencesGroup({title: _('Effects')});
        looks.add(switchRow(settings, 'shadows', _('Shadows'), _('Notes seem to float a little above the desktop')));
        looks.add(switchRow(settings, 'animations', _('Animations'), _('Notes glide, swing and lift; turned off, they change at once')));
        page.add(looks);

        const paper = new Adw.PreferencesGroup({title: _('Paper')});
        paper.add(switchRow(settings, 'handwriting', _('Handwriting'), _('Uses the font Patrick Hand')));
        const style = choiceRow(settings, 'default-style', _('Style'), [...STYLES, 'random'], {...styleNames(), random: _('Random')});
        style.subtitle = _('For notes without a style of their own');
        paper.add(style);
        paper.add(choiceRow(settings, 'default-color', _('Color of new notes'), Object.keys(COLORS), colorNames()));
        paper.add(choiceRow(settings, 'default-lines', _('Lines on new notes'), LINES, lineNames()));
        paper.add(new ScaleRow({
            title: _('Line spacing'), subtitle: _('Applies to all notes'),
            settings, key: 'line-spacing', step: 1, format: value => `${value} px`,
        }));
        page.add(paper);

        const reminders = new Adw.PreferencesGroup({title: _('Reminders')});
        reminders.add(new ScaleRow({
            title: _('Time of day'), subtitle: _('Notes with a date remind you once a day from this hour'),
            settings, key: 'reminder-hour', step: 1, format: value => `${String(value).padStart(2, '0')}:00`,
        }));
        page.add(reminders);
        page.add(transferGroup(window));
        window.add(page);
    }
}

function switchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function choiceRow(settings, key, title, ids, names) {
    const row = new Adw.ComboRow({
        title, model: Gtk.StringList.new(ids.map(id => names[id])), selected: Math.max(0, ids.indexOf(settings.get_string(key))),
    });
    row.connect('notify::selected', () => settings.set_string(key, ids[row.selected]));
    return row;
}
