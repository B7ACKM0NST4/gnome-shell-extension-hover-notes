# Hover Notes

[Deutsch](README.de.md)

Paper notes on your GNOME desktop. Hover one to edit it. They can lie there slightly tilted or straight, at full size or small.

![Sticky notes in several paper styles, a task pad, index cards and edge flags on the desktop](screenshots/hover-notes.png)

- **Sticky note**: seven colors, blank, lined, squared or dotted. Mark it as important and it gets a push pin. Drag a corner to enlarge the note, double-click a corner for the default size.
- **Reminder**: pick a date and the note reminds you once a day until then. After that day it looks like an old, torn page.
- **Task pad**: a spiral pad with a to-do list. Tasks have a priority, a due date and subtasks up to four levels deep. The most important ones move to the top, or you drag them by the grip into your own order; overdue ones turn red. Tab and Shift+Tab indent a task.
- **Index cards**: a card box at the bottom of the screen. The first line of a card is its tab. Drag the front of the box to move it left or right; it snaps to the middle.
- **Edge flags**: colored flags at any screen edge that pull in their note. Hold Alt and drag them to move them.

Notes hide while a window covers them. For each kind and each single note you can choose to keep it above windows instead, see-through if you like. Hover the icon in the panel to bring them all to the front, click it to create a new one. The plus in a corner of the desktop does the same. Drag a note by its top edge.

Seven paper styles, from classic sticky note to parchment, chalkboard and blueprint. Pick one per note, or let the settings choose one for all, also at random.

Save all or some of your notes to a file and load them again, from the settings.

## Requirements

GNOME Shell 46 or 50. Tested on Zorin OS 18 (X11) and Ubuntu 26.04 (Wayland).

## Installation

**With the ZIP file:** download the file for your system from the [latest release](https://github.com/B7ACKM0NST4/gnome-shell-extension-hover-notes/releases/latest).

- Zorin OS 18: `hover-notes-0.1-zorin-18.zip`
- Ubuntu 26.04: `hover-notes-0.1-ubuntu-26.04.zip`

Both files have the same content. Run in the download folder, on Ubuntu with the other file name:

```bash
gnome-extensions install --force hover-notes-0.1-zorin-18.zip
mkdir -p ~/.local/share/fonts/hover-notes
cp ~/.local/share/gnome-shell/extensions/hover-notes@b7ackm0nst4/fonts/* ~/.local/share/fonts/hover-notes/
```

The last two lines install the handwriting font. Log out and back in, then enable the extension:

```bash
gnome-extensions enable hover-notes@b7ackm0nst4
```

**From source:**

```bash
sudo apt install git gettext libglib2.0-bin python3
git clone https://github.com/B7ACKM0NST4/gnome-shell-extension-hover-notes.git
cd gnome-shell-extension-hover-notes
./scripts/install.sh
```

Then log out and back in. `./scripts/uninstall.sh` removes the extension and keeps your notes.

Notes are stored only on your computer, in `~/.local/share/hover-notes/notes.json`.

## License

GPL-3.0. The font Patrick Hand by Patrick Wagesreiter is included under the SIL Open Font License 1.1 (`src/fonts/OFL.txt`).
