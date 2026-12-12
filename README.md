# md-view

A read-only Linux Markdown viewer built with Tauri and Rust. Double-click a Markdown file to open it in the focused pane. If the path is already open, md-view selects that tab. Closing the window saves the workspace, including the tab order, split sizes, active tabs, scroll offsets, zoom, outline and theme.

![Mermaid and Graphviz diagrams beside a second Markdown file in md-view](docs/md-view.png)

## Install for your account

Use a recent stable Rust toolchain, Node.js 24 with npm, and the Tauri 2 Linux build dependencies. On Ubuntu 24.04 these include a C/C++ toolchain, pkg-config, WebKitGTK 4.1, GTK 3, librsvg, OpenSSL and Ayatana AppIndicator development packages. The installer uses desktop-file-utils, xdg-utils and GIO.

```sh
npm ci
npm run install:linux
```

This installs the release binary under `~/.local/bin`, registers the launcher and icon under the user data directory, and sets the default for `text/markdown`. Quit any running copy before testing a new build. To switch back, use **Open With** in your file manager or run `xdg-mime default PREVIOUS.desktop text/markdown` with your preferred desktop file ID.

Try opening two files from the repository root. Both should appear in one window.

```sh
gio open tests/fixtures/diagrams.md
gio open "tests/fixtures/notes and links.md"
```

## Reading and arranging files

- Right-click a tab for **Close others**, **Close tabs on the right**, **Close tabs on the left**, **Copy file path** or **Open directory**. The close actions affect only the clicked tab’s pane. Copy uses its full path, including spaces. Open directory opens its parent folder in the default file manager.
- Drag a tab along the strip to reorder it. A thin line marks the insertion point.
- Drag a tab over the left, right, top or bottom of a document to split that pane. Drop in the center of another pane to join its tabs. Empty panes disappear.
- Drag a divider to resize the panes. Double-click it to reset the split. Press Escape to cancel a drag.
- Click a diagram to enlarge it. Use fenced blocks labeled `mermaid`, `dot` or `graphviz`. Both renderers are bundled locally. Unsupported languages stay as code.
- Follow relative Markdown links in the reader. Web links open in the default browser. HTTPS images can contact their hosts. Local images resolve relative to the document.
- Files are read from disk when a tab is mounted. Use **Ctrl+R** to pick up edits to the visible file. Missing files keep their tabs with a retry action.

| Shortcut | Action |
| --- | --- |
| Ctrl+O | Open one or more files |
| Ctrl+W or middle-click | Close a tab |
| Ctrl+Tab / Ctrl+Shift+Tab | Next / previous tab within a pane |
| Ctrl+F, then Enter / Shift+Enter | Find and move among matches |
| Ctrl++ / Ctrl+− / Ctrl+0 | Increase, decrease or reset text size |
| Ctrl+Q | Save the workspace and quit |

The reader accepts UTF-8 Markdown files and local images up to 32 MiB each. It sanitizes HTML and does not execute MDX components. Positions use pixel offsets, so changes to the document or pane width can shift the visible paragraph.

## Architecture

```mermaid
flowchart LR
  Desktop[Linux desktop or CLI] --> Rust[Tauri process]
  Rust -->|Queued paths| Tabs[React workspace]
  Tabs -->|Visible paths| Rust
  Rust -->|File contents| Reader[Markdown reader]
  Reader --> Sanitizer[DOMPurify]
  Sanitizer --> Diagrams[Mermaid and Graphviz]
  Tabs -->|Layout and preferences| Rust
  Rust --> Session[workspace.json]
```

The single-instance plugin forwards later launches over the session D-Bus. Rust queues paths until the webview is ready. The layout in [workspace.ts](src/workspace.ts) is a binary tree of splits with tab groups as leaves. Only the selected files need to render. [markdown.ts](src/markdown.ts) renders Markdown and displays generated SVGs as isolated images.

[session.ts](src/session.ts) serializes saves and flushes the current workspace on close. Rust replaces `$XDG_CONFIG_HOME/io.github.mdview.reader/workspace.json` atomically, defaulting to `~/.config/io.github.mdview.reader/workspace.json`. The session stores paths and UI state. It never copies the Markdown text into that file.

## Development and verification

Run `npm run tauri dev` with the installed app closed. To build and test without changing desktop associations, run the following commands.

```sh
npm test
npm run tauri build -- --no-bundle
cargo test --release --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features --locked -- -D warnings
npm run test:native
```

The native smoke test uses Xvfb, xauth, dbus-run-session, xdotool, xclip and Python 3. It isolates the display, D-Bus and session files. It launches the release binary twice, reorders tabs, creates nested splits, resizes a column, restarts, checks the saved layout, then moves a tab between panes. It also checks all three bulk close actions and verifies the clipboard contents and directory passed to a test desktop opener for an inactive tab. It assumes a 1× GTK scale and the default font metrics. To inspect rendering, open [the diagram fixture](tests/fixtures/diagrams.md) and [the invalid fence](tests/fixtures/invalid.md). The latter should show a warning with the source and leave the rest of the page readable.
