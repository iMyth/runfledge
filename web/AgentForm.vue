<script setup lang="ts">
import type { Spec } from "../shared/spec.ts";
import { computed, ref } from "vue";
import { Eye, Maximize2 } from "@lucide/vue";
import MarkdownEditor from "./MarkdownEditor.vue";
import {
  Select as ASelect,
  Input as AInput,
  Textarea as ATextarea,
} from "ant-design-vue";
import { busy } from "./state.ts";
import { demo, t } from "./client.ts";
import { ws, kinds, keyOf } from "./state.ts";
const spec = defineModel<Spec>({ required: true });
defineProps<{ locked: boolean }>();
const instructionsOpen = ref(false);
const attachment = ref<{ name: string; text: string }>();
const tool = computed({
  get: () => spec.value.tool || "",
  set: (v: string) => (spec.value.tool = v || null),
});
const tools = computed(() => [
  { label: t("No tool", "不使用工具"), value: "" },
  ...ws.value.tools.map((value) => ({ label: value, value })),
  ...(spec.value.tool && !ws.value.tools.includes(spec.value.tool)
    ? [
        {
          label: spec.value.tool + t(" · unavailable", " · 不可用"),
          value: spec.value.tool,
          disabled: true,
        },
      ]
    : []),
]);
</script>
<template>
  <div class="config-grid" :class="{ model: spec.mode === 'model' }">
    <section class="surface stack">
      <h3>{{ t("General", "基本信息") }}</h3>
      <label
        >{{ t("Name", "名称")
        }}<a-input v-model:value="spec.name" :disabled="locked" :maxlength="80"
      /></label>
      <label
        >{{ t("Description", "描述")
        }}<a-textarea
          :rows="3"
          v-model:value="spec.description"
          :disabled="locked"
          :maxlength="240"
      /></label>
    </section>
    <section class="surface stack">
      <h3>{{ t("Runtime", "运行设置") }}</h3>
      <div class="field">
        <label for="engine">{{ t("Execution", "执行方式") }}</label>
        <a-select
          id="engine"
          v-model:value="spec.mode"
          :disabled="locked"
          :options="[
            { value: 'local', label: 'TypeScript · QuickJS' },
            {
              value: 'model',
              disabled: demo,
              label:
                'TypeScript → ' +
                (ws.model || t('Model not configured', '未配置模型')),
            },
          ]"
        />
      </div>

      <div class="field">
        <label for="mcp-tool">{{ t("MCP tool", "MCP 工具") }}</label>
        <a-select
          id="mcp-tool"
          v-model:value="tool"
          :disabled="demo || locked || busy"
          :options="tools"
          show-search
          option-filter-prop="label"
        />
      </div>
    </section>
    <template v-if="spec.mode === 'model'">
      <section class="surface stack instructions">
        <div class="line">
          <h3>
            <label for="instructions">{{
              t("Instructions", "运行指令")
            }}</label>
          </h3>
          <div class="flow">
            <small
              >{{ spec.instructions.length.toLocaleString() }} / 12,000</small
            >
            <button
              class="icon"
              :disabled="locked"
              :title="t('Expand instructions', '展开运行指令')"
              :aria-label="t('Expand instructions', '展开运行指令')"
              @click="instructionsOpen = true"
            >
              <Maximize2 />
            </button>
          </div>
        </div>
        <a-textarea
          id="instructions"
          v-model:value="spec.instructions"
          :disabled="locked"
          :rows="12"
          :maxlength="12000"
        />
      </section>
      <section class="surface stack">
        <h3>{{ t("Bound resources", "已绑定资源") }}</h3>
        <div class="line binding" v-for="(s, i) in spec.skills" :key="s.name">
          <button class="open-copy" @click="attachment = s">
            <Eye />Skill · {{ s.name }}
          </button>
          <button class="link" @click="spec.skills.splice(i, 1)">
            {{ t("Detach", "解除绑定") }}
          </button>
        </div>
        <div
          class="line binding"
          v-for="(s, i) in spec.context"
          :key="keyOf(s)"
        >
          <button class="open-copy" @click="attachment = s">
            <Eye />{{ kinds[s.kind] }} · {{ s.name }}
          </button>
          <button class="link" @click="spec.context?.splice(i, 1)">
            {{ t("Detach", "解除绑定") }}
          </button>
        </div>
        <div class="flow">
          <template v-for="r in ws.library" :key="keyOf(r)">
            <button
              class="tag"
              v-if="
                r.kind === 'skill' &&
                !spec.skills.some((s) => s.name === r.name)
              "
              @click="spec.skills.push({ name: r.name, text: r.text })"
            >
              ＋ Skill · {{ r.name }}
            </button>
            <button
              class="tag"
              v-if="
                ['knowledge', 'prompt'].includes(r.kind) &&
                !spec.context?.some((s) => keyOf(s) === keyOf(r))
              "
              @click="
                (spec.context ??= []).push({
                  name: r.name,
                  text: r.text,
                  kind: r.kind,
                })
              "
            >
              ＋ {{ kinds[r.kind] }} · {{ r.name }}
            </button>
          </template>
        </div>
        <p>
          {{
            t(
              "Attached copies are sent to the model. Reattach to use updated content.",
              "绑定后将随请求发送资料副本。重新绑定可更新内容。",
            )
          }}
        </p>
      </section>
    </template>
  </div>
  <MarkdownEditor
    v-if="instructionsOpen"
    v-model="spec.instructions"
    :label="t('Instructions', '运行指令')"
    :title="t('Instructions', '运行指令')"
    autofocus
    @close="instructionsOpen = false"
  />
  <MarkdownEditor
    v-if="attachment"
    :model-value="attachment.text"
    :title="attachment.name"
    :label="t('Attached copy', '绑定副本')"
    read-only
    @close="attachment = undefined"
  />
</template>
<style scoped>
.binding .link {
  flex: none;
}
.open-copy {
  text-align: start;
  padding-inline: 4px;
}
.open-copy svg {
  color: var(--blue);
}
.config-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
}
.instructions textarea {
  flex: 1;
  min-height: 30dvh;
  line-height: 1.85;
  font-size: 15px;
}
@container (min-width: 870px) {
  .config-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .config-grid.model {
    grid-template-columns: minmax(340px, 36fr) minmax(0, 64fr);
    min-height: calc(100dvh - 180px);
    align-content: start;
    grid-template-rows: auto auto 1fr;
  }
  .instructions {
    grid-area: 1 / 2 / span 3;
  }
  .instructions textarea {
    resize: none;
    min-height: 0;
  }
}
</style>
