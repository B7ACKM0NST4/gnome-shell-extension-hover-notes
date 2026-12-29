#!/bin/bash
# Entfernt Hover Notes, die Notizen selbst bleiben liegen. Mit --settings auch die Einstellungen.
set -euo pipefail
UUID=hover-notes@b7ackm0nst4
TARGET=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID
[[ $EUID -ne 0 ]] || { echo "Please run this without sudo." >&2; exit 1; }
gnome-extensions disable "$UUID" 2>/dev/null || true
sleep 1
if [[ ${1:-} =~ ^--(settings|einstellungen)$ && -d $TARGET/schemas ]]; then
    GSETTINGS_SCHEMA_DIR=$TARGET/schemas gsettings reset-recursively org.gnome.shell.extensions.hover-notes
fi
rm -rf "$TARGET"
rm -rf "${XDG_DATA_HOME:-$HOME/.local/share}/fonts/hover-notes"
echo "Hover Notes has been removed. Your notes are still in ~/.local/share/hover-notes."
