import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import GithubSlugger from "github-slugger";
import { invoke } from "@tauri-apps/api/core";

const md = new MarkdownIt({
  html: true,
  linkify: true,
  highlight(code, lang) {
    return lang && hljs.getLanguage(lang)
      ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
      : "";
  },
});
export type Heading = { level: number; text: string; slug: string };

export function renderMarkdown(text: string) {
  const fragment = DOMPurify.sanitize(md.render(text.replace(/^\uFEFF/, "")), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS:
      "h1 h2 h3 h4 h5 h6 p div span ul ol li dl dt dd a img pre code kbd em i b strong del s ins mark small sub sup table thead tbody tfoot th tr td caption hr br blockquote details summary abbr time cite q samp var figure figcaption".split(
        " ",
      ),
    ALLOWED_ATTR:
      "href title src alt width height align colspan rowspan start open class".split(
        " ",
      ),
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  if (!fragment) throw Error("Unable to render Markdown");
  // Keep document classes out of the application UI's CSS namespace.
  for (const el of fragment.querySelectorAll("[class]")) {
    for (const cls of [...el.classList]) {
      if (!/^(?:hljs-|language-)/.test(cls)) el.classList.remove(cls);
    }
  }
  const slugger = new GithubSlugger();
  const headings = Array.from(
    fragment.querySelectorAll("h1,h2,h3,h4,h5,h6"),
    (h) => {
      const text = h.textContent?.trim() ?? "";
      const slug = slugger.slug(text);
      h.setAttribute("data-slug", slug);
      return { text, level: Number(h.tagName[1]), slug };
    },
  );
  for (const li of fragment.querySelectorAll("li")) {
    const node = (
      li.firstElementChild?.tagName === "P" ? li.firstElementChild : li
    ).firstChild;
    if (node?.nodeType !== Node.TEXT_NODE) continue;
    const task = node.textContent?.match(/^\[([ xX])\]\s+/);
    if (!task) continue;
    li.classList.add("task");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = true;
    box.checked = task[1] !== " ";
    node.textContent = node.textContent!.slice(task[0].length);
    node.before(box);
  }
  for (const table of fragment.querySelectorAll("table")) {
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    table.replaceWith(wrap);
    wrap.append(table);
  }
  return { fragment, headings };
}

let mermaidPromise: ReturnType<typeof loadMermaid> | undefined;
async function loadMermaid() {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    htmlLabels: false,
    themeVariables: {
      fontFamily: "sans-serif",
      primaryColor: "#e2f3ec",
      primaryTextColor: "#173a34",
      primaryBorderColor: "#358574",
      lineColor: "#45645b",
      secondaryColor: "#fff0d4",
      tertiaryColor: "#ecf4ff",
    },
  });
  return mermaid;
}
async function loadGraphviz() {
  return (await import("@viz-js/viz")).instance();
}
let graphviz: ReturnType<typeof loadGraphviz> | undefined;

async function diagram(code: HTMLElement) {
  const pre = code.parentElement!;
  const source = code.textContent ?? "";
  const mermaid = code.classList.contains("language-mermaid");
  const label = mermaid ? "Mermaid" : "Graphviz";
  try {
    const svg = mermaid
      ? (
          await (
            await (mermaidPromise ??= loadMermaid())
          ).render("m" + crypto.randomUUID().replaceAll("-", ""), source)
        ).svg
      : (await (graphviz ??= loadGraphviz())).renderString(source, {
          format: "svg",
        });
    // Keep generated SVG isolated from the reader's DOM and IPC bridge.
    const img = new Image();
    img.alt = label + " diagram";
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const button = document.createElement("button");
    button.className = "diagram";
    button.title = "Enlarge diagram";
    button.append(img);
    pre.replaceWith(button);
  } catch (error) {
    const notice = document.createElement("small");
    notice.className = "warning";
    notice.textContent =
      "Could not render " + label + " diagram. Showing source.";
    notice.title = String(error);
    pre.before(notice);
  }
}
export async function loadMedia(fragment: DocumentFragment, path: string) {
  const images = Array.from(fragment.querySelectorAll("img"), async (img) => {
    const src = img.getAttribute("src") ?? "";
    if (/^(https:|data:image\/)/i.test(src)) return;
    img.removeAttribute("src");
    try {
      if (!src || /^(?:[a-z]+:|\/\/)/i.test(src))
        throw Error("Unsupported image URL");
      const source = decodeURIComponent(src.split(/[?#]/)[0]);
      img.src = await invoke<string>("read_image", { document: path, source });
      await img.decode();
    } catch (error) {
      img.title = src + " · " + String(error);
      img.alt ||= src;
    }
  });
  const diagrams = Array.from(
    fragment.querySelectorAll<HTMLElement>(
      "pre > code:is(.language-mermaid,.language-dot,.language-graphviz)",
    ),
    diagram,
  );
  await Promise.all([...images, ...diagrams]);
}
