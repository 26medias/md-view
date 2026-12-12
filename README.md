<p align="center">
  <img src="src-tauri/icons/icon.png" width="100" alt="">
  <img src="docs/wordmark.svg" width="289" alt="md-view">
</p>

<h3 align="center">Open Markdown as easily as a PDF.</h3>

<p align="center">
  Double-click a .md file and start reading. Keep your editor open for code.
</p>

<p align="center">
  <img src="docs/badges.svg" width="580" alt="Linux · Read-only · Tauri 2 · Mermaid and Graphviz · MIT">
</p>

<p align="center">
  <strong><a href="#install">Install on Linux</a></strong> &nbsp; · &nbsp;
  <a href="#try-it">Try the split view</a> &nbsp; · &nbsp;
  <a href="docs/diagrams.md">Diagram guide</a> &nbsp; · &nbsp;
  <a href="#shortcuts">Shortcuts</a>
</p>

![Dark mode with three tabs, a document outline and a Mermaid example above its rendered flowchart.](docs/dark-mode.png)

## Why md-view?

If you open Markdown files all day, you know the routine. Drag a README into VS Code, switch to Preview, then do it again for the spec you wanted to compare it with.

**md-view is a minimal, read-only Markdown viewer for Linux.** Set it as your default and each file opens in a new tab with headings, tables, code and diagrams already rendered. There’s no edit mode, so you can’t accidentally change the file.

- **Keep the instructions in sight.** Put the setup guide beside the API reference. Drag a tab to any edge to split the view.
- **Read the diagram, too.** Mermaid and Graphviz render offline. Click a diagram to see it up close.
- **Pick up where you left off.** Close the window and come back tomorrow to the same tabs, splits and reading positions.

The **13 MB** Linux release binary uses the system’s WebKitGTK and loads diagram engines on demand. [See measured memory use](#memory-use).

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

To try split view after installation, open two sample files from the repository root.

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

## Light and dark modes

Switch themes with the sun or moon in the toolbar. md-view remembers your choice the next time you open it.

| Light mode | Dark mode |
| :---: | :---: |
| ![Image Decision Model README and architecture diagram in light mode](docs/reader-light.png) | ![The same README and diagram in dark mode](docs/reader-dark.png) |

Both screenshots show the [Image Decision Model README](https://github.com/26medias/image-decision-model#readme) at 100% zoom.

## Reading and diagrams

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

When the NVIDIA driver is loaded, md-view uses software rendering in its WebKit view. This prevents a freeze during zoom on affected systems where WebKitGTK runs out of file descriptors. Software rendering can use more CPU when redrawing a page.

### Memory use

Each pane renders its selected tab. Background tabs keep their file paths and reading positions, so you can keep a collection of documents open without rendering every page at once.

| Reading session | Memory across md-view and WebKit |
| --- | ---: |
| [Reading notes](tests/fixtures/notes%20and%20links.md) open in one tab | 211 MiB |
| [Mermaid and Graphviz](tests/fixtures/diagrams.md) visible in a second tab, notes in the background | 313 MiB |

These are medians from three fresh launches of the release build on Ubuntu 24.04 with WebKitGTK 2.52.6 under Xvfb with software rendering. Each sample sums proportional set size (PSS) from `/proc/*/smaps_rollup` for the app and its child processes five seconds after opening the file. The second sample includes both loaded diagram engines. Memory use varies with the document, graphics backend and desktop session.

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

The native test runs the release binary on a private X display and D-Bus session. It checks file handoff, tab dragging, nested splits, toolbar and keyboard zoom, session restore including zoom level, clipboard contents and tab menu actions. It expects 1× GTK scaling and default font metrics.

```sh
sudo apt install xvfb xauth dbus-daemon xdotool xclip python3
npm run test:native
```

## License

[MIT](LICENSE) © 2026 Julien Loutre
