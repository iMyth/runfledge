<script setup lang="ts">
import { ArrowUp, LoaderCircle } from "@lucide/vue";
defineProps<{ label: string; waiting: boolean; disabled: boolean }>();
</script>
<template>
  <button
    type="submit"
    class="send push"
    :aria-label="label"
    :aria-busy="waiting"
    :disabled="disabled || waiting"
  >
    <LoaderCircle v-if="waiting" /><ArrowUp v-else />
  </button>
</template>
