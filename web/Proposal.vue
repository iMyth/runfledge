<script setup lang="ts">
import Markdown from "./Markdown.vue";
import type { Bundle, Agent } from "../shared/spec.ts";
import { ws, keyOf, kinds } from "./state.ts";
import { t, showInput } from "./client.ts";
defineProps<{ bundle: Bundle; agent?: Agent; expanded?: boolean }>();
const before = (key: string) => ws.value.library.find((r) => keyOf(r) === key);
</script>
<template>
  <div class="stack proposal">
    <article
      class="surface stack"
      v-for="r in bundle.resources"
      :key="keyOf(r)"
    >
      <div class="line">
        <h3>{{ r.name }}</h3>
        <span class="tag">{{ kinds[r.kind] }}</span>
      </div>
      <p>
        {{
          r.revision
            ? t("Replace revision ", "替换版本 r") + r.revision
            : t("Create new", "新建资源")
        }}
      </p>
      <details v-if="r.revision">
        <summary>{{ t("Original content", "查看原文") }}</summary>
        <pre>{{ before(keyOf(r))?.text }}</pre>
      </details>
      <Markdown :text="r.text" />
      <details>
        <summary>{{ t("View source", "查看原文") }}</summary>
        <pre>{{ r.text }}</pre>
      </details>
      <p v-if="r.kind === 'mcp'">
        {{
          t(
            "Notes only. No connection or call.",
            "只保存说明，不建立连接或发起调用。",
          )
        }}
      </p>
    </article>
    <article v-if="bundle.agent" class="surface stack">
      <div class="line">
        <h3>{{ bundle.agent.name }}</h3>
        <span class="tag">{{
          agent ? t("Update draft", "更新草稿") : t("New agent", "新建应用")
        }}</span>
      </div>
      <p>{{ bundle.agent.description }}</p>
      <details :open="expanded">
        <summary>{{ t("Agent details", "Agent 详情") }}</summary>
        <div class="review-grid">
          <div
            v-for="field of ['instructions', 'source'] as const"
            :key="field"
          >
            <h4>
              {{
                field === "source"
                  ? "transform.ts"
                  : t("Instructions", "运行指令")
              }}
            </h4>
            <details v-if="agent && agent.spec[field] !== bundle.agent[field]">
              <summary>{{ t("Compare original", "对照原文") }}</summary>
              <pre>{{ agent.spec[field] }}</pre>
            </details>
            <pre>{{ bundle.agent[field] }}</pre>
          </div>
        </div>
        <h4>{{ t("Tests", "业务样例") }}</h4>
        <p v-for="(s, i) in bundle.agent.tests" :key="i">
          {{ showInput(s.input) }} → {{ s.contains }}
        </p>
      </details>
      <details
        v-for="r in [...bundle.agent.skills, ...(bundle.agent.context ?? [])]"
        :key="r.name"
      >
        <summary>{{ t("Attached copy", "绑定副本") }} · {{ r.name }}</summary>
        <pre>{{ r.text }}</pre>
      </details>
      <p v-if="bundle.agent.tool">MCP · {{ bundle.agent.tool }}</p>
    </article>
  </div>
</template>
