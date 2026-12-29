# Hover Notes

[English](README.md)

Papierzettel für den GNOME-Desktop. Fahr mit der Maus darüber, um einen zu bearbeiten. Sie liegen leicht schräg oder gerade da, in voller Größe oder klein.

![Haftnotizen in mehreren Papierstilen, Aufgabenblock, Karteikarten und Haftstreifen auf dem Desktop](screenshots/hover-notes.png)

- **Haftnotiz**: sieben Farben, blanko, liniert, kariert oder gepunktet. Wichtige Zettel bekommen eine Pinnnadel. An den Ecken lässt sich der Zettel größer ziehen, ein Doppelklick auf eine Ecke stellt die Standardgröße wieder her.
- **Erinnerung**: Datum wählen, und der Zettel erinnert dich bis dahin einmal am Tag. Danach sieht er aus wie eine alte, abgerissene Seite.
- **Aufgabenblock**: ein Spiralblock mit Aufgabenliste. Aufgaben haben Priorität, Fälligkeit und Unterpunkte bis zu vier Ebenen. Das Wichtigste steht oben, oder du ziehst die Aufgaben am Griff in deine eigene Reihenfolge. Überfälliges wird rot. Tab und Umschalt+Tab rücken eine Aufgabe ein und aus.
- **Karteikarten**: ein Karteikasten am unteren Bildschirmrand. Die erste Zeile einer Karte steht auf ihrem Reiter. Der Kasten lässt sich am Holz nach links und rechts ziehen und rastet in der Mitte ein.
- **Haftstreifen**: bunte Streifen an einem Bildschirmrand deiner Wahl, die ihren Zettel hereinziehen. Mit gedrückter Alt-Taste lassen sie sich verschieben.

Zettel verschwinden, solange ein Fenster über ihnen liegt. Für jede Art und jeden einzelnen Zettel kannst du stattdessen festlegen, dass er über den Fenstern bleibt, auf Wunsch durchscheinend. Fahr über das Symbol in der Leiste, dann kommen alle nach vorn. Ein Klick darauf legt neue an, genauso wie das Plus in einer Ecke des Desktops. Verschieben kannst du einen Zettel an seinem oberen Rand.

Sieben Papierstile, von der klassischen Haftnotiz bis zu Pergament, Schultafel und Bauplan. Du wählst einen je Zettel oder in den Einstellungen einen für alle, auf Wunsch zufällig.

Alle oder einzelne Notizen kannst du in den Einstellungen in einer Datei speichern und wieder laden.

## Voraussetzungen

GNOME Shell 46 oder 50. Getestet mit Zorin OS 18 (X11) und Ubuntu 26.04 (Wayland).

## Installation

**Mit der ZIP-Datei:** Lade die Datei für dein System aus dem [neuesten Release](https://github.com/B7ACKM0NST4/gnome-shell-extension-hover-notes/releases/latest) herunter.

- Zorin OS 18: `hover-notes-0.1-zorin-18.zip`
- Ubuntu 26.04: `hover-notes-0.1-ubuntu-26.04.zip`

Beide Dateien haben denselben Inhalt. Im Download-Ordner ausführen, unter Ubuntu mit dem anderen Dateinamen:

```bash
gnome-extensions install --force hover-notes-0.1-zorin-18.zip
mkdir -p ~/.local/share/fonts/hover-notes
cp ~/.local/share/gnome-shell/extensions/hover-notes@b7ackm0nst4/fonts/* ~/.local/share/fonts/hover-notes/
```

Die letzten beiden Zeilen richten die Handschrift ein. Melde dich ab und wieder an und schalte die Extension dann ein:

```bash
gnome-extensions enable hover-notes@b7ackm0nst4
```

**Aus dem Quellcode:**

```bash
sudo apt install git gettext libglib2.0-bin python3
git clone https://github.com/B7ACKM0NST4/gnome-shell-extension-hover-notes.git
cd gnome-shell-extension-hover-notes
./scripts/install.sh
```

Danach ab- und wieder anmelden. `./scripts/uninstall.sh` entfernt die Extension, deine Notizen bleiben erhalten.

Die Notizen liegen nur auf deinem Rechner, in `~/.local/share/hover-notes/notes.json`.

## Lizenz

GPL-3.0. Die Schrift Patrick Hand von Patrick Wagesreiter liegt unter der SIL Open Font License 1.1 bei (`src/fonts/OFL.txt`).
