<script setup lang="ts">
import type { Spec } from "../shared/spec.ts";
import { computed } from "vue";
import {
  Select as ASelect,
  Input as AInput,
  Textarea as ATextarea,
} from "ant-design-vue";
import { busy } from "./state.ts";
import { t } from "./client.ts";
import { ws, kinds, keyOf } from "./state.ts";
const spec = defineModel<Spec>({ required: true });
defineProps<{ locked: boolean }>();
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
  <div class="stack">
    <label
      >{{ t("Name", "名称")
      }}<a-input v-model:value="spec.name" :disabled="locked" :maxlength="80"
    /></label>
    <label
      >{{ t("Description", "描述")
      }}<a-input
        v-model:value="spec.description"
        :disabled="locked"
        :maxlength="240"
    /></label>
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
            label:
              'TypeScript → ' +
              (ws.model || t('Model not configured', '未配置模型')),
          },
        ]"
      />
    </div>
    <template v-if="spec.mode === 'model'">
      <label
        >{{ t("Instructions", "运行指令")
        }}<a-textarea
          v-model:value="spec.instructions"
          :disabled="locked"
          :rows="7"
          :maxlength="12000"
        />
      </label>
      <h3>{{ t("Bound resources", "已绑定资源") }}</h3>
      <details v-for="(s, i) in spec.skills" :key="s.name">
        <summary>Skill · {{ s.name }}</summary>
        <pre>{{ s.text }}</pre>
        <button class="link" @click="spec.skills.splice(i, 1)">
          {{ t("Detach", "解除绑定") }}
        </button>
      </details>
      <details v-for="(s, i) in spec.context" :key="keyOf(s)">
        <summary>{{ kinds[s.kind] }} · {{ s.name }}</summary>
        <pre>{{ s.text }}</pre>
        <button class="link" @click="spec.context?.splice(i, 1)">
          {{ t("Detach", "解除绑定") }}
        </button>
      </details>
      <div class="flow">
        <template v-for="r in ws.library" :key="keyOf(r)">
          <button
            class="tag"
            v-if="
              r.kind === 'skill' && !spec.skills.some((s) => s.name === r.name)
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
    </template>
    <div class="field">
      <label for="mcp-tool">{{ t("MCP tool", "MCP 工具") }}</label>
      <a-select
        id="mcp-tool"
        v-model:value="tool"
        :disabled="locked || busy"
        :options="tools"
        show-search
        option-filter-prop="label"
      />
    </div>
  </div>
</template>
