<script setup lang="ts">
import { computed, ref, watch, nextTick, type Component } from "vue";
import {
  Search,
  CornerDownLeft,
  Bot,
  SearchX,
  ChevronRight,
} from "@lucide/vue";
import { ws, kinds } from "./state.ts";
import { t } from "./client.ts";
import Popup from "./Popup.vue";
const props = defineProps<{
  links: { id: string; title: string; icon: Component }[];
}>();
const emit = defineEmits<{ close: []; choose: [id: string, query?: string] }>();
const aliases: Record<string, string> = {
  hub: "工作台 workspace home",
  studio: "Agent Studio AI 对话创建 开发",
  agents: "应用开发 agents app development",
  runs: "会话与任务 记录 history conversations tasks",
  skill: "技能 skills",
  knowledge: "知识库 knowledge",
  prompt: "提示词 prompt templates",
  mcp: "MCP tools 工具 服务",
  settings: "设置 模型与连接 models connections settings",
};
const query = ref(""),
  active = ref(0);
const list = ref<HTMLElement>();
const results = computed(() => {
  const terms = query.value.trim().toLowerCase().split(/\s+/);
  const menus = props.links.map((item) => ({
    ...item,
    group: t("Menus", "功能菜单"),
    query: undefined,
  }));
  const apps = ws.value.agents.map((a) => ({
    title: a.spec.name,
    id: "agents",
    icon: Bot,
    group: t("Apps", "应用"),
    query: a.spec.name,
  }));
  const resources = ws.value.library.map((r) => ({
    title: r.name,
    id: r.kind,
    icon: props.links.find((l) => l.id === r.kind)!.icon,
    group: kinds.value[r.kind],
    query: r.name,
  }));
  return [...menus, ...apps, ...resources]
    .filter((row) => {
      const name = (
        row.title +
        " " +
        (row.query ? row.group : aliases[row.id])
      ).toLowerCase();
      return terms.every((term) => name.includes(term));
    })
    .slice(0, 60);
});
watch(query, () => {
  active.value = 0;
  if (list.value) list.value.scrollTop = 0;
});
function move(by: number) {
  const count = results.value.length;
  if (!count) return;
  active.value = (active.value + by + count) % count;
  nextTick(() =>
    list.value
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" }),
  );
}
function select(i: number) {
  const row = results.value[i];
  if (row) emit("choose", row.id, row.query);
}
function keys(e: KeyboardEvent) {
  if (e.isComposing) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    move(e.key === "ArrowDown" ? 1 : -1);
  }
  if (e.key === "Enter") {
    e.preventDefault();
    select(active.value);
  }
}
</script>
<template>
  <Popup
    class="palette"
    :title="t('Search the workspace', '搜索工作区')"
    @close="emit('close')"
  >
    <div class="palette-field">
      <Search /><input
        autofocus
        role="combobox"
        v-model="query"
        autocomplete="off"
        aria-controls="menu-results"
        aria-expanded="true"
        aria-autocomplete="list"
        :aria-activedescendant="results.length ? 'result-' + active : undefined"
        :aria-label="
          t('Find menus, apps and resources', '查找菜单、应用和资源')
        "
        :placeholder="
          t('Find menus, apps and resources…', '搜索菜单、应用和资源…')
        "
        @keydown="keys"
      />
    </div>
    <div
      ref="list"
      class="results"
      role="listbox"
      id="menu-results"
      :aria-label="t('Search results', '搜索结果')"
    >
      <template v-for="(r, i) in results" :key="r.id + '-' + i">
        <small
          v-if="i === 0 || r.group !== results[i - 1].group"
          class="group"
          role="presentation"
          >{{ r.group }}</small
        >
        <div
          role="option"
          :id="'result-' + i"
          :aria-selected="active === i"
          @pointermove="active = i"
          @click="select(i)"
          class="match"
        >
          <component :is="r.icon" /><span>{{ r.title }}</span
          ><CornerDownLeft v-if="active === i" /><ChevronRight v-else /></div
      ></template>
    </div>
    <div v-if="!results.length" class="welcome">
      <SearchX />{{ t("No results found", "没有找到匹配的内容") }}
    </div>
    <template #footer
      ><small><kbd>↑</kbd> <kbd>↓</kbd> {{ t("Navigate", "切换") }}</small
      ><small><kbd>↵</kbd> {{ t("Open", "打开") }}</small
      ><small><kbd>Esc</kbd> {{ t("Close", "关闭") }}</small></template
    >
  </Popup>
</template>
<style>
dialog.palette {
  width: min(620px, 95vw);
  margin-block-start: min(14dvh, 110px);
  max-height: 80dvh;
}
.palette header {
  padding: 14px 18px 0;
  border: 0;
}
.palette h1 {
  font-size: 16px;
}
.palette .modal-body {
  padding: 12px 16px 8px;
  display: flex;
  flex-direction: column;
}
.palette-field {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding-inline: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--canvas);
}
.palette-field:focus-within {
  box-shadow: 0 0 0 3px #0073e61f;
  border-color: var(--primary);
  color: var(--blue);
}
.palette .palette-field input,
.palette .palette-field input:focus-visible {
  height: 42px;
  padding: 0;
  outline: none;
  box-shadow: none;
  border: 0;
  background: none;
  color: var(--fg);
  font-size: 15px;
}
.palette .results {
  overflow: auto;
  margin-top: 8px;
  scrollbar-width: thin;
  max-height: 46dvh;
}
.palette .group {
  display: block;
  font-size: 12px;
  padding: 8px 10px 6px;
}
.palette .match {
  padding: 10px 12px;
  border-radius: 7px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 11px;
}
.palette .match span {
  flex: 1;
}
.palette .match svg:last-child {
  opacity: 0.55;
  width: 14px;
}
.palette .match[aria-selected="true"] {
  color: var(--blue);
  background: var(--tint);
}
.palette footer {
  gap: 16px;
  padding: 10px 18px;
}
.palette kbd {
  background: var(--hover);
  border: 1px solid var(--line);
  padding: 1px 5px;
}
</style>
