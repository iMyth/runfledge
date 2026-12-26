import { ref } from "vue";
import type { Run } from "../shared/spec.ts";
export const zh = ref(
  (localStorage.getItem("lang") || navigator.language).startsWith("zh"),
);
export const t = (en: string, cn: string) => (zh.value ? cn : en);
export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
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
