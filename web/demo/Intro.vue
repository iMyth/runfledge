<script setup lang="ts">
import { Button as AButton } from "ant-design-vue";
import {
  ArrowUpRight,
  CodeXml,
  FlaskConical,
  Rocket,
  MessagesSquare,
  Sparkles,
} from "@lucide/vue";
import { t } from "../client.ts";
defineEmits<{ start: [] }>();
</script>
<template>
  <section class="surface intro">
    <div>
      <div class="eyebrow">
        RUNFLEDGE / {{ t("INTERACTIVE DEMO", "在线体验") }}
      </div>
      <h1>
        {{ t("Build and launch an agent", "从创建到发布，试跑你的 Agent") }}
      </h1>
      <p>
        {{
          t(
            "Choose a Studio template, run the code and publish in your browser. No sign-in or model key required.",
            "用内置模板起草，无需登录。代码执行和版本发布均在当前浏览器内完成。",
          )
        }}
      </p>
      <div class="flow">
        <a-button type="primary" @click="$emit('start')"
          ><Sparkles />{{ t("Create in Studio", "在 Studio 中创建") }}</a-button
        >
        <a-button
          href="https://github.com/iMyth/runfledge"
          rel="noopener noreferrer"
          target="_blank"
          >GitHub <ArrowUpRight
        /></a-button>
      </div>
    </div>
    <ol>
      <li
        v-for="[icon, label] in [
          [CodeXml, t('Create', '创建')],
          [FlaskConical, t('Test', '测试')],
          [Rocket, t('Publish', '发布')],
          [MessagesSquare, t('Chat', '调用')],
        ]"
        :key="String(label)"
      >
        <span><component :is="icon" /></span>{{ label }}
      </li>
    </ol>
  </section>
</template>
<style scoped>
.intro {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: clamp(20px, 2.5vw, 36px);
  gap: 28px;
  background: linear-gradient(
    110deg,
    var(--card) 38%,
    color-mix(in srgb, var(--tint) 55%, var(--card))
  );
}
.eyebrow {
  color: var(--blue);
  font-weight: 600;
}
p {
  max-width: 56ch;
  margin: 9px 0 19px;
  font-size: 14px;
}
ol {
  display: flex;
  flex: 0 0 40%;
  list-style: none;
  padding: 24px 0;
  margin: 0;
  background: radial-gradient(
      circle,
      color-mix(in srgb, var(--blue) 22%, transparent) 1px,
      transparent 1px
    )
    center/13px 13px;
}
li {
  position: relative;
  flex: 1;
  display: grid;
  justify-items: center;
  gap: 10px;
  font-weight: 500;
  font-size: 13px;
}
li span {
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  color: var(--blue);
  background: var(--card);
  border: 1px solid color-mix(in srgb, var(--blue) 33%, var(--line));
  border-radius: 15px;
  box-shadow: 0 4px 12px #0000000a;
}
li span svg {
  width: 24px;
  height: 24px;
}
li:not(:last-child)::after {
  content: "";
  position: absolute;
  top: 25px;
  left: calc(50% + 25px);
  width: calc(100% - 50px);
  border-block-start: 1px dashed var(--blue);
}
@media (max-width: 1060px) {
  ol {
    display: none;
  }
}
@media (max-width: 550px) {
  .intro h1 {
    font-size: 20px;
  }
  p {
    font-size: 13px;
  }
  .flow .ant-btn {
    padding-inline: 9px;
  }
}
</style>
