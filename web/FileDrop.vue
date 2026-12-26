<script setup lang="ts">
import { ref } from "vue";
import {
  CloudUpload,
  FileText,
  FileJson,
  CheckCircle2,
  RefreshCw,
} from "@lucide/vue";
import { readFile, type LocalFile } from "./files.ts";
import { busy, perform } from "./state.ts";
import { t } from "./client.ts";
const props = defineProps<{
  json?: boolean;
  compact?: boolean;
  apply: (file: LocalFile) => void | Promise<void>;
}>();
const picker = ref<HTMLInputElement>(),
  dragging = ref(false),
  loaded = ref<LocalFile>();
async function choose(files: FileList | null) {
  const file = await readFile(files, props.json);
  await props.apply(file);
  loaded.value = file;
}
function pick() {
  const input = picker.value!;
  if (input.files?.length) perform(() => choose(input.files));
  input.value = "";
}
function drop(e: DragEvent) {
  dragging.value = false;
  const files = e.dataTransfer?.files;
  if (files?.length) perform(() => choose(files));
}
defineExpose({ drop });
</script>
<template>
  <div class="file-zone">
    <input
      hidden
      type="file"
      ref="picker"
      :disabled="busy"
      :aria-label="t('Choose a file', '选择文件')"
      :accept="json ? '.json' : '.md,.markdown,.txt'"
      @change="pick"
    />
    <button
      type="button"
      class="drop"
      :class="{ dragging, compact, loaded: !!loaded && !compact }"
      :title="
        compact
          ? loaded?.name ||
            t(
              'Drop a Markdown or TXT file anywhere in the editor',
              '可将 Markdown 或 TXT 文件拖入编辑区',
            )
          : undefined
      "
      :disabled="busy"
      @click="picker?.click()"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.stop.prevent="drop"
    >
      <template v-if="compact"
        ><CloudUpload />{{ t("Import file", "导入文件") }}</template
      >
      <template v-else-if="loaded"
        ><span class="file-icon"
          ><FileJson v-if="json" /><FileText v-else /></span
        ><span class="file-info"
          ><strong>{{ loaded.name }}</strong
          ><small
            ><CheckCircle2 /> {{ t("Read locally", "已在本地读取") }} ·
            {{ loaded.size }}</small
          ></span
        >
        <span class="pick"
          ><RefreshCw />{{ t("Replace", "更换") }}</span
        ></template
      >
      <template v-else>
        <span class="upload-art"><CloudUpload /></span>
        <span class="drop-title" v-if="dragging">{{
          t("Drop to load file", "松开鼠标以读取文件")
        }}</span>
        <span class="drop-title" v-else
          >{{ t("Drop a file here or ", "拖拽文件到此处，或")
          }}<span class="pick">{{ t("browse", "选择文件") }}</span></span
        >
        <small>{{
          json
            ? "JSON · 1 MB"
            : t(
                "Markdown or TXT · 48 KB · 12,000 characters",
                "Markdown 或 TXT · 48 KB · 12,000 字",
              )
        }}</small>
      </template>
    </button>
  </div>
</template>
<style scoped>
button.drop {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 22px 14px 19px;
  min-height: 138px;
  background: color-mix(in srgb, var(--primary) 3%, var(--card));
  border: 1px dashed color-mix(in srgb, var(--blue) 40%, var(--line));
  border-radius: 10px;
  color: var(--fg);
}
button.drop:not(:disabled):is(:hover, .dragging, :focus-visible) {
  border-color: var(--blue);
  background: color-mix(in srgb, var(--primary) 9%, var(--card));
}
button.drop.dragging {
  border-style: solid;
}
.drop > * {
  pointer-events: none;
}
.upload-art,
.file-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  background: var(--tint);
  color: var(--blue);
  border-radius: 12px;
}
.upload-art {
  margin: 0 0 6px;
  position: relative;
  box-shadow: 0 0 0 5px color-mix(in srgb, var(--blue) 5%, transparent);
  border: 1px solid color-mix(in srgb, var(--blue) 23%, transparent);
}
.upload-art svg.lucide,
.file-icon svg.lucide {
  width: 24px;
  height: 24px;
  stroke-width: 1.7;
}
.drop small {
  font-size: 12px;
  line-height: 1.6;
}
.pick,
.file-info small {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pick {
  color: var(--blue);
  font-weight: 500;
  white-space: nowrap;
}
.drop.compact {
  flex-direction: row;
  padding: 5px 11px;
  min-height: 34px;
  border-radius: 6px;
  color: var(--blue);
  white-space: nowrap;
}
.drop.loaded {
  flex-direction: row;
  text-align: start;
  min-height: 0;
  gap: 12px;
  border-style: solid;
  padding: 12px 15px;
}
.file-info {
  display: grid;
  min-width: 0;
  flex: 1;
}
.file-info small svg {
  color: var(--green);
  width: 14px;
}
.file-info strong {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-weight: 500;
}
@media (prefers-reduced-motion: no-preference) {
  .upload-art {
    transition: transform 0.22s;
  }
  .drop:is(:hover, .dragging) .upload-art {
    transform: translateY(-3px);
  }
}
</style>
