<script setup lang="ts">
import type { Run } from "../shared/spec.ts";
import { t, running } from "./client.ts";
import { CheckCircle2, CircleX, LoaderCircle } from "@lucide/vue";
defineProps<{ run: Run }>();
</script>
<template>
  <article class="result">
    <div class="row">
      <span class="badge" :class="run.status"
        ><component
          :is="
            running(run)
              ? LoaderCircle
              : run.status === 'failed'
                ? CircleX
                : CheckCircle2
          "
        />{{ run.status }}</span
      >
      <small
        >{{ run.version ? "v" + run.version : t("Draft", "草稿") }} ·
        {{ run.model || "QuickJS" }}</small
      >
    </div>
    <p class="trace">{{ run.events.join(" → ") }}</p>
    <div v-if="run.expected" class="hint">
      {{ t("Expected", "预期包含") }} · {{ run.expected }}
    </div>
    <pre
      v-if="run.output"
      role="region"
      :aria-label="t('Output', '输出')"
      tabindex="0"
      >{{ run.output }}</pre>
  </article>
</template>
