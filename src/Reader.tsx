import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowUp, ArrowDown, X, FileWarning, RotateCw } from "lucide-react";
import { renderMarkdown, loadMedia, type Heading } from "./markdown";
import { positions } from "./session";

type Props = {
  path: string;
  focused: boolean;
  reload: number;
  find: boolean;
  onHeadings: (items: Heading[]) => void;
  onLink: (href: string) => void;
  onRetry: () => void;
  onError: (msg: string) => void;
  onDismiss: () => void;
  anchor?: { path: string; slug: string };
};

function jump(article: HTMLElement, slug: string) {
  for (const h of article.querySelectorAll<HTMLElement>("[data-slug]")) {
    if (h.dataset.slug === slug) {
      h.scrollIntoView({ block: "start" });
      break;
    }
  }
}

export function Reader({
  path,
  focused,
  reload,
  find,
  onHeadings,
  onLink,
  onRetry,
  onError,
  onDismiss,
  anchor,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const [error, setError] = useState("");
  const [items, setItems] = useState<Heading[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [image, setImage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (focused && !find) scroller.current?.focus({ preventScroll: true });
  }, [focused, find]);
  useLayoutEffect(() => {
    const el = article.current!,
      page = scroller.current!;
    let stopped = false;
    const top = positions.get(path) ?? 0;
    setError("");
    setLoaded(false);
    setItems([]);
    el.replaceChildren();
    invoke<string>("read_document", { path })
      .then(async (text) => {
        if (stopped) return;
        const { fragment, headings } = renderMarkdown(text);
        const media = loadMedia(fragment, path);
        el.replaceChildren(fragment);
        setItems(headings);
        setLoaded(true);
        page.scrollTop = top;
        const start = page.scrollTop;
        await media;
        if (!stopped && page.scrollTop === start) page.scrollTop = top;
      })
      .catch((e) => {
        if (!stopped) setError(String(e));
      });
    return () => {
      stopped = true;
      positions.set(path, page.scrollTop);
    };
  }, [path, reload]);
  useEffect(() => {
    if (focused) onHeadings(items);
  }, [items, focused, onHeadings]);
  useEffect(() => {
    if (loaded && anchor?.path === path) jump(article.current!, anchor.slug);
  }, [anchor, loaded, path]);

  return (
    <div className="reader">
      {find && loaded && <Find article={article.current!} close={onDismiss} />}
      <div
        className="scroll"
        ref={scroller}
        tabIndex={0}
        onScroll={(e) => positions.set(path, e.currentTarget.scrollTop)}
      >
        {error ? (
          <div className="empty">
            <FileWarning size={34} />
            <h2>Couldn’t open this file</h2>
            <p>{path}</p>
            <p>{error}</p>
            <button className="primary" onClick={onRetry}>
              <RotateCw />
              Try again
            </button>
          </div>
        ) : (
          !loaded && <div className="loading">Opening…</div>
        )}
        <article
          ref={article}
          onClick={(e) => {
            const el = e.target as HTMLElement;
            const img = el.closest<HTMLImageElement>(".diagram img");
            if (img) {
              setImage(img.src);
              dialog.current?.showModal();
              return;
            }
            const link = el.closest("a");
            if (!link) return;
            e.preventDefault();
            const href = link.getAttribute("href");
            if (!href) return;
            if (/^(https?:|mailto:)/i.test(href)) {
              openUrl(href).catch((e) => onError(String(e)));
              return;
            }
            if (href.startsWith("#")) {
              try {
                jump(article.current!, decodeURIComponent(href.slice(1)));
              } catch {
                onError("Invalid heading link");
              }
            } else onLink(href);
          }}
          onAuxClick={(e) => e.preventDefault()}
        />
      </div>
      <dialog
        ref={dialog}
        onClick={() => dialog.current?.close()}
        onClose={() => setImage("")}
      >
        {image && <img src={image} alt="Enlarged diagram" />}
        <button title="Close diagram">
          <X />
        </button>
      </dialog>
    </div>
  );
}

function Find({ article, close }: { article: HTMLElement; close: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [matches, setMatches] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const hits: HTMLElement[] = [];
    if (query) {
      const search = new RegExp(RegExp.escape(query), "gi");
      const walk = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walk.nextNode()) nodes.push(walk.currentNode as Text);
      for (const node of nodes) {
        const text = node.data;
        let end = 0;
        const result = new DocumentFragment();
        for (const match of text.matchAll(search)) {
          const mark = document.createElement("mark");
          mark.textContent = match[0];
          hits.push(mark);
          result.append(text.slice(end, match.index), mark);
          end = match.index + match[0].length;
        }
        if (end) {
          result.append(text.slice(end));
          node.replaceWith(result);
        }
      }
    }
    setMatches(hits);
    setIndex(0);
    return () => {
      for (const mark of hits) mark.replaceWith(mark.textContent ?? "");
      article.normalize();
    };
  }, [query, article]);
  useEffect(() => {
    const mark = matches[index];
    mark?.classList.add("selected");
    mark?.scrollIntoView({ block: "center" });
    return () => mark?.classList.remove("selected");
  }, [index, matches]);
  const next = (step: number) =>
    setIndex((i) =>
      matches.length ? (i + step + matches.length) % matches.length : 0,
    );
  return (
    <div className="find">
      <input
        autoFocus
        placeholder="Find in document"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") next(e.shiftKey ? -1 : 1);
          if (e.key === "Escape") close();
        }}
      />
      <small>
        {matches.length ? index + 1 : 0} / {matches.length}
      </small>
      <button onClick={() => next(-1)} title="Previous match">
        <ArrowUp />
      </button>
      <button onClick={() => next(1)} title="Next match">
        <ArrowDown />
      </button>
      <button onClick={close} title="Close search">
        <X />
      </button>
    </div>
  );
}
