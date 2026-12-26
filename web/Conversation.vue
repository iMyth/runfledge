<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { Button as AButton } from "ant-design-vue";
import { Bot, MessageSquareText, FlaskConical } from "@lucide/vue";
import type { Run, Spec } from "../shared/spec.ts";
import { busy, error, perform, when, useThread } from "./state.ts";
import { t, running, showInput } from "./client.ts";
import SendButton from "./SendButton.vue";
import Popup from "./Popup.vue";
import Markdown from "./Markdown.vue";
import Answer from "./Answer.vue";
const props = defineProps<{
  spec: Spec;
  rows: Run[];
  live?: boolean;
  readOnly?: boolean;
  submit: (input: string, approval?: object) => Promise<void>;
}>();
const emit = defineEmits<{ sample: [r: Run] }>();
const input = ref(""),
  args = ref("{}"),
  approval = ref(false),
  sending = ref("");
const { thread, scroll } = useThread();
const waiting = computed(() => props.rows.some(running));
async function send() {
  const tool = props.spec.tool;
  const body = tool ? { tool, arguments: JSON.parse(args.value) } : undefined;
  sending.value = input.value;
  input.value = "";
  approval.value = false;
  void scroll(true);
  try {
    await props.submit(sending.value, body);
  } catch (e) {
    input.value = sending.value;
    throw e;
  } finally {
    sending.value = "";
    void scroll(true);
  }
}
function begin() {
  if (!input.value.trim() || waiting.value || busy.value) return;
  if (props.spec.tool) approval.value = true;
  else perform(send);
}
function keys(e: KeyboardEvent) {
  if (!e.isComposing && e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    begin();
  }
}
watch(
  () => props.rows.map((r) => r.status + r.output.length).join(","),
  () => scroll(),
  { immediate: true },
);
watch(thread, () => scroll(true));
</script>
<template>
  <section class="conversation">
    <div ref="thread" class="thread">
      <div class="welcome" v-if="!rows.length && !sending">
        <div class="illustration"><Bot /><MessageSquareText /></div>
        <h2>
          {{ live ? spec.name : t("Try the agent here", "在这里试用 Agent") }}
        </h2>
        <p>{{ spec.description }}</p>
      </div>
      <article class="turn" v-for="r of rows" :key="r.id">
        <div class="bubble">{{ showInput(r.input) }}</div>
        <div class="identity">
          <Bot />{{ r.name }}
          <small
            >{{ r.version ? "v" + r.version : t("Draft", "草稿") }} ·
            {{ when(r.created) }}</small
          >
        </div>
        <details v-if="r.events.length">
          <summary>
            {{ t("Execution details", "执行过程") }} ·
            {{ r.model || "QuickJS" }}
          </summary>
          <div v-for="e in r.events" :key="e">{{ e }}</div>
        </details>
        <div class="stream writing" v-if="running(r) && r.output">
          <Markdown :text="r.output" streaming />
        </div>
        <p role="status" v-else-if="running(r)">
          {{ t("Working…", "正在运行…") }}
        </p>
        <p class="alert" v-else-if="r.status === 'failed'">{{ r.output }}</p>
        <Answer v-else :text="r.output" />
        <button
          class="link"
          v-if="!live && !readOnly && r.status === 'completed'"
          @click="emit('sample', r)"
        >
          <FlaskConical />{{ t("Use as test", "转为样例草稿") }}
        </button>
      </article>
      <article v-if="sending" class="turn">
        <div class="bubble">{{ sending }}</div>
      </article>
    </div>
    <form v-if="!readOnly" class="composer" @submit.prevent="begin">
      <div v-if="!rows.length && !sending" class="suggestions">
        <button
          v-for="(s, i) in spec.tests
            .filter((s) => s.input.trim() && s.input.trim() === s.input)
            .slice(0, 3)"
          :key="i"
          type="button"
          @click="input = s.input"
          :disabled="busy"
        >
          {{ s.input }}
        </button>
      </div>
      <label v-if="spec.tool"
        >{{ spec.tool }} · JSON<textarea
          v-model="args"
          rows="2"
          :disabled="busy"
        ></textarea>
      </label>
      <div class="compose-box">
        <textarea
          rows="2"
          v-model="input"
          :readonly="busy"
          maxlength="12000"
          :aria-label="
            live ? t('Message', '会话输入') : t('Preview input', '试跑输入')
          "
          :placeholder="
            live
              ? t('Send a message…', '输入消息…')
              : t('Enter a test input…', '输入内容，试跑当前草稿…')
          "
          @keydown="keys"
        ></textarea>
        <div class="line">
          <small>{{
            spec.mode === "local"
              ? t("Local execution", "本地执行")
              : live
                ? t("Live conversation", "正式会话")
                : t("Each preview is independent", "每次试跑独立执行")
          }}</small>
          <SendButton
            :label="
              live ? t('Send message', '发送消息') : t('Run draft', '试跑草稿')
            "
            :waiting="!!sending || waiting"
            :disabled="busy || !input.trim()"
          />
        </div>
      </div>
    </form>
    <Popup
      v-if="approval"
      :title="t('Confirm external call', '确认外部调用')"
      @close="
        approval = false;
        error = '';
      "
    >
      <p>
        {{
          t(
            "This may change external data. Review the arguments.",
            "本次操作可能修改外部数据，请核对参数。",
          )
        }}
      </p>
      <strong>{{ spec.tool }}</strong>
      <pre>{{ args }}</pre>
      <template #footer
        ><a-button autofocus @click="approval = false" :disabled="busy">{{
          t("Cancel", "取消")
        }}</a-button
        ><a-button type="primary" :loading="busy" @click="perform(send)">{{
          t("Approve once", "确认本次调用")
        }}</a-button></template
      >
    </Popup>
  </section>
</template>
