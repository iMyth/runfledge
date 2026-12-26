<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { busy, error, modals } from "./state.ts";
import { t } from "./client.ts";
import { X } from "@lucide/vue";
defineProps<{ title: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
onMounted(() => {
  error.value = "";
  dialog.value!.showModal();
  modals.value++;
});
onBeforeUnmount(() => {
  modals.value--;
  dialog.value?.close();
});
</script>
<template>
  <dialog
    ref="dialog"
    :class="{ wide }"
    :aria-label="title"
    @cancel="busy && $event.preventDefault()"
    @close="emit('close')"
  >
    <header class="line">
      <h1>{{ title }}</h1>
      <button
        class="icon"
        :disabled="busy"
        :aria-label="t('Close', '关闭')"
        @click="dialog?.close()"
      >
        <X />
      </button>
    </header>
    <div class="modal-body"><slot /></div>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <footer v-if="$slots.footer" class="flow end">
      <slot name="footer" />
    </footer>
  </dialog>
</template>
