<script setup lang="ts">
import { computed, ref } from "vue";
import MarkdownEditor from "./MarkdownEditor.vue";
import { Button as AButton, Input as AInput } from "ant-design-vue";
import { Plus, BookOpen, FileText, Plug, ScrollText } from "@lucide/vue";
import type { Item } from "../shared/spec.ts";
import { t, api, copy } from "./client.ts";
import { ws, busy, perform, kinds, reload, error, message } from "./state.ts";
import Popup from "./Popup.vue";
const icons = {
  knowledge: BookOpen,
  skill: ScrollText,
  prompt: FileText,
  mcp: Plug,
};
const props = defineProps<{ kind: Item["kind"]; filter: string }>();
const item = ref<Item>(),
  removing = ref(false);
const items = computed(() =>
  ws.value.library.filter(
    (r) =>
      r.kind === props.kind &&
      (r.name + " " + r.text)
        .toLowerCase()
        .includes(props.filter.toLowerCase()),
  ),
);

const title = computed(
  () =>
    (item.value?.revision ? t("Edit", "编辑") : t("New", "新增")) +
    " · " +
    kinds.value[props.kind],
);
function nameFromFile(filename: string) {
  if (item.value && !item.value.name)
    item.value.name = filename
      .replace(/\.(md|markdown|txt)$/i, "")
      .slice(0, 80);
}
function edit(value?: Item) {
  removing.value = false;
  item.value = value
    ? copy(value)
    : { kind: props.kind, name: "", text: "", revision: 0 };
}
async function save() {
  await api(removing.value ? "library/remove" : "library", item.value);
  item.value = undefined;
  await reload();
  message.value = t(
    "Library updated. Existing agent copies stay unchanged.",
    "资源库已更新，已绑定的副本不受影响。",
  );
}
function close() {
  item.value = undefined;
  error.value = "";
}
</script>
<template>
  <div class="line section">
    <h2>
      {{ kinds[kind] }} <small>· {{ items.length }}</small>
    </h2>
    <a-button type="primary" @click="edit()"
      ><Plus />{{ t("New resource", "新建资源") }}</a-button
    >
  </div>
  <div v-if="kind === 'mcp'" class="surface stack">
    <strong>{{ t("Callable tools", "已获准工具") }}</strong>
    <div class="flow">
      <span v-for="name of ws.tools" :key="name" class="tag green">{{
        name
      }}</span>
      <span v-if="!ws.tools.length">{{ t("None connected", "暂未连接") }}</span>
    </div>
    <p>
      {{
        t(
          "Notes describe tools only. Set MCP_URL, MCP_TOOLS and optional MCP_TOKEN on the server. Do not paste secrets here.",
          "此处只管理工具说明和参数示例。实际连接由服务端 MCP_URL、MCP_TOOLS 和可选的 MCP_TOKEN 配置。请勿在此填写密钥。",
        )
      }}
    </p>
  </div>
  <div class="cards">
    <article v-for="r in items" :key="r.name" class="card">
      <div class="line">
        <div class="symbol">
          <component :is="icons[kind]" />
        </div>
        <span class="tag">r{{ r.revision }}</span>
      </div>
      <h3>{{ r.name }}</h3>
      <p class="clamp">{{ r.text }}</p>
      <div class="card-actions">
        <a-button @click="edit(r)">{{ t("Edit", "编辑") }}</a-button><a-button
          danger
          @click="
            edit(r);
            removing = true;
          "
          >{{ t("Remove", "移除") }}</a-button
        >
      </div>
    </article>
  </div>
  <p class="empty" v-if="!items.length">
    {{
      t(
        "No matching resources. Create one manually or import Markdown.",
        "暂无匹配资源，可新建资源或导入 Markdown。",
      )
    }}
  </p>
  <MarkdownEditor
    v-if="item && !removing"
    v-model="item.text"
    :title="title"
    :label="
      kind === 'mcp'
        ? t('Tool notes and arguments', '工具说明与参数示例')
        : t('Content', '正文')
    "
    :autofocus="!!item.revision"
    allow-import
    @import="nameFromFile"
    @close="close"
  >
    <template #heading>
      <div class="document-name">
        <component :is="icons[kind]" />
        <h1>{{ title }}</h1>
        <template v-if="item.revision">
          <strong :title="item.name">{{ item.name }}</strong>
          <span class="tag">r{{ item.revision }}</span>
        </template>
        <a-input
          v-else
          v-model:value="item.name"
          autofocus
          :aria-label="t('Name', '名称')"
          :placeholder="t('Resource name', '填写资源名称')"
          :maxlength="80"
          :disabled="busy"
        />
      </div>
    </template>
    <template #actions>
      <a-button class="push" :disabled="busy" @click="close()">{{
        t("Cancel", "取消")
      }}</a-button>
      <a-button
        type="primary"
        :loading="busy"
        :disabled="!item.name.trim() || !item.text.trim()"
        @click="perform(save)"
        >{{ t("Save", "保存") }}</a-button
      >
    </template>
  </MarkdownEditor>
  <Popup
    v-else-if="item"
    :title="t('Remove', '移除') + ' · ' + kinds[kind]"
    @close="close"
  >
    <p>
      {{ item.name }} ·
      {{ t("Attached copies will be kept.", "已绑定的副本仍会保留。") }}
    </p>
    <template #footer
      ><a-button autofocus :disabled="busy" @click="close">{{
        t("Cancel", "取消")
      }}</a-button
      ><a-button type="primary" danger :loading="busy" @click="perform(save)">{{
        t("Confirm removal", "确认移除")
      }}</a-button></template
    >
  </Popup>
</template>

<style scoped>
.document-name {
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1;
  gap: 12px;
}
.document-name > svg {
  color: var(--blue);
  width: 21px;
  height: 21px;
}
.document-name h1,
.document-name .tag {
  flex: none;
}
.document-name strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 400;
  border-inline-start: 1px solid var(--line);
  padding-inline-start: 16px;
  margin-inline-start: 4px;
}
.document-name .ant-input {
  min-width: 0;
  max-width: 34em;
}
@media (max-width: 760px) {
  .document-name {
    gap: 6px;
  }
  .document-name h1,
  .document-name .tag {
    display: none;
  }
  .document-name strong {
    border: 0;
    padding: 0;
    font-weight: 600;
  }
}
</style>
