<p align="center">
  <img src="src-tauri/icons/icon.png" width="96" alt="md-view">
</p>

<h1 align="center">md-view</h1>

<p align="center">
  <strong>A Markdown reader for Linux with tabs, split panes and offline diagrams.</strong>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="docs/diagrams.md">Diagram guide</a> ·
  <a href="#development">Development</a> ·
  <a href="LICENSE">MIT license</a>
</p>

![Two files open side by side in md-view. The left pane shows Mermaid and Graphviz diagrams. The right pane shows a checklist, a table and highlighted Rust code.](docs/md-view.png)

Double-click a `.md` file and it opens as a rendered tab. Drag a second tab to the edge of the page to compare two documents. When you reopen md-view, your tabs, pane sizes and reading positions come back.

## Install

The steps below build from source on **Ubuntu 24.04**. Start with **Node.js 24** and npm, plus a current **stable Rust** toolchain with Cargo.

### 1. Install Linux dependencies

```sh
sudo apt update
sudo apt install git build-essential pkg-config libwebkit2gtk-4.1-dev \
  libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev \
  libxdo-dev desktop-file-utils xdg-utils libglib2.0-bin
```

### 2. Get the source

```sh
git clone https://github.com/26medias/md-view.git
cd md-view
npm ci
```

### 3. Install for your account

**This sets md-view as your default Markdown viewer.** The installer adds a desktop launcher, installs the icon and puts the binary in `~/.local/bin/md-view`. Run it as your regular user.

```sh
npm run install:linux
```

Prefer to try it first? Skip the installer and run the release binary directly. These commands leave your file associations unchanged.

```sh
npm run tauri build -- --no-bundle
./src-tauri/target/release/md-view README.md docs/diagrams.md
```

## Try it

To recreate the first screenshot, open the two sample files from the repository root after installation.

```sh
gio open tests/fixtures/diagrams.md
gio open "tests/fixtures/notes and links.md"
```

Drag **notes and links.md** to the right edge of the document. Release when the right half lights up. Drag the divider to adjust the split, then click a diagram to enlarge it.

| To do this | Use this gesture |
| --- | --- |
| Reorder tabs | Drag along the tab bar and drop at the insertion line. |
| Add a row or column | Drag to the top, bottom, left or right edge of any document. |
| Move between panes | Drop on the destination tab bar or in the center of its document. |
| Balance a split | Double-click its divider. |
| Cancel a drag | Press **Esc**. |

Right-click any tab to **copy its file path**, **open its directory** or close tabs to its left, to its right or on both sides. These actions use the tab you clicked, even when another tab is active. Other panes stay open.

## Reading and diagrams

![Dark mode with three tabs, a document outline and a Mermaid example above its rendered flowchart.](docs/dark-mode.png)

Use the outline to jump between headings. Follow a relative Markdown link to open it in a tab. If the path is already open, md-view selects its existing tab.

- **Diagrams** render locally from fenced blocks labeled `mermaid`, `dot` or `graphviz`. The [diagram guide](docs/diagrams.md) includes copyable examples. If a diagram fails, its source stays visible.
- **Markdown** supports tables, task lists, syntax highlighting, local images and sanitized HTML. The reader accepts UTF-8 files with `.md`, `.markdown`, `.mdown`, `.mkd` or `.mdx` extensions. MDX components do not execute.
- **Images** resolve relative to the document. HTTPS images can contact their hosts. Markdown files and local images have a 32 MiB limit each.
- **External edits** appear when you reload the file with **Ctrl+R**. md-view is read-only.

## Shortcuts

| Keys | Action |
| --- | --- |
| **Ctrl+O** | Open one or more files |
| **Ctrl+W** or middle-click a tab | Close a tab |
| **Ctrl+Tab** / **Ctrl+Shift+Tab** | Next / previous tab in this pane |
| **Ctrl+F** | Find in the active document |
| **Enter** / **Shift+Enter** | Next / previous match |
| **Ctrl+R** | Reload from disk |
| **Ctrl++** / **Ctrl+−** / **Ctrl+0** | Zoom in / out / reset |
| **Ctrl+Q** | Save the workspace and quit |

## Desktop integration

**Check the default viewer.** Both commands should report `io.github.mdview.reader.desktop` as the default.

```sh
xdg-mime query default text/markdown
gio mime text/markdown
```

**Switch back.** Choose your preferred app in the file manager’s **Open With** dialog and set it as the default. You can keep md-view installed.

**Update.** Quit md-view, then run `git pull --ff-only`, `npm ci` and `npm run install:linux` in the checkout. The installer sets the Markdown association again.

**Reset the workspace.** Quit the app and move `~/.config/io.github.mdview.reader/workspace.json` aside. If you set `XDG_CONFIG_HOME`, look under that directory instead. The session contains file paths, tab order, split sizes, scroll offsets and display preferences. Your documents stay on disk.

## How it works

```mermaid
flowchart LR
  Files[File manager or CLI] -->|Paths| Host[Tauri and Rust]
  Host <-->|Open and save| State[workspace.json]
  Host -->|Queued paths| Tabs[React workspace]
  Tabs -->|Visible files| Reader[Markdown reader]
  Reader --> HTML[Sanitized HTML]
  Reader --> SVG[Mermaid and Graphviz]
```

- [Rust host](src-tauri/src/main.rs) forwards later launches over the session D-Bus and queues file paths until the webview is ready. The GTK application ID matches the desktop launcher so GNOME can find its icon.
- [Workspace](src/workspace.ts) represents each split as two children and a size ratio. Each leaf holds an ordered tab group. Moving its last tab collapses the empty pane.
- [Renderer](src/markdown.ts) uses markdown-it, Highlight.js and DOMPurify. It loads the diagram engines on demand and displays their SVG output as isolated images.
- [Session](src/session.ts) queues saves and flushes pending changes on close. Rust replaces the session file atomically. Scroll offsets are in pixels, so changing the pane width can shift the visible paragraph.

## Development

Close any running copy before starting the Tauri development window.

```sh
npm run tauri dev
```

### Tests

Run the workspace tests, release build and Rust checks from the repository root.

```sh
npm test
npm run tauri build -- --no-bundle
cargo test --release --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features --locked -- -D warnings
```

The native test runs the release binary on a private X display and D-Bus session. It checks file handoff, tab dragging, nested splits, session restore, clipboard contents and tab menu actions. It expects 1× GTK scaling and default font metrics.

```sh
sudo apt install xvfb xauth dbus-daemon xdotool xclip python3
npm run test:native
```

## License

[MIT](LICENSE) © 2026 Julien Loutre
