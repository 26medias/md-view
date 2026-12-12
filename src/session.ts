import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { restore, panes, type Workspace } from "./workspace";

export type Session = {
  workspace: Workspace;
  dark: boolean;
  outline: boolean;
  zoom: number;
};
export const positions = new Map<string, number>();
const appWindow = getCurrentWindow();
export async function initialSession(): Promise<Session> {
  const saved = await invoke<
    (Partial<Session> & { scroll?: Record<string, number> }) | null
  >("load_session");
  for (const [path, y] of Object.entries(saved?.scroll ?? {}))
    if (Number.isFinite(y)) positions.set(path, y);
  return {
    workspace: restore(saved?.workspace),
    dark: saved?.dark ?? matchMedia("(prefers-color-scheme: dark)").matches,
    zoom: Math.min(180, Math.max(70, Number(saved?.zoom) || 100)),
    outline: saved?.outline === true,
  };
}

let writes = Promise.resolve();
export function persist(session: Session, error: (msg: string) => void) {
  const paths = panes(session.workspace.root).flatMap((p) => p.tabs);
  const scroll = Object.fromEntries(
    paths.map((path) => [path, positions.get(path) ?? 0]),
  );
  writes = writes
    .then(() =>
      invoke<void>("save_session", { session: { ...session, scroll } }),
    )
    .catch((e) => error("Could not save workspace. " + String(e)));
  return writes;
}
export async function resolve(paths: string[], relativeTo?: string) {
  return invoke<string[]>("resolve_files", { paths, relativeTo });
}
export async function pick() {
  const files = await open({
    multiple: true,
    filters: [
      {
        name: "Markdown",
        extensions: ["md", "markdown", "mdown", "mkd", "mdx", "MD"],
      },
    ],
  });
  return files ? resolve(files) : [];
}
export async function connect(
  receive: (files: string[]) => void,
  close: () => Promise<void>,
) {
  const drain = async () => receive(await invoke<string[]>("take_files"));
  await listen("files-ready", drain);
  await appWindow.onDragDropEvent(async ({ payload }) => {
    if (payload.type === "drop") receive(await resolve(payload.paths));
  });
  await appWindow.onCloseRequested(async (event) => {
    event.preventDefault();
    await close();
    await appWindow.destroy();
  });
  await drain();
}
