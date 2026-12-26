<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { busy, error, modals } from "./state.ts";
import { t } from "./client.ts";
import { Maximize2, Minimize2, X } from "@lucide/vue";
defineProps<{ title: string; layout?: "editor" | "review" | "chat" }>();
const expanded = ref(false);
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
    :class="[layout && 'workspace', layout, { expanded: layout && expanded }]"
    :aria-label="title"
    @cancel="busy && $event.preventDefault()"
    @close="emit('close')"
  >
    <header class="line">
      <slot name="heading"
        ><h1>{{ title }}</h1></slot
      >
      <div class="window-actions">
        <button
          v-if="layout"
          class="icon maximize"
          :aria-label="
            expanded ? t('Restore', '还原') : t('Maximize', '最大化')
          "
          :title="expanded ? t('Restore', '还原') : t('Maximize', '最大化')"
          @click="expanded = !expanded"
        >
          <Minimize2 v-if="expanded" /><Maximize2 v-else />
        </button>
        <button
          class="icon"
          :disabled="busy"
          :aria-label="t('Close', '关闭')"
          @click="dialog?.close()"
        >
          <X />
        </button>
      </div>
    </header>
    <div class="modal-body"><slot /></div>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <footer v-if="$slots.footer" class="flow end">
      <slot name="footer" />
    </footer>
  </dialog>
</template>
