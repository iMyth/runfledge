<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  Button as AButton,
  Segmented as ASegmented,
  Textarea as ATextarea,
} from "ant-design-vue";
import { CloudUpload, CodeXml, Eye, FileText, ListTree } from "@lucide/vue";

import { t } from "./client.ts";
import { busy } from "./state.ts";
import type { LocalFile } from "./files.ts";
import Popup from "./Popup.vue";
import FileDrop from "./FileDrop.vue";
import Markdown from "./Markdown.vue";

const props = defineProps<{
  title: string;
  label: string;
  readOnly?: boolean;
  allowImport?: boolean;
  autofocus?: boolean;
}>();
const text = defineModel<string>({ required: true });
const emit = defineEmits<{ close: []; import: [filename: string] }>();
const viewport = matchMedia("(min-width: 880px)");
const wide = ref(viewport.matches);
function resize() {
  wide.value = viewport.matches;
}
viewport.addEventListener("change", resize);
onUnmounted(() => viewport.removeEventListener("change", resize));

const mode = ref("split");
const view = computed({
  get: () =>
    !wide.value && mode.value === "split"
      ? props.readOnly
        ? "preview"
        : "edit"
      : mode.value,
  set: (value: string) => {
    mode.value = value;
  },
});
const modes = computed(() => [
  {
    label: props.readOnly ? t("Source", "原文") : t("Edit", "编辑"),
    value: "edit",
  },
  ...(wide.value ? [{ label: t("Split", "分栏"), value: "split" }] : []),
  { label: t("Preview", "预览"), value: "preview" },
]);

// Keep typing immediate while coalescing expensive diagram and formula renders.
const rendered = ref(text.value);
watch(text, (text, _, cleanup) => {
  const timer = window.setTimeout(() => {
    rendered.value = text;
  }, 150);
  cleanup(() => window.clearTimeout(timer));
});
const sheets = ref<HTMLElement>();
const reading = ref<HTMLElement>();
// Read only headings that survived Markdown parsing and sanitization.
const outline = shallowRef<HTMLHeadingElement[]>([]);
watch([reading, rendered, view, wide], async () => {
  await nextTick();
  const headings =
    wide.value && view.value === "preview"
      ? reading.value?.querySelectorAll<HTMLHeadingElement>(
          ".markdown > :is(h1,h2,h3)",
        )
      : undefined;
  outline.value = headings && headings.length > 1 ? Array.from(headings) : [];
});
function jump(heading: HTMLHeadingElement) {
  const pane = reading.value;
  if (!pane) return;
  pane.scrollTop +=
    heading.getBoundingClientRect().top - pane.getBoundingClientRect().top - 20;
  pane.focus({ preventScroll: true });
}

function followEditor(event: Event) {
  const input = event.target as HTMLTextAreaElement;
  const pane = reading.value;
  if (!pane || view.value !== "split") return;
  const range = input.scrollHeight - input.clientHeight;
  if (range > 1)
    pane.scrollTop =
      (input.scrollTop / range) * (pane.scrollHeight - pane.clientHeight);
}

async function startDocument() {
  await nextTick();
  const input = sheets.value?.querySelector("textarea");
  if (input) {
    input.setSelectionRange(0, 0);
    input.scrollTop = 0;
  }
  if (reading.value) reading.value.scrollTop = 0;
}
onMounted(startDocument);

const upload = ref<InstanceType<typeof FileDrop>>();
const dragging = ref(false);
const filename = ref("");
function read(file: LocalFile) {
  text.value = file.text;
  filename.value = file.name;
  emit("import", file.name);
  void startDocument();
}
function isFile(event: DragEvent) {
  return event.dataTransfer?.types.includes("Files");
}
function hover(event: DragEvent) {
  if (!isFile(event)) return;
  event.preventDefault();
  dragging.value = !!props.allowImport;
}
function drop(event: DragEvent) {
  dragging.value = false;
  if (!isFile(event)) return;
  event.preventDefault();
  upload.value?.drop(event);
}
</script>
<template>
  <Popup layout="editor" :title="title" @close="emit('close')">
    <template #heading>
      <slot name="heading"
        ><h1>{{ title }}</h1></slot
      >
      <FileDrop v-if="allowImport" ref="upload" compact :apply="read" />
    </template>
    <div
      class="document"
      :class="{ paired: view === 'split' }"
      @dragover="hover"
      @dragleave="dragging = false"
      @drop="drop"
    >
      <div class="document-bar">
        <label v-if="view !== 'preview'" for="resource-text"
          ><CodeXml /> Markdown</label
        >
        <span v-if="view !== 'edit'"
          ><Eye />{{ t("Live preview", "实时预览") }}</span
        >
        <a-segmented
          v-model:value="view"
          :options="modes"
          :aria-label="t('View mode', '视图模式')"
        />
      </div>
      <div class="sheets" ref="sheets">
        <nav
          class="document-outline"
          v-if="outline.length"
          :aria-label="t('Contents', '目录')"
        >
          <h3><ListTree />{{ t("Contents", "目录") }}</h3>
          <button
            v-for="(heading, index) in outline"
            :key="index"
            :class="heading.localName"
            @click="jump(heading)"
          >
            {{ heading.textContent }}
          </button>
        </nav>
        <a-textarea
          v-show="view !== 'preview'"
          id="resource-text"
          @scroll="followEditor"
          v-model:value="text"
          :readonly="readOnly"
          :aria-label="label"
          :maxlength="12000"
          :disabled="busy"
          :autofocus="autofocus"
          :placeholder="
            !allowImport
              ? label
              : t(
                  'Write Markdown here or drop a file…',
                  '在这里输入 Markdown，或拖入文件…',
                )
          "
        />
        <section
          v-show="view !== 'edit'"
          class="reading"
          ref="reading"
          tabindex="0"
          :aria-label="t('Preview', '预览')"
        >
          <Markdown v-if="rendered.trim()" :text="rendered" />
          <div v-else class="blank">
            <FileText />{{
              t("Your preview will appear here", "输入正文后将在这里实时预览")
            }}
          </div>
        </section>
      </div>
      <div v-if="dragging" class="file-overlay">
        <CloudUpload />{{ t("Drop to replace content", "松开鼠标以替换正文") }}
      </div>
    </div>
    <template #footer>
      <small class="quota">{{ text.length.toLocaleString() }} / 12,000</small>
      <small v-if="allowImport" class="file-hint" :title="filename">{{
        filename ||
        t(
          "Drop a Markdown or TXT file into the editor · 48 KB",
          "可拖入 Markdown 或 TXT 文件 · 48 KB",
        )
      }}</small>
      <small v-else-if="readOnly">{{ t("Read only", "只读") }}</small>
      <slot name="actions">
        <a-button class="push" :disabled="busy" @click="emit('close')">{{
          t("Done", "完成")
        }}</a-button>
      </slot>
    </template>
  </Popup>
</template>
<style scoped>
.document {
  --gutter: clamp(18px, 2vw, 40px);
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
}
.document-bar,
.sheets {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
.document.paired .document-bar,
.document.paired .sheets {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.document-bar {
  position: relative;
  align-items: center;
  min-height: 50px;
  background: color-mix(in srgb, var(--card) 58%, var(--canvas));
  border-bottom: 1px solid var(--line);
}
.document-bar > label,
.document-bar > span {
  padding-inline-start: var(--gutter);
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--dim);
  font-size: 13px;
  font-weight: 500;
}
.document-bar .ant-segmented {
  position: absolute;
  right: 18px;
}
.sheets {
  min-height: 0;
  flex: 1;
  grid-template-rows: minmax(0, 1fr);
}
.sheets:has(.document-outline) {
  grid-template-columns: clamp(220px, 19vw, 380px) minmax(0, 1fr);
}
.document-outline {
  overflow: auto;
  scrollbar-width: thin;
  padding: 22px 16px;
  background: color-mix(in srgb, var(--canvas) 65%, var(--card));
  border-inline-end: 1px solid var(--line);
}
.document-outline h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  margin-bottom: 12px;
}
.document-outline button {
  width: 100%;
  display: block;
  text-align: start;
  padding: 8px 10px;
  overflow-wrap: anywhere;
}
.document-outline .h1 {
  color: var(--fg);
  font-weight: 600;
}
.document-outline .h3 {
  padding-inline-start: 24px;
  color: var(--dim);
}
.sheets textarea.ant-input,
.reading {
  min-height: 0;
  height: 100%;
  scrollbar-width: thin;
  overflow: auto;
  overscroll-behavior: contain;
  padding: clamp(18px, 1.6vw, 32px) var(--gutter);
  font-size: clamp(15px, 0.86vw, 17px);
  line-height: 1.85;
}
.sheets textarea.ant-input {
  font-family: ui-monospace, "SFMono-Regular", Consolas, monospace;
  line-height: 1.65;
  tab-size: 2;
  border: none;
  box-shadow: none;
  border-radius: 0;
  resize: none;
  color: var(--text);
  background: color-mix(in srgb, var(--canvas) 65%, var(--card));
}
.paired .reading {
  border-inline-start: 1px solid var(--line);
}
.reading:focus-visible,
.sheets textarea.ant-input:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--blue) 50%, transparent);
  outline-offset: -2px;
}
.document:not(.paired) .reading .markdown {
  margin-inline: auto;
  max-width: 70em;
}
.blank,
.file-overlay {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 14px;
  color: var(--dim);
  font-size: 14px;
}
.blank svg,
.file-overlay svg {
  width: 32px;
  height: 32px;
}
.file-overlay {
  position: absolute;
  inset: 0;
  color: var(--blue);
  background: color-mix(in srgb, var(--tint) 94%, transparent);
  border: 2px dashed var(--blue);
  pointer-events: none;
}
.quota {
  font-variant-numeric: tabular-nums;
}
.file-hint {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border-inline-start: 1px solid var(--line);
  padding-inline-start: 16px;
  margin-inline-start: 4px;
  max-width: 48%;
}
@media (max-width: 760px) {
  .file-hint {
    display: none;
  }
  .document-bar .ant-segmented {
    right: 12px;
  }
  .reading :deep(.md-table :is(th, td)) {
    min-width: 5em;
    padding-inline: 8px;
  }
  .sheets textarea.ant-input {
    font-size: 16px;
  }
}
</style>
