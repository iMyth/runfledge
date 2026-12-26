import { ref, computed, onUnmounted, nextTick } from "vue";
import type { Workspace, Item, Agent, Run } from "../shared/spec.ts";
import { api, t, running } from "./client.ts";
export const ws = ref<Workspace>({
  agents: [],
  library: [],
  model: null,
  tools: [],
  projects: [],
});
export const records = ref<Run[]>([]);
export const modals = ref(0);
export const busy = ref(false),
  error = ref(""),
  message = ref("");
export async function perform(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    await fn();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
export async function reload() {
  const [workspace, runs] = await Promise.all([
    api<Workspace>("workspace"),
    api<Run[]>("runs"),
  ]);
  ws.value = workspace;
  records.value = runs;
}
export const kinds = computed(() => ({
  knowledge: t("Knowledge", "知识库"),
  skill: "Skills",
  prompt: t("Prompt templates", "Prompt 模板"),
  mcp: t("MCP tools", "MCP 服务"),
}));
export const when = (date: string) => new Date(date).toLocaleString();
export type Open = {
  agent?: Agent;
  project?: string;
  tab?: string;
  manual?: boolean;
};
export const keyOf = (v: Pick<Item, "name" | "kind">) => v.kind + "/" + v.name;
export function useThread() {
  const thread = ref<HTMLElement>();
  async function scroll(force = false) {
    const el = thread.value;
    if (
      !el ||
      (!force && el.scrollHeight - el.scrollTop - el.clientHeight > 64)
    )
      return;
    await nextTick();
    el.scrollTop = el.scrollHeight;
  }
  return { thread, scroll };
}
export function useRuns() {
  const rows = ref<Run[]>([]);
  const streams = new Map<string, EventSource>();
  let epoch = 0;
  function clear() {
    epoch++;
    streams.forEach((s) => s.close());
    streams.clear();
    rows.value = [];
  }
  function track(id: string) {
    if (streams.has(id)) return;
    const channel = new EventSource("/api/runs/" + id + "/events");
    streams.set(id, channel);
    channel.onmessage = (e) => {
      if (streams.get(id) !== channel) return;
      const next = JSON.parse(e.data) as Run;
      rows.value = rows.value.map((row) => (row.id === id ? next : row));
      if (!running(next)) {
        channel.close();
        streams.delete(id);
      }
    };
    channel.onerror = () => {
      if (
        channel.readyState === EventSource.CLOSED &&
        streams.get(id) === channel
      ) {
        streams.delete(id);
        error.value = t(
          "Stream interrupted. Reopen history.",
          "订阅中断，请重新打开运行记录。",
        );
      }
    };
  }
  function replace(runs: Run[]) {
    clear();
    rows.value = runs;
    runs.filter(running).forEach((r) => track(r.id));
  }
  async function enqueue(agent: Agent, body: object) {
    const stamp = epoch;
    const { ids } = await api<{ ids: string[] }>(
      "agents/" + agent.id + "/runs",
      { ...body, revision: agent.revision },
    );
    const values = await Promise.all(ids.map((id) => api<Run>("runs/" + id)));
    if (stamp !== epoch) return;
    rows.value.push(...values);
    values.filter(running).forEach((r) => track(r.id));
  }
  onUnmounted(clear);
  return {
    rows,
    enqueue,
    replace,
    pending: computed(() => rows.value.some(running)),
  };
}
