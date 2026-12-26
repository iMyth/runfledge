<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import type { Agent, Run, Spec, Release } from "../shared/spec.ts";
import { t, api } from "./client.ts";
import { perform, useRuns } from "./state.ts";
import Conversation from "./Conversation.vue";
import Popup from "./Popup.vue";
const props = defineProps<{ agent: Agent; run?: Run }>();
const emit = defineEmits<{ close: [] }>();
const { rows, replace, enqueue } = useRuns();
const spec = ref<Spec>();
const version = ref(props.run ? props.run.version : props.agent.active);
const history = computed(() => !version.value || !!props.run?.expected);
onMounted(() =>
  perform(async () => {
    if (props.run) replace(await api("runs/" + props.run.id + "/thread"));
    spec.value = version.value
      ? (await api<Release[]>("agents/" + props.agent.id + "/releases")).find(
          (v) => v.version === version.value,
        )?.spec
      : props.agent.spec;
  }),
);
async function submit(input: string, approval?: object) {
  const previous = rows.value.findLast((r) => r.status === "completed");
  await enqueue(props.agent, {
    target: "live",
    input,
    approval,
    parent: previous?.id,
  });
}
</script>
<template>
  <Popup
    :title="
      (spec?.name || agent.spec.name) +
      ' · ' +
      (version ? 'v' + version : t('Draft', '草稿'))
    "
    layout="chat"
    @close="emit('close')"
  >
    <Conversation
      v-if="spec"
      :spec="spec"
      :rows="rows"
      :submit="submit"
      :live="!!version"
      :read-only="
        history ||
        (!!rows.length && !rows.some((r) => r.status === 'completed') && !!run)
      "
    />
  </Popup>
</template>
