export type Pane = {
  kind: "pane";
  id: string;
  tabs: string[];
  current: string;
};
export type Branch = {
  kind: "x" | "y";
  id: string;
  ratio: number;
  first: Tree;
  second: Tree;
};
export type Tree = Pane | Branch;
export type Workspace = { root: Tree; focus: string };
export type Drop = number | "left" | "right" | "top" | "bottom";
const id = () => crypto.randomUUID();
const pane = (path = ""): Pane => ({
  kind: "pane",
  id: id(),
  tabs: path ? [path] : [],
  current: path,
});
export function start(): Workspace {
  const root = pane();
  return { root, focus: root.id };
}
export function panes(t: Tree): Pane[] {
  return t.kind === "pane" ? [t] : [...panes(t.first), ...panes(t.second)];
}
export function active(w: Workspace) {
  return panes(w.root).find((p) => p.id === w.focus)!;
}
export function restore(value: unknown): Workspace {
  const ids = new Set<string>(),
    paths = new Set<string>();
  function valid(t: Tree, depth: number): boolean {
    if (!t || depth > 64 || typeof t.id !== "string" || !t.id || ids.has(t.id))
      return false;
    ids.add(t.id);
    if (t.kind === "pane") {
      if (!Array.isArray(t.tabs)) return false;
      for (const path of t.tabs) {
        if (
          typeof path !== "string" ||
          !path.startsWith("/") ||
          paths.has(path)
        )
          return false;
        paths.add(path);
      }
      return t.tabs.length
        ? t.tabs.includes(t.current)
        : !depth && t.current === "";
    }
    return (
      (t.kind === "x" || t.kind === "y") &&
      Number.isFinite(t.ratio) &&
      t.ratio > 0 &&
      t.ratio < 1 &&
      valid(t.first, depth + 1) &&
      valid(t.second, depth + 1)
    );
  }
  const w = value as Workspace;
  return valid(w?.root, 0) && active(w) ? w : start();
}
function replace(t: Tree, target: string, node: Tree): Tree {
  if (t.id === target) return node;
  if (t.kind === "pane") return t;
  const first = replace(t.first, target, node),
    second = replace(t.second, target, node);
  if (first.kind === "pane" && !first.tabs.length) return second;
  if (second.kind === "pane" && !second.tabs.length) return first;
  return first === t.first && second === t.second ? t : { ...t, first, second };
}
export function resize(w: Workspace, target: string, ratio: number): Workspace {
  function update(t: Tree): Tree {
    if (t.kind === "pane") return t;
    if (t.id === target)
      return { ...t, ratio: Math.max(0.05, Math.min(0.95, ratio)) };
    return { ...t, first: update(t.first), second: update(t.second) };
  }
  return { ...w, root: update(w.root) };
}
export function openFiles(w: Workspace, paths: string[]): Workspace {
  for (const path of paths) {
    const existing = panes(w.root).find((p) => p.tabs.includes(path));
    const p = existing ?? active(w);
    const tabs = existing ? p.tabs : [...p.tabs, path];
    w = {
      root: replace(w.root, p.id, { ...p, tabs, current: path }),
      focus: p.id,
    };
  }
  return w;
}
function remove(p: Pane, path: string): Pane {
  const tabs = p.tabs.filter((t) => t !== path);
  const next = tabs[Math.min(tabs.length - 1, p.tabs.indexOf(path))];
  return { ...p, tabs, current: p.current === path ? (next ?? "") : p.current };
}
export function closeFile(w: Workspace, path: string): Workspace {
  const source = panes(w.root).find((p) => p.tabs.includes(path));
  if (!source) return w;
  const root = replace(w.root, source.id, remove(source, path));
  const remaining = panes(root);
  return {
    root,
    focus: remaining.some((p) => p.id === w.focus) ? w.focus : remaining[0].id,
  };
}
export function move(
  w: Workspace,
  path: string,
  target: string,
  drop: Drop,
): Workspace {
  const groups = panes(w.root);
  const source = groups.find((p) => p.tabs.includes(path));
  const dest = groups.find((p) => p.id === target);
  if (!source || !dest || (source === dest && source.tabs.length === 1))
    return w;
  const reduced = remove(source, path);
  const root = replace(w.root, source.id, reduced);
  const base = source === dest ? reduced : dest;
  if (typeof drop === "number") {
    const tabs = [...base.tabs];
    const adjust = source === dest && source.tabs.indexOf(path) < drop ? 1 : 0;
    tabs.splice(drop - adjust, 0, path);
    return {
      root: replace(root, target, { ...base, tabs, current: path }),
      focus: target,
    };
  }
  const fresh = pane(path);
  const before = drop === "left" || drop === "top";
  const split: Branch = {
    kind: drop === "left" || drop === "right" ? "x" : "y",
    id: id(),
    ratio: 0.5,
    first: before ? fresh : base,
    second: before ? base : fresh,
  };
  return { root: replace(root, target, split), focus: fresh.id };
}

export type CloseScope = "others" | "right" | "left";

export function closeTabs(
  w: Workspace,
  path: string,
  scope: CloseScope,
): Workspace {
  const pane = panes(w.root).find((p) => p.tabs.includes(path));
  if (!pane) return w;
  const index = pane.tabs.indexOf(path);
  const tabs =
    scope === "others"
      ? [path]
      : scope === "right"
        ? pane.tabs.slice(0, index + 1)
        : pane.tabs.slice(index);
  if (tabs.length === pane.tabs.length) return w;
  const current = tabs.includes(pane.current) ? pane.current : path;
  return { ...w, root: replace(w.root, pane.id, { ...pane, tabs, current }) };
}
