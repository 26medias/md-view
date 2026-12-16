#!/usr/bin/env bash
# Exercise the compiled Tauri app with real pointer input, on a private display and bus.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export XDG_CONFIG_HOME="$tmp/config" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache"
export XDG_RUNTIME_DIR="$tmp" XDG_SESSION_TYPE=x11 GDK_BACKEND=x11
export GTK_USE_PORTAL=0 GSETTINGS_BACKEND=memory GIO_USE_VFS=local
# Capture the directory passed to the desktop opener without launching a file manager.
mkdir -p "$tmp/bin"
cat > "$tmp/bin/xdg-open" <<'OPEN'
#!/usr/bin/env bash
printf '%s\n' "$@" > "$XDG_RUNTIME_DIR/opened"
OPEN
chmod +x "$tmp/bin/xdg-open"
export PATH="$tmp/bin:$PATH"
unset WAYLAND_DISPLAY
xvfb-run -a -s "-screen 0 1280x960x24" dbus-run-session -- bash -eu <<'TEST'
bin="$PWD/src-tauri/target/release/md-view"
state="$XDG_CONFIG_HOME/io.github.mdview.reader/workspace.json"
test -x "$bin" || { echo "Build the release first" >&2; exit 1; }
start() {
    "$bin" "$@" &
    pid=$!
    win=$(timeout 50 xdotool search --sync --onlyvisible --class '^Io[.]github[.]mdview[.]reader$' | head -1)
    xdotool windowfocus "$win"
}
quit() {
    xdotool key ctrl+q
    timeout 5 tail --pid="$pid" -f /dev/null
    wait "$pid"
}
drag() {
    xdotool mousemove "$1" "$2" mousedown 1 sleep .08 mousemove_relative 9 0 sleep .07 mousemove "$3" "$4" sleep .12 mouseup 1
    sleep .35
}
tab_action() {
    # The tab bar begins at (70, 126) on this isolated display.
    xdotool mousemove "$1" 145 click 3 sleep .2 mousemove "$(( $1 + 65 ))" "$((145 + $2))" click 1
}
check() {
    python3 - "$state" "$1" <<'PY'
from pathlib import Path
import json, sys, time
state, stage = sys.argv[1:]
for _ in range(60):
    try:
        session = json.loads(Path(state).read_text())
        root = session['workspace']['root']
        tabs = lambda p: [Path(t).stem for t in p['tabs']]
        if stage.startswith('zoom-'):
            assert session['zoom'] == int(stage.split('-')[1])
        elif stage in ('wheel-down', 'wheel-up', 'page-down'):
            offset = session['scroll'][root['current']]
            assert offset == 0 if stage == 'wheel-up' else offset > 0
            print(stage, 'offset', offset)
        elif stage == 'forwarded':
            assert tabs(root) == ['invalid','diagrams','notes and links']
        elif stage == 'reordered':
            assert tabs(root) == ['diagrams','notes and links','invalid']
        elif stage == 'split':
            assert root['kind'] == 'x' and .54 < root['ratio'] < .59
            assert tabs(root['first']) == ['diagrams']
            assert root['second']['kind'] == 'y'
            assert tabs(root['second']['first']) == ['notes and links']
            assert tabs(root['second']['second']) == ['invalid']
        elif stage in ('right', 'left', 'others'):
            assert tabs(root['first']) == {
                'right': ['diagrams','invalid'],
                'left': ['invalid','README'],
                'others': ['invalid'],
            }[stage]
            assert tabs(root['second']) == ['notes and links']
        elif stage == 'merged':
            assert tabs(root['first']) == ['diagrams','invalid']
            assert tabs(root['second']) == ['notes and links']
        print(stage, 'passed')
        break
    except (FileNotFoundError, KeyError, AssertionError):
        time.sleep(.1)
else:
    sys.exit(f'{stage} failed. Last session {Path(state).read_text()}')
PY
}
# A wheel over the document and Page Down should both work before any click.
printf 'Paragraph %s.\n\n' {1..100} > "$XDG_RUNTIME_DIR/long.md"
start "$XDG_RUNTIME_DIR/long.md"
check zoom-100
# Resetting zoom saves the current scroll offset without changing the layout.
xdotool mousemove 640 450 sleep .1 click --repeat 4 5 sleep .5 key ctrl+0
check wheel-down
xdotool click --repeat 6 4 sleep .5 key ctrl+0
check wheel-up
xdotool key Page_Down sleep .5 key ctrl+0
check page-down
quit
rm "$state"
start tests/fixtures/invalid.md tests/fixtures/diagrams.md
"$bin" "tests/fixtures/notes and links.md"
check forwarded
drag 120 145 490 145
check reordered
tab_action 290 120
actual=$(timeout 3 xclip -selection clipboard -o)
test "$actual" = "$PWD/tests/fixtures/notes and links.md"
echo "Copied inactive tab path with spaces"
drag 300 145 1170 425
drag 290 145 930 845
drag 640 430 716 430
check split
# Exercise both input paths while multiple documents and diagrams are visible.
xdotool mousemove 1056 103 click 1
check zoom-90
xdotool key ctrl+minus ctrl+minus ctrl+minus
check zoom-70
xdotool key ctrl+0
check zoom-100
for _ in {1..20}; do
    xdotool mousemove 1056 103 click 1 mousemove 1136 103 click 1
done
# A stalled web process can leave the last saved zoom at 100. Require a new save.
xdotool key ctrl+minus
check zoom-90
check split
quit
cp "$state" "$state.saved"
start
timeout 8 xdotool search --sync --onlyvisible --name 'invalid.md' >/dev/null
sleep .6
cmp "$state" "$state.saved"
echo "Workspace restored"
check zoom-90
xdotool mousemove 1096 103 click 1
check zoom-100
drag 776 527 312 478
check merged
"$bin" README.md
timeout 5 xdotool search --sync --onlyvisible --name 'README.md' >/dev/null
tab_action 290 150
for _ in {1..30}; do
    [[ -s "$XDG_RUNTIME_DIR/opened" ]] && break
    sleep .1
done
test "$(cat "$XDG_RUNTIME_DIR/opened")" = "$PWD/tests/fixtures"
echo "Opened inactive tab directory"
tab_action 290 50
check right
"$bin" README.md
timeout 5 xdotool search --sync --onlyvisible --name 'README.md' >/dev/null
tab_action 290 80
check left
tab_action 125 20
check others
quit
TEST
