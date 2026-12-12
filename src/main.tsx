import { createRoot } from "react-dom/client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  FolderOpen,
  Search,
  Sun,
  Moon,
  X,
  Plus,
  FileText,
  Columns2,
  Rows2,
  ListTree,
  RotateCw,
  Minus,
  ChevronRight,
} from "lucide-react";
import {
  active,
  openFiles,
  move,
  closeFile,
  closeTabs,
  panes,
  resize,
  type Tree,
  type Workspace,
} from "./workspace";
import {
  initialSession,
  connect,
  resolve,
  pick,
  persist,
  type Session,
} from "./session";
import { dragTab, dragDivider } from "./drag";
import { TabMenu, type TabTarget } from "./TabMenu";
import { Reader } from "./Reader";
import type { Heading } from "./markdown";
import icon from "../src-tauri/icons/icon.png";
import "./style.css";

const name = (path: string) => path.split("/").at(-1)!;
const win = getCurrentWindow();

function minimum(t: Tree, axis: "x" | "y"): number {
  if (t.kind === "pane") return axis === "x" ? 205 : 135;
  const a = minimum(t.first, axis),
    b = minimum(t.second, axis);
  return t.kind === axis ? a + 5 + b : Math.max(a, b);
}

function App({ initial }: { initial: Session }) {
  const [session, setSession] = useState(initial);
  const { workspace: w, dark, zoom, outline } = session;
  const [menu, setMenu] = useState<TabTarget>();
  const dismissMenu = useCallback(() => setMenu(undefined), []);
  const menuPane =
    menu && panes(w.root).find((p) => p.tabs.includes(menu.path));
  const [error, setError] = useState("");
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [find, setFind] = useState(false);
  const [anchor, setAnchor] = useState<{ path: string; slug: string }>();
  const [refresh, setRefresh] = useState<Record<string, number>>({});
  const latest = useRef(session);
  const group = active(w),
    file = group.current;
  const update = (patch: Partial<Session>) =>
    setSession((s) => ({ ...s, ...patch }));
  const change = (fn: (w: Workspace) => Workspace) =>
    setSession((s) => ({ ...s, workspace: fn(s.workspace) }));
  const receive = (paths: string[]) => {
    if (!paths.length) return;
    setAnchor(undefined);
    change((w) => openFiles(w, paths));
  };
  const choose = () =>
    pick()
      .then(receive)
      .catch((e) => setError(String(e)));
  const close = (path: string) => change((w) => closeFile(w, path));
  const retry = (path: string) =>
    setRefresh((r) => ({ ...r, [path]: (r[path] ?? 0) + 1 }));
  const scale = (value: number) =>
    update({ zoom: Math.min(180, Math.max(70, value)) });

  useLayoutEffect(() => {
    latest.current = session;
    const timer = setTimeout(() => persist(session, setError), 120);
    return () => clearTimeout(timer);
  }, [session]);
  useEffect(() => {
    connect(receive, async () => {
      await persist(latest.current, setError);
    }).catch((e) => setError(String(e)));
  }, []);
  useEffect(() => {
    setFind(false);
    win
      .setTitle(file ? name(file) + " — md-view" : "md-view")
      .catch((e) => setError(String(e)));
  }, [file]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 6000);
    return () => clearTimeout(timer);
  }, [error]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      dismissMenu();
      switch (e.key.toLowerCase()) {
        case "o":
          choose();
          break;
        case "w":
          if (file) close(file);
          break;
        case "f":
          if (file) setFind(true);
          break;
        case "r":
          if (file) retry(file);
          break;
        case "q":
          win.close();
          break;
        case "=":
        case "+":
          scale(zoom + 10);
          break;
        case "-":
          scale(zoom - 10);
          break;
        case "0":
          scale(100);
          break;
        case "tab": {
          const { tabs } = group;
          if (file)
            receive([
              tabs[
                (tabs.indexOf(file) + (e.shiftKey ? -1 : 1) + tabs.length) %
                  tabs.length
              ],
            ]);
          break;
        }
        default:
          return;
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  async function link(from: string, href: string) {
    try {
      const [path, hash] = href.split("#");
      if (/^(?:\w+:|\/\/)/.test(path)) throw Error("Unsupported link");
      const [to] = await resolve(
        [decodeURIComponent(path.split("?")[0])],
        from,
      );
      if (!to) throw Error("Only Markdown files can open in this reader.");
      receive([to]);
      setAnchor(
        hash ? { path: to, slug: decodeURIComponent(hash) } : undefined,
      );
    } catch (e) {
      setError(String(e));
    }
  }

  function layout(t: Tree): React.ReactNode {
    if (t.kind !== "pane") {
      const axis = t.kind;
      const size =
        "minmax(" +
        minimum(t.first, axis) +
        "px," +
        t.ratio +
        "fr) 5px minmax(" +
        minimum(t.second, axis) +
        "px," +
        (1 - t.ratio) +
        "fr)";
      return (
        <div
          key={t.id}
          className={"split " + t.kind}
          style={
            t.kind === "x"
              ? { gridTemplateColumns: size }
              : { gridTemplateRows: size }
          }
        >
          {layout(t.first)}
          <div
            role="separator"
            aria-orientation={t.kind === "x" ? "vertical" : "horizontal"}
            title="Drag to resize · Double-click to balance"
            onDoubleClick={() => change((w) => resize(w, t.id, 0.5))}
            onPointerDown={(e) => {
              if (e.button === 0)
                dragDivider(e, t, (r) => change((w) => resize(w, t.id, r)));
            }}
          />
          {layout(t.second)}
        </div>
      );
    }
    const focused = t.id === w.focus;
    return (
      <section
        key={t.id}
        data-pane={t.id}
        className={focused ? "focused" : ""}
        onPointerDown={(e) => {
          if (e.button !== 2 && !focused)
            change((w) => ({ ...w, focus: t.id }));
        }}
      >
        <div className="tabs">
          <div
            className="strip"
            role="tablist"
            onWheel={(e) => {
              if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
            }}
          >
            {t.tabs.map((path) => {
              const selected = path === t.current;
              const select = () => receive([path]);
              return (
                <div
                  key={path}
                  className="tab"
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  aria-selected={selected}
                  aria-haspopup="menu"
                  aria-expanded={menu?.path === path}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const tab = e.currentTarget;
                    const rect = tab.getBoundingClientRect();
                    const keyboard = !e.clientX && !e.clientY;
                    setMenu({
                      path,
                      tab,
                      x: keyboard ? rect.left : e.clientX,
                      y: keyboard ? rect.bottom : e.clientY,
                    });
                  }}
                  title={path}
                  ref={(node) => {
                    if (
                      selected &&
                      !menu &&
                      node &&
                      !document.body.classList.contains("dragging")
                    ) {
                      const strip = node.parentElement!;
                      const rect = node.getBoundingClientRect(),
                        bounds = strip.getBoundingClientRect();
                      if (rect.right > bounds.right)
                        strip.scrollLeft += rect.right - bounds.right;
                      if (rect.left < bounds.left)
                        strip.scrollLeft += rect.left - bounds.left;
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") select();
                  }}
                  onPointerDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      close(path);
                    }
                    if (e.button === 0)
                      dragTab(
                        e,
                        (d) => change((w) => move(w, path, d.id, d.drop)),
                        select,
                      );
                  }}
                >
                  <FileText />
                  <span>{name(path)}</span>
                  <button
                    title={"Close " + name(path)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => close(path)}
                  >
                    <X />
                  </button>
                </div>
              );
            })}
          </div>
          <button title="Open Markdown files (Ctrl+O)" onClick={choose}>
            <Plus />
          </button>
          {t.tabs.length > 1 && (
            <div className="splits">
              <button
                title="Move active tab to a new column"
                onClick={() => change((w) => move(w, t.current, t.id, "right"))}
              >
                <Columns2 />
              </button>
              <button
                title="Move active tab to a new row"
                onClick={() =>
                  change((w) => move(w, t.current, t.id, "bottom"))
                }
              >
                <Rows2 />
              </button>
            </div>
          )}
        </div>
        <div className="page">
          <Reader
            key={t.current}
            path={t.current}
            focused={focused}
            anchor={anchor}
            onHeadings={setHeadings}
            find={find && focused}
            onDismiss={() => setFind(false)}
            onRetry={() => retry(t.current)}
            reload={refresh[t.current] ?? 0}
            onLink={(href) => link(t.current, href)}
            onError={setError}
          />
        </div>
      </section>
    );
  }

  return (
    <div
      className={"app" + (dark ? " dark" : "")}
      style={{ "--zoom": zoom / 100 } as CSSProperties}
    >
      <header>
        <button title="Open Markdown files (Ctrl+O)" onClick={choose}>
          <FolderOpen />
          <span>Open</span>
        </button>
        <i />
        <button
          title="Document outline"
          disabled={!file}
          aria-pressed={outline}
          onClick={() => update({ outline: !outline })}
        >
          <ListTree />
        </button>
        <div className="path" title={file}>
          {file ? (
            <>
              <span>{file.split("/").at(-2)}</span>
              <ChevronRight />
              <strong>{name(file)}</strong>
            </>
          ) : (
            <strong>md-view</strong>
          )}
        </div>
        <button
          title="Reload file (Ctrl+R)"
          disabled={!file}
          onClick={() => retry(file)}
        >
          <RotateCw />
        </button>
        <button
          title="Find in document (Ctrl+F)"
          disabled={!file}
          onClick={() => setFind(!find)}
        >
          <Search />
        </button>
        <i />
        <button
          title="Zoom out (Ctrl+−)"
          disabled={zoom === 70}
          onClick={() => scale(zoom - 10)}
        >
          <Minus />
        </button>
        <button
          className="zoom"
          title="Reset zoom (Ctrl+0)"
          onClick={() => scale(100)}
        >
          {zoom}%
        </button>
        <button
          title="Zoom in (Ctrl++)"
          disabled={zoom === 180}
          onClick={() => scale(zoom + 10)}
        >
          <Plus />
        </button>
        <i />
        <button
          title={dark ? "Light mode" : "Dark mode"}
          onClick={() => update({ dark: !dark })}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
      </header>
      {file ? (
        <main>
          {outline && (
            <aside>
              <h3>Outline</h3>
              {headings.length ? (
                headings.map((h) => (
                  <button
                    key={h.slug}
                    title={h.text}
                    style={{ paddingLeft: 10 + (h.level - 1) * 12 }}
                    onClick={() => setAnchor({ path: file, slug: h.slug })}
                  >
                    {h.text}
                  </button>
                ))
              ) : (
                <p>No headings</p>
              )}
            </aside>
          )}
          <div className="workspace">
            <div
              style={{
                height: "100%",
                minWidth: minimum(w.root, "x"),
                minHeight: minimum(w.root, "y"),
              }}
            >
              {layout(w.root)}
            </div>
          </div>
        </main>
      ) : (
        <div className="empty">
          <img width={78} height={78} src={icon} alt="" />
          <h1>md-view</h1>
          <p>Drop Markdown files here or open them from disk.</p>
          <button className="primary" onClick={choose}>
            <FolderOpen />
            Open files <kbd>Ctrl O</kbd>
          </button>
          <p className="hint">
            Drag a tab to an edge to read files side by side.
          </p>
        </div>
      )}
      {menu && menuPane && (
        <TabMenu
          target={menu}
          tabs={menuPane.tabs}
          dismiss={dismissMenu}
          report={setError}
          close={(scope) => change((w) => closeTabs(w, menu.path, scope))}
        />
      )}
      {error && (
        <button className="toast" role="alert" onClick={() => setError("")}>
          {error}
          <X />
        </button>
      )}
    </div>
  );
}

const root = createRoot(document.getElementById("root")!);
initialSession()
  .then((initial) => root.render(<App initial={initial} />))
  .catch((e) => {
    root.render(<p>Couldn’t load the last session. {String(e)}</p>);
  });
