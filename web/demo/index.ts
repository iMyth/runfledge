import { execute, warmup } from "./execute.ts";
import { seed, workspace, type Data, type Goal } from "./workspace.ts";
const key = "runfledge.pages.v1";
type Session = ReturnType<typeof workspace>;

// Re-read under the same lock for each mutation, including test batches.
// A failed transform or full storage must never overwrite another tab's work.
async function transact<T>(
  zh: boolean,
  write: boolean,
  work: (s: Session) => T | Promise<T>,
): Promise<T> {
  const perform = async () => {
    const saved = localStorage.getItem(key);
    const db: Data = saved ? JSON.parse(saved) : seed(zh);
    const result = await work(workspace(db, zh, execute));
    if (write || !saved) {
      try {
        localStorage.setItem(key, JSON.stringify(db));
      } catch {
        throw Error(
          zh
            ? "浏览器存储空间不足，请先导出应用再重置体验。"
            : "Browser storage full. Export your agents before resetting the demo.",
        );
      }
    }
    return result;
  };
  return navigator.locks ? navigator.locks.request(key, perform) : perform();
}
export async function request<T>(
  path: string,
  body: unknown,
  method: string,
  zh: boolean,
): Promise<T> {
  if (path === "session") {
    warmup();
    return { loggedIn: true, setup: false } as T;
  }
  if (path === "logout") {
    const reset = () => localStorage.removeItem(key);
    if (navigator.locks) await navigator.locks.request(key, reset);
    else reset();
    return {} as T;
  }
  const payload =
    body === undefined ? undefined : JSON.parse(JSON.stringify(body));
  return (await transact(zh, method !== "GET", (s) =>
    s.request(path, payload, method),
  )) as T;
}
export async function compose(
  body: object,
  zh: boolean,
  progress: (text: string, building: boolean) => void,
) {
  const project = await transact(zh, true, (s) =>
    s.studio(JSON.parse(JSON.stringify(body)) as Goal),
  );
  const reply = project.turns.at(-1)!.reply;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (let i = 8; i < reply.length; i += 8) {
      progress(reply.slice(0, i), false);
      await new Promise((resolve) => setTimeout(resolve, 24));
    }
  }
  return project;
}
