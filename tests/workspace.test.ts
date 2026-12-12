import { test } from "node:test";
import assert from "node:assert/strict";
import {
  start,
  openFiles,
  closeFile,
  move,
  panes,
  restore,
  resize,
} from "../src/workspace.ts";

const initial = openFiles(start(), ["/a.md", "/b.md", "/c.md"]);
const first = initial.focus;
test("opening an existing path activates it without duplicating it", () => {
  const w = openFiles(initial, ["/a.md"]);
  assert.deepEqual(panes(w.root)[0].tabs, ["/a.md", "/b.md", "/c.md"]);
  assert.equal(panes(w.root)[0].current, "/a.md");
});
test("insert slots are relative to the strip before removal", () => {
  const w = move(initial, "/a.md", first, 3);
  assert.deepEqual(panes(w.root)[0].tabs, ["/b.md", "/c.md", "/a.md"]);
  assert.deepEqual(
    panes(move(w, "/a.md", first, 0).root)[0].tabs,
    panes(initial.root)[0].tabs,
  );
});
test("nested splits, focus and sizes round trip and empty groups collapse", () => {
  let w = move(initial, "/b.md", first, "right");
  const right = w.focus;
  w = move(w, "/a.md", right, "top");
  assert.deepEqual(
    panes(w.root).map((p) => p.current),
    ["/c.md", "/a.md", "/b.md"],
  );
  assert.equal(w.root.kind, "x");
  if (w.root.kind !== "x") throw Error();
  assert.equal(w.root.second.kind, "y");
  w = resize(w, w.root.id, 0.62);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(w))), w);
  w = move(w, "/a.md", first, 1);
  assert.equal(w.focus, first);
  assert.deepEqual(
    panes(w.root).map((p) => p.tabs),
    [["/c.md", "/a.md"], ["/b.md"]],
  );
  w = closeFile(w, "/b.md");
  assert.equal(w.root.kind, "pane");
  w = closeFile(closeFile(w, "/a.md"), "/c.md");
  assert.deepEqual(panes(w.root)[0].tabs, []);
  assert.equal(openFiles(w, ["/d.md"]).root.current, "/d.md");
});
test("single tab self-split, stale drops, corrupt sessions", () => {
  const w = openFiles(start(), ["/a.md"]);
  assert.equal(move(w, "/a.md", w.focus, "left"), w);
  assert.equal(move(w, "/a.md", "gone", "bottom"), w);
  assert.deepEqual(panes(restore({ root: { kind: "x" } }).root)[0].tabs, []);
});
