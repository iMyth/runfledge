<script setup lang="ts">
import Markdown from "./Markdown.vue";
import { ref } from "vue";
import { Clipboard, Check } from "@lucide/vue";
import { t } from "./client.ts";
const props = defineProps<{ text: string }>();
const copied = ref(false);
async function copy() {
  await navigator.clipboard.writeText(props.text);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1600);
}
</script>
<template>
  <div class="answer">
    <Markdown :text="text" />
    <button
      class="icon muted"
      :aria-label="t('Copy reply', '复制回复')"
      @click="copy"
    >
      <Check v-if="copied" /><Clipboard v-else />
    </button>
  </div>
</template>
