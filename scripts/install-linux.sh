#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
data="${XDG_DATA_HOME:-$HOME/.local/share}"
bin="$HOME/.local/bin/md-view"
desktop=io.github.mdview.reader.desktop
apps="$data/applications"
icons="$data/icons/hicolor/256x256/apps"
if [[ ! -x src-tauri/target/release/md-view ]]; then
    echo 'Build the release with npm run tauri build -- --no-bundle first.' >&2
    exit 1
fi
for tool in gio update-desktop-database desktop-file-validate xdg-mime; do
    command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
echo "Previous Markdown handler $(xdg-mime query default text/markdown)"
mkdir -p "$apps" "$icons" "$(dirname "$bin")"
install -m755 src-tauri/target/release/md-view "$bin.new"
mv -f "$bin.new" "$bin"
install -m644 src-tauri/icons/icon.png "$icons/io.github.mdview.reader.png"
# Remove the previous launcher asset so GTK does not prefer it at small sizes.
rm -f "$data/icons/hicolor/scalable/apps/io.github.mdview.reader.svg"
if command -v gtk-update-icon-cache >/dev/null; then
    gtk-update-icon-cache --force --ignore-theme-index "$data/icons/hicolor"
fi
cat > "$apps/$desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=md-view
Comment=Read Markdown files and diagrams
Exec="$bin" %F
Icon=io.github.mdview.reader
Terminal=false
StartupWMClass=Io.github.mdview.reader
Categories=Office;Viewer;
MimeType=text/markdown;
Keywords=Markdown;Mermaid;Graphviz;Reader;
ENTRY
desktop-file-validate "$apps/$desktop"
update-desktop-database "$apps"
gio mime text/markdown "$desktop"
xdg-mime default "$desktop" text/markdown
test "$(xdg-mime query default text/markdown)" = "$desktop"
gio mime text/markdown
