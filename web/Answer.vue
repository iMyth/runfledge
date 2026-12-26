<script setup lang="ts">
import { computed, ref } from "vue";
import { Clipboard, Check } from "@lucide/vue";
import { t } from "./client.ts";
const props = defineProps<{ text: string }>();
const copied = ref(false);
const blocks = computed(() => props.text.split(/^```[^\n]*$/gm));
async function copy() {
  await navigator.clipboard.writeText(props.text);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1600);
}
</script>
<template>
  <div class="answer">
    <template v-for="(part, i) in blocks" :key="i">
      <pre
        v-if="i % 2"
        tabindex="0"
        role="region"
        :aria-label="t('Code', '代码')"
      ><code>{{part.trim()}}</code></pre>
      <template v-else v-for="(line, j) in part.trim().split('\n')" :key="j">
        <div :class="{ 'answer-title': /^#{1,5} /.test(line) }">
          <template
            v-for="(token, k) in line
              .replace(/^#{1,5} /, '')
              .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)"
            :key="k"
            ><strong v-if="token.startsWith('**')">{{
              token.slice(2, -2)
            }}</strong
            ><code v-else-if="token.startsWith('`')">{{
              token.slice(1, -1)
            }}</code
            ><template v-else>{{ token }}</template></template
          ><br v-if="!line" />
        </div>
      </template>
    </template>
    <button
      class="icon muted"
      :aria-label="t('Copy reply', '复制回复')"
      @click="copy"
    >
      <Check v-if="copied" /><Clipboard v-else />
    </button>
  </div>
</template>
