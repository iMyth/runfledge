<script setup lang="ts">
import { computed, ref } from "vue";
import Markdown from "./Markdown.vue";
import { Segmented as ASegmented } from "ant-design-vue";
import FileDrop from "./FileDrop.vue";
import type { LocalFile } from "./files.ts";
import {
  Button as AButton,
  Input as AInput,
  Textarea as ATextarea,
} from "ant-design-vue";
import { Plus, BookOpen, FileText, Plug, ScrollText } from "@lucide/vue";
import type { Item } from "../shared/spec.ts";
import { t, api, copy } from "./client.ts";
import { ws, busy, perform, kinds, reload, error, message } from "./state.ts";
import Popup from "./Popup.vue";
const view = ref("edit");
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
function edit(value?: Item) {
  removing.value = false;
  view.value = "edit";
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
function read(file: LocalFile) {
  if (!item.value) return;
  item.value.text = file.text;
  view.value = "edit";
  if (!item.value.name)
    item.value.name = file.name
      .replace(/\.(md|markdown|txt)$/i, "")
      .slice(0, 80);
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
          <component
            :is="
              {
                knowledge: BookOpen,
                skill: ScrollText,
                prompt: FileText,
                mcp: Plug,
              }[kind]
            "
          />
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
  <Popup
    v-if="item"
    :title="
      (removing
        ? t('Remove', '移除')
        : item.revision
          ? t('Edit', '编辑')
          : t('New', '新增')) +
      ' · ' +
      kinds[kind]
    "
    @close="
      item = undefined;
      error = '';
    "
  >
    <div class="stack">
      <p v-if="removing">
        {{ item.name }} ·
        {{ t("Attached copies will be kept.", "已绑定的副本仍会保留。") }}
      </p>
      <template v-else>
        <FileDrop :apply="read" />
        <label
          >{{ t("Name", "名称")
          }}<a-input
            v-model:value="item.name"
            :placeholder="t('Resource name', '填写资源名称')"
            :maxlength="80"
            :disabled="busy || !!item.revision"
        /></label>
        <div class="line">
          <label for="resource-text">{{
            kind === "mcp"
              ? t("Tool notes and arguments", "工具说明与参数示例")
              : t("Content", "正文")
          }}</label>
          <a-segmented
            v-model:value="view"
            :options="[
              { label: t('Edit', '编辑'), value: 'edit' },
              { label: t('Preview', '预览'), value: 'preview' },
            ]"
          />
        </div>
        <a-textarea
          v-if="view === 'edit'"
          id="resource-text"
          v-model:value="item.text"
          :rows="8"
          :maxlength="12000"
          :disabled="busy"
          :placeholder="
            t(
              'Import a file above or type here…',
              '导入文件后可在这里编辑，也可以直接输入…',
            )
          "
        />
        <div v-else class="markdown-preview">
          <Markdown v-if="item.text.trim()" :text="item.text" />
          <p v-else>{{ t("Nothing to preview yet", "暂无可预览的内容") }}</p>
        </div>
        <small class="count"
          >{{ item.text.length.toLocaleString() }} / 12,000</small
        >
      </template>
    </div>
    <template #footer
      ><a-button
        autofocus
        :disabled="busy"
        @click="
          item = undefined;
          error = '';
        "
        >{{ t("Cancel", "取消") }}</a-button
      ><a-button
        type="primary"
        :danger="removing"
        :loading="busy"
        :disabled="!item.name.trim() || !item.text.trim()"
        @click="perform(save)"
        >{{
          removing ? t("Confirm removal", "确认移除") : t("Save", "保存")
        }}</a-button
      ></template
    >
  </Popup>
</template>
