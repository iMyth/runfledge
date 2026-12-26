<script setup lang="ts">
import { computed } from "vue";
import { Button as AButton } from "ant-design-vue";
import { ArrowUpRight, Sparkles } from "@lucide/vue";
import type { Run, Agent } from "../shared/spec.ts";
import { demo, t, running } from "./client.ts";
import { ws, records, when } from "./state.ts";
const props = defineProps<{ filter: string }>();
defineEmits<{
  chat: [agent: Agent];
  resume: [run: Run];
  all: [];
  open: [agent: Agent];
  studio: [];
}>();
const matches = (s: string) =>
  s.toLowerCase().includes(props.filter.toLowerCase());
const apps = computed(() =>
  ws.value.agents.filter((a) => a.live && matches(a.live.name)),
);
const jobs = computed(() =>
  records.value.filter((r) => matches(r.name) && !r.expected),
);
const recent = computed(() =>
  jobs.value
    .filter(
      (r) => !running(r) && !jobs.value.some((child) => child.parent === r.id),
    )
    .slice(0, 4),
);
const pending = computed(() => jobs.value.filter(running).slice(0, 4));
const frequent = computed(() =>
  apps.value
    .filter((a) => jobs.value.some((r) => r.agent === a.id && r.version))
    .sort(
      (a, b) =>
        jobs.value.filter((r) => r.agent === b.id).length -
        jobs.value.filter((r) => r.agent === a.id).length,
    )
    .slice(0, 4),
);
</script>
<template>
  <template v-if="!demo || jobs.length">
    <div class="line section">
      <h2>{{ t("My work", "我的工作") }}</h2>
      <button class="link" @click="$emit('all')">
        {{ t("All conversations and tasks", "全部会话与任务") }} ↗
      </button>
    </div>
    <div class="columns">
      <section
        class="surface"
        v-for="group of [
          { title: t('In progress', '进行中'), list: pending },
          { title: t('Recent work', '最近工作'), list: recent },
        ]"
        :key="group.title"
      >
        <h3>
          {{ group.title }} <small>{{ group.list.length }}</small>
        </h3>
        <p v-if="!group.list.length" class="muted">
          {{ t("No tasks here yet", "暂无任务") }}
        </p>
        <button
          v-for="run of group.list"
          :key="run.id"
          class="job line"
          @click="$emit('resume', run)"
        >
          <span
            >{{ run.name
            }}<small
              >{{ run.version ? "v" + run.version : t("Draft", "草稿") }} ·
              {{ when(run.created) }}</small
            ></span
          ><small>{{ run.status }} ↗</small>
        </button>
      </section>
    </div>
  </template>
  <div class="flow section" v-if="frequent.length">
    <h3>{{ t("Frequent apps", "常用应用") }}</h3>
    <a-button v-for="a of frequent" :key="a.id" @click="$emit('chat', a)">{{
      a.live?.name
    }}</a-button>
  </div>
  <div class="flow section">
    <h2>{{ t("Published apps", "已发布应用") }}</h2>
    <small>{{ apps.length }} {{ t("available", "个可用") }}</small>
  </div>
  <div class="cards">
    <article class="surface stack" v-for="a in apps" :key="a.id">
      <div class="line">
        <h3>{{ a.live!.name }}</h3>
        <span class="tag green">v{{ a.active }}</span>
      </div>
      <p>{{ a.live!.description }}</p>
      <div>
        <a-button type="primary" ghost @click="$emit('chat', a)"
          >{{ t("Start chat", "开始会话") }}<ArrowUpRight
        /></a-button>
      </div>
    </article>
  </div>
  <div class="empty" v-if="!apps.length">
    <p>{{ t("No matching live agents", "暂无可用的已发布应用") }}</p>
    <a-button type="primary" @click="$emit('studio')"
      ><Sparkles />Agent Studio</a-button
    >
  </div>
  <div class="flow section">
    <h2>{{ t("Try an example", "体验示例") }}</h2>
    <small>{{
      t("Local TypeScript · No API key needed", "本地执行 · 无需模型密钥")
    }}</small>
  </div>
  <div class="flow">
    <a-button
      v-for="a of ws.agents.filter(
        (a) => a.spec.mode === 'local' && matches(a.spec.name),
      )"
      :key="a.id"
      @click="$emit('open', a)"
      >{{ a.spec.name }} ↗</a-button
    >
  </div>
</template>
