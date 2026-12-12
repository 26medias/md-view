import { useLayoutEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Copy, FolderOpen } from "lucide-react";
import type { CloseScope } from "./workspace";

export type TabTarget = {
  path: string;
  x: number;
  y: number;
  tab: HTMLElement;
};

type Props = {
  target: TabTarget;
  tabs: string[];
  close: (scope: CloseScope) => void;
  dismiss: () => void;
  report: (message: string) => void;
};

export function TabMenu({ target, tabs, close, dismiss, report }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const index = tabs.indexOf(target.path);
  useLayoutEffect(() => {
    const menu = ref.current!;
    menu.style.left =
      Math.max(4, Math.min(target.x, innerWidth - menu.offsetWidth - 4)) + "px";
    menu.style.top =
      Math.max(4, Math.min(target.y, innerHeight - menu.offsetHeight - 4)) +
      "px";
    menu.focus({ preventScroll: true });
    function outside(event: Event) {
      if (!menu.contains(event.target as Node)) dismiss();
    }
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", dismiss);
    window.addEventListener("resize", dismiss);
    document.addEventListener("scroll", outside, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("resize", dismiss);
      document.removeEventListener("scroll", outside, true);
    };
  }, [target, dismiss]);

  function finish() {
    dismiss();
    target.tab.focus({ preventScroll: true });
  }

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(target.path);
    } catch {
      report("Couldn’t copy the file path to the clipboard.");
    }
    finish();
  }

  function openDirectory() {
    finish();
    invoke("open_directory", { path: target.path }).catch((error) =>
      report("Couldn’t open the directory. " + String(error)),
    );
  }

  function apply(scope: CloseScope) {
    close(scope);
    finish();
  }

  return (
    <div
      ref={ref}
      className="tab-menu"
      role="menu"
      aria-label="Tab actions"
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          finish();
          return;
        }
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const items = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
        );
        const at = items.findIndex((b) => b === document.activeElement);
        const next =
          e.key === "ArrowDown" ? at + 1 : at <= 0 ? items.length - 1 : at - 1;
        items[next % items.length].focus();
      }}
    >
      <button
        role="menuitem"
        disabled={tabs.length < 2}
        onClick={() => apply("others")}
      >
        Close others
      </button>
      <button
        role="menuitem"
        disabled={index === tabs.length - 1}
        onClick={() => apply("right")}
      >
        Close tabs on the right
      </button>
      <button
        role="menuitem"
        disabled={index === 0}
        onClick={() => apply("left")}
      >
        Close tabs on the left
      </button>
      <hr />
      <button role="menuitem" onClick={copyPath}>
        Copy file path <Copy />
      </button>
      <button role="menuitem" onClick={openDirectory}>
        Open directory <FolderOpen />
      </button>
    </div>
  );
}
