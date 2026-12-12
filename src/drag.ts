import type { PointerEvent as ReactPointerEvent } from "react";
import type { Drop, Branch } from "./workspace";

type Destination = { id: string; drop: Drop };
function track(
  event: ReactPointerEvent,
  cursor: string,
  update: (e: PointerEvent) => void,
  finish: (cancel: boolean) => void,
) {
  const origin = event.currentTarget as HTMLElement;
  origin.setPointerCapture(event.pointerId);
  document.body.style.cursor = cursor;
  document.body.classList.add("dragging");
  function end(e: Event) {
    origin.removeEventListener("pointermove", update);
    origin.removeEventListener("pointerup", end);
    origin.removeEventListener("lostpointercapture", end);
    window.removeEventListener("keydown", escape);
    document.body.style.cursor = "";
    document.body.classList.remove("dragging");
    if (origin.hasPointerCapture(event.pointerId))
      origin.releasePointerCapture(event.pointerId);
    finish(e.type !== "pointerup");
  }
  function escape(e: KeyboardEvent) {
    if (e.key === "Escape") end(e);
  }
  origin.addEventListener("pointermove", update);
  origin.addEventListener("pointerup", end);
  origin.addEventListener("lostpointercapture", end);
  window.addEventListener("keydown", escape);
}
export function dragDivider(
  event: ReactPointerEvent,
  split: Branch,
  update: (ratio: number) => void,
) {
  const horizontal = split.kind === "x";
  const rect = (
    event.currentTarget as HTMLElement
  ).parentElement!.getBoundingClientRect();
  const size = horizontal ? rect.width : rect.height;
  const min = Math.min(0.42, (horizontal ? 225 : 135) / size);
  track(
    event,
    horizontal ? "col-resize" : "row-resize",
    (e) => {
      const pos = horizontal ? e.clientX - rect.left : e.clientY - rect.top;
      update(Math.max(min, Math.min(1 - min, pos / size)));
    },
    (cancel) => {
      if (cancel) update(split.ratio);
    },
  );
}
function destination(
  x: number,
  y: number,
  preview: HTMLElement,
): Destination | undefined {
  preview.hidden = true;
  const pane = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>("[data-pane]");
  if (!pane) return;
  const id = pane.dataset.pane!;
  const body = pane.querySelector(".page")!.getBoundingClientRect();
  const strip = pane.querySelector<HTMLElement>(".strip")!;
  const tabs = Array.from(strip.querySelectorAll<HTMLElement>(".tab"));
  function show(left: number, top: number, width: number, height: number) {
    preview.hidden = false;
    Object.assign(preview.style, {
      left: left + "px",
      top: top + "px",
      width: width + "px",
      height: height + "px",
    });
  }
  if (y < body.top) {
    const box = strip.getBoundingClientRect();
    if (x < box.left + 20) strip.scrollLeft -= 16;
    if (x > box.right - 20) strip.scrollLeft += 16;
    const bounds = tabs.map((t) => t.getBoundingClientRect());
    const slot = bounds.filter((b) => x > b.left + b.width / 2).length;
    const at = bounds[slot]?.left ?? bounds.at(-1)?.right ?? box.left;
    show(
      Math.min(box.right - 3, Math.max(box.left, at - 1)),
      box.top + 4,
      3,
      box.height - 8,
    );
    return { id, drop: slot };
  }
  const { left, top, width, height } = body;
  const dx = (x - left) / width,
    dy = (y - top) / height;
  const near = Math.min(dx, 1 - dx, dy, 1 - dy);
  if (near > 0.245) {
    show(left, top, width, height);
    return { id, drop: tabs.length };
  }
  if (near === dx || near === 1 - dx) {
    show(left + (dx < 0.5 ? 0 : width / 2), top, width / 2, height);
    return { id, drop: dx < 0.5 ? "left" : "right" };
  }
  show(left, top + (dy < 0.5 ? 0 : height / 2), width, height / 2);
  return { id, drop: dy < 0.5 ? "top" : "bottom" };
}

export function dragTab(
  event: ReactPointerEvent,
  onDrop: (dest: Destination) => void,
  select: () => void,
) {
  const tab = event.currentTarget as HTMLElement;
  const ghost = tab.cloneNode(true) as HTMLElement;
  ghost.className = "tab ghost";
  const preview = document.createElement("div");
  preview.className = "preview";
  let target: Destination | undefined;
  track(
    event,
    "grabbing",
    (e) => {
      if (!ghost.isConnected) {
        if (
          Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 5
        )
          return;
        document.body.append(ghost, preview);
        tab.classList.add("moving");
      }
      ghost.style.transform =
        "translate(" + (e.clientX + 12) + "px," + (e.clientY + 12) + "px)";
      target = destination(e.clientX, e.clientY, preview);
    },
    (cancel) => {
      const moved = ghost.isConnected;
      ghost.remove();
      preview.remove();
      tab.classList.remove("moving");
      if (cancel) return;
      if (!moved) select();
      else if (target) onDrop(target);
    },
  );
}
