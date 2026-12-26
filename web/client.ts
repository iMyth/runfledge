import { ref } from "vue";
import type { Run, StudioFrame, Project } from "../shared/spec.ts";
export const demo = import.meta.env.MODE === "demo";
export const zh = ref(
  (localStorage.getItem("lang") || navigator.language).startsWith("zh"),
);
export const t = (en: string, cn: string) => (zh.value ? cn : en);
export function showInput(value: string) {
  if (value === "") return t("Empty input", "空输入");
  if (!value.trim())
    return t("Whitespace only", "仅空白字符") + " × " + value.length;
  return value.trim() === value ? value : JSON.stringify(value);
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  if (import.meta.env.MODE === "demo")
    return (await import("./demo/index.ts")).request<T>(
      path,
      body,
      method,
      zh.value,
    );
  const response = await fetch("/api/" + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: body
      ? { "content-type": "application/json", "x-runfledge": "1" }
      : {},
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
// POST keeps the prompt out of URLs and carries the same request header as other writes.
export async function streamStudio(
  body: object,
  progress: (reply: string, composing: boolean) => void,
): Promise<Project> {
  if (import.meta.env.MODE === "demo")
    return (await import("./demo/index.ts")).compose(body, zh.value, progress);
  const res = await fetch("/api/studio", {
    method: "POST",
    headers: {
      accept: "text/event-stream",
      "content-type": "application/json",
      "x-runfledge": "1",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error((await res.json()).error);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const events = buffer.split("\n\n");
      buffer = events.pop()!;
      for (const event of events) {
        if (!event.startsWith("data:")) continue;
        const frame: StudioFrame = JSON.parse(event.slice(5));
        if ("error" in frame) throw Error(frame.error);
        if ("project" in frame) return frame.project;
        progress(frame.reply, frame.composing);
      }
    }
    throw Error(
      t(
        "Stream interrupted. Check recent tasks before resending.",
        "连接中断，请先查看最近任务，确认后再发送。",
      ),
    );
  } finally {
    reader.releaseLock();
  }
}
export const running = (run: Run) => ["queued", "running"].includes(run.status);
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export function download(value: unknown) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  link.download = "agent.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
