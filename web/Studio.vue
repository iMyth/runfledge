<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import FileDrop from "./FileDrop.vue";
import { readFile, type LocalFile } from "./files.ts";
import {
  Button as AButton,
  Select as ASelect,
  Checkbox as ACheckbox,
} from "ant-design-vue";
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Plus,
  Paperclip,
  History,
  CodeXml,
  MessageSquareText,
  Bot,
  Terminal,
  FlaskConical,
  Rocket,
  Download,
  SlidersHorizontal,
  PanelTop,
  Layers,
  Trash2,
} from "@lucide/vue";
import {
  initial,
  requestsReview,
  type Project,
  type Agent,
  type Run,
  type Spec,
  type Release,
  type Item,
} from "../shared/spec.ts";
import {
  demo,
  t,
  showInput,
  api,
  streamStudio,
  copy,
  download,
} from "./client.ts";
import {
  perform,
  busy,
  ws,
  message,
  error,
  when,
  kinds,
  keyOf,
  useThread,
  useRuns,
  reload,
  type Open,
} from "./state.ts";
import SendButton from "./SendButton.vue";
import Popup from "./Popup.vue";
import Conversation from "./Conversation.vue";
import Markdown from "./Markdown.vue";
import Answer from "./Answer.vue";
import AgentForm from "./AgentForm.vue";
import Proposal from "./Proposal.vue";
import Live from "./Live.vue";
import RunResult from "./RunResult.vue";
const demoChat = ref(false);
const props = defineProps<{ open: Open }>();
const emit = defineEmits<{ close: [] }>();
const manual = !!props.open.manual;
const expanded = ref(false);
const expandLabel = computed(() =>
  expanded.value
    ? t("Restore split view", "还原分栏")
    : t("Expand panel", "展开面板"),
);
const agent = ref<Agent>(),
  project = ref<Project>(),
  spec = ref<Spec>(copy(initial));
const releases = ref<Release[]>([]);
const tab = ref("preview"),
  pane = ref(manual ? "right" : "chat"),
  dialog = ref(""),
  version = ref(0);
const goal = ref(""),
  plan = ref(false),
  adding = ref(false),
  selected = ref<Item[]>([]),
  thinking = ref("");
const hovering = ref(false);
const file = ref<LocalFile>();
const scope = computed({
  get: () => (plan.value ? "discuss" : "create"),
  set: (v: string) => {
    plan.value = v === "discuss";
  },
});
const editor = ref<HTMLTextAreaElement>();
const { thread, scroll } = useThread();
const partial = ref(""),
  composing = ref(false);
const { rows, replace, enqueue, pending } = useRuns();
const reviewed = ref(false),
  compare = ref(false);
const bundle = computed(() => project.value?.pending);
const dirty = computed(
  () =>
    JSON.stringify(spec.value) !== JSON.stringify(agent.value?.spec ?? initial),
);
const changed = computed(
  () => dirty.value || !!goal.value.trim() || !!file.value,
);
const root = computed(() => "agents/" + agent.value?.id);
const previews = computed(() =>
  rows.value.filter((r) => !r.expected && !r.version),
);
const lastPreview = computed(() => previews.value.at(-1));
const checks = computed(() =>
  spec.value.tests.map((s) =>
    rows.value.findLast(
      (r) => !r.version && r.expected === s.contains && r.input === s.input,
    ),
  ),
);
const proof = computed(() =>
  spec.value.tests.length && !spec.value.tool
    ? checks.value
    : [lastPreview.value],
);
const ready = computed(
  () =>
    !dirty.value &&
    !pending.value &&
    !!agent.value &&
    proof.value.every((r) => r && ["passed", "completed"].includes(r.status)),
);
const wantsReview = computed(
  () => project.value?.turns.at(-1)?.action === "review",
);
const connected = computed(
  () =>
    demo ||
    !!ws.value.model ||
    (!plan.value && !file.value && requestsReview(goal.value)),
);
const sameRelease = computed(
  () =>
    releases.value.find(
      (r) => r.matchesDraft && r.version === agent.value?.active,
    ) ?? releases.value.find((r) => r.matchesDraft),
);
const releaseStep = computed(() => {
  if (bundle.value) return "save";
  if (!agent.value) return "missing";
  if (dirty.value) return "edit";
  if (sameRelease.value)
    return sameRelease.value.version === agent.value.active
      ? "live"
      : "activate";
  if (pending.value) return "waiting";
  if (ready.value) return "review";
  return spec.value.tests.length && !spec.value.tool ? "samples" : "preview";
});
const releaseAction = computed(
  () =>
    ({
      save: t("Review proposed drafts", "核对候选并保存"),
      missing: t("Choose a task with an agent", "选择有应用的任务"),
      edit: t("Save draft", "保存草稿"),
      live: t("View live version", "查看线上版本"),
      activate: t("Review activation", "核对并激活"),
      waiting: t("Waiting for runs…", "试跑中…"),
      review: t("Review release", "核对发布内容"),
      samples: t("Review and run tests", "查看并试跑样例"),
      preview: t("Run a preview first", "先试跑草稿"),
    })[releaseStep.value],
);
function releasePanel() {
  if (!wantsReview.value || bundle.value || !agent.value) return;
  const step = releaseStep.value;
  reviewed.value = false;
  if (step === "review" || step === "samples" || step === "preview")
    tab.value = step;
  else if (step === "live" || step === "activate") tab.value = "versions";
}
function advance() {
  switch (releaseStep.value) {
    case "save":
      dialog.value = "save";
      break;
    case "missing":
      dialog.value = "recent";
      break;
    case "edit":
      perform(save);
      break;
    case "activate":
      version.value = sameRelease.value!.version;
      dialog.value = "activate";
      break;
    case "waiting":
      break;
    default:
      releasePanel();
      pane.value = "right";
  }
}
const tabs = computed(() => [
  { id: "preview", icon: PanelTop, label: t("Preview", "预览") },
  { id: "samples", icon: FlaskConical, label: t("Test cases", "业务样例") },
  { id: "review", icon: Rocket, label: t("Release review", "发布评审") },
  { id: "config", icon: SlidersHorizontal, label: t("Configure", "配置") },
  { id: "source", icon: CodeXml, label: t("Code", "源码") },
  { id: "versions", icon: History, label: t("Versions", "版本") },
]);
const starters = computed(() =>
  demo
    ? [
        [
          t("Weekly report", "项目周报"),
          t(
            "Create a weekly report agent for progress, risks, and next steps.",
            "创建一个项目周报助手，整理本周进展、风险和下周计划。",
          ),
        ],
        [
          t("Issue triage", "工单分诊"),
          t(
            "Build a support ticket triage agent named Priority helper",
            "创建一个工单分诊助手，命名为优先级助手。",
          ),
        ],
        [
          t("Collect links", "链接提取"),
          t(
            "Build a link collector named Reading list",
            "创建一个链接提取助手，命名为阅读清单。",
          ),
        ],
      ]
    : [
        [
          t("Plan a workflow", "规划方案"),
          t(
            "Help me plan a workflow for summarizing support tickets. Do not create anything yet.",
            "请先帮我梳理客服工单汇总的工作流程，暂不创建应用。",
          ),
        ],
        [
          t("Build an agent", "创建应用"),
          t(
            "Build a weekly report agent and a reusable writing skill.",
            "创建一个项目周报助手，配套一个可复用的周报写作 Skill。",
          ),
        ],
        [
          t("Organize notes", "整理知识"),
          t(
            "Turn the following notes into a knowledge document.",
            "把以下资料整理成一篇知识文档：",
          ),
        ],
      ],
);
function switchTab(id: string) {
  tab.value = id;
  pane.value = "right";
}
function fill(text: string) {
  if (goal.value.trim()) return;
  goal.value = text;
  pane.value = "chat";
  nextTick(() => editor.value?.focus());
}
async function hydrate(next?: Agent, task?: string) {
  const data = task ? await api<Project>("studio/" + task) : undefined;
  project.value = data;
  agent.value = next;
  spec.value = copy(next?.spec ?? initial);
  goal.value = "";
  selected.value = [];
  adding.value = false;
  reviewed.value = false;
  compare.value = false;
  await history();
  tab.value = props.open.tab ?? "preview";
  if (bundle.value) tab.value = "results";
  releasePanel();
  pane.value = manual ? "right" : "chat";
  dialog.value = "";
  await scroll(true);
}
async function history() {
  const [versions, runs] = agent.value
    ? await Promise.all([
        api<Release[]>(root.value + "/releases"),
        api<Run[]>(root.value + "/evidence"),
      ])
    : [[], []];
  releases.value = versions;
  replace(runs);
}
onMounted(async () => {
  await nextTick();
  await perform(() => hydrate(props.open.agent, props.open.project));
});
function before(e: BeforeUnloadEvent) {
  if (changed.value || thinking.value) {
    e.preventDefault();
    e.returnValue = true;
  }
}
window.addEventListener("beforeunload", before);
onUnmounted(() => window.removeEventListener("beforeunload", before));
watch([spec, rows], () => (reviewed.value = false), { deep: true });
function close() {
  if (!busy.value) {
    if (changed.value) dialog.value = "exit";
    else emit("close");
  }
}
function promptKeys(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.isComposing && !e.shiftKey) {
    e.preventDefault();
    perform(send);
  }
}
async function send() {
  if (!goal.value.trim() || dirty.value || !connected.value) return;
  const draft = goal.value;
  const attachment = file.value;
  const prompt = draft + (attachment ? "\n\n" + attachment.text : "");
  if (prompt.length > 12000)
    throw Error(
      t(
        "Goal and attachment exceed 12,000 characters.",
        "目标和附件合计不能超过 12,000 字。",
      ),
    );
  thinking.value = prompt;
  file.value = undefined;
  goal.value = "";
  partial.value = "";
  composing.value = false;
  adding.value = false;
  void scroll(true);
  try {
    const result = await streamStudio(
      {
        id: project.value?.id,
        generation: project.value?.generation,
        agent: agent.value?.id,
        revision: agent.value?.revision,
        goal: thinking.value,
        selected: selected.value,
        plan: plan.value,
      },
      (text, building) => {
        partial.value = text;
        composing.value = building;
        void scroll();
      },
    );
    project.value = result;
    selected.value = [];
    if (result.pending) tab.value = "results";
  } catch (e) {
    goal.value = draft;
    file.value = attachment;
    throw e;
  } finally {
    thinking.value = "";
    partial.value = "";
    void scroll();
  }
  if (wantsReview.value && !bundle.value) {
    if (!pending.value) await history();
    releasePanel();
  }
  await reload();
}
async function confirm(discard = false) {
  const current = project.value!;
  const saved = await api<Project>("studio/" + current.id + "/confirm", {
    generation: current.generation,
    discard,
  });
  project.value = saved;
  dialog.value = "";
  await reload();
  agent.value = ws.value.agents.find((a) => a.id === saved.agent);
  spec.value = copy(agent.value?.spec ?? initial);
  await history();
  message.value = discard
    ? t("Proposal discarded", "已放弃候选内容")
    : t("Saved. Nothing published.", "已保存，未发布。");
  switchTab(
    demo && !discard && spec.value.tests.length ? "samples" : "preview",
  );
  releasePanel();
  if (!agent.value) pane.value = "chat";
}
async function save() {
  if (!agent.value) agent.value = await api<Agent>("agents", spec.value);
  else if (dirty.value)
    agent.value = await api<Agent>(
      root.value,
      { revision: agent.value.revision, spec: spec.value },
      "PUT",
    );
  else return;
  spec.value = copy(agent.value.spec);
  await Promise.all([history(), reload()]);
  message.value = t("Draft saved", "草稿已保存");
}
async function preview(input: string, approval?: object) {
  if (dirty.value)
    throw Error(
      t("Save draft changes before previewing.", "请先保存修改再试跑。"),
    );
  await enqueue(agent.value!, { input, target: "draft", approval });
}
async function test() {
  await save();
  await enqueue(agent.value!, { target: "test", compare: compare.value });
}
async function publish(activate?: number) {
  const data = activate
    ? { activate }
    : { prepare: true, evidence: [...new Set(proof.value.map((r) => r!.id))] };
  agent.value = await api<Agent>(root.value + "/releases", {
    revision: agent.value!.revision,
    ...data,
  });
  spec.value = copy(agent.value.spec);
  dialog.value = "";
  await Promise.all([history(), reload()]);
  switchTab("versions");
  message.value = activate
    ? t("Live version ", "已激活版本 ") + "v" + activate
    : t(
        "Snapshot ready. Activate to go live.",
        "快照已创建，请确认激活后上线。",
      );
}
function sample(r: Run) {
  if (spec.value.tests.length >= 10) {
    error.value = t("Up to 10 samples", "样例上限 10 条");
    return;
  }
  spec.value.tests.push({ input: r.input, contains: r.output.slice(0, 1000) });
  switchTab("samples");
}
function attach(input: LocalFile) {
  if (input.text.length + goal.value.length + 2 > 12000)
    throw Error(
      t(
        "Goal and attachment exceed 12,000 characters.",
        "目标和附件合计不能超过 12,000 字。",
      ),
    );
  file.value = input;
  dialog.value = "";
  nextTick(() => editor.value?.focus());
}
function drag(e: DragEvent) {
  if (e.dataTransfer?.types.includes("Files")) {
    e.preventDefault();
    hovering.value = true;
  }
}
function drop(e: DragEvent) {
  hovering.value = false;
  const files = e.dataTransfer?.files;
  if (!files?.length) return;
  e.preventDefault();
  perform(async () => attach(await readFile(files)));
}
function compareRun(r: Run) {
  return rows.value.find((x) => x.comparison === r.id);
}
function review() {
  reviewed.value = false;
  switchTab("review");
}
</script>
<template>
  <main class="studio" :class="{ manual }">
    <header class="line studio-header">
      <div class="flow">
        <button
          class="icon"
          :aria-label="t('Back', '返回')"
          :disabled="busy"
          @click="close"
        >
          <ArrowLeft />
        </button>
        <h1>
          {{
            manual
              ? agent?.spec.name || t("Manual setup", "手动配置")
              : "Agent Studio"
          }}
        </h1>
        <span v-if="demo" class="tag">{{ t("Browser demo", "在线体验") }}</span>
        <span v-if="agent && !manual" class="muted name">{{
          agent.spec.name
        }}</span>
        <span v-if="agent?.active" class="tag green">v{{ agent.active }}</span>
      </div>
      <div class="flow">
        <button
          class="icon"
          :aria-label="t('Export JSON', '导出 JSON')"
          v-if="agent"
          @click="download(spec)"
        >
          <Download />
        </button>
        <a-button
          v-if="dirty || (manual && !agent)"
          :loading="busy"
          :disabled="pending"
          @click="perform(save)"
          >{{ t("Save draft", "保存草稿") }}</a-button
        >
        <a-button
          v-if="!manual"
          :disabled="busy || changed"
          @click="dialog = 'recent'"
          ><History />{{ t("Recent tasks", "最近任务") }}</a-button
        >
        <a-button :disabled="busy" @click="close">{{
          t("Close", "关闭")
        }}</a-button>
      </div>
    </header>
    <div v-if="error && !dialog" role="alert" class="alert">{{ error }}</div>
    <div v-if="message" role="status" class="notice">{{ message }}</div>
    <div v-if="!manual" class="switch flow">
      <button :aria-pressed="pane === 'chat'" @click="pane = 'chat'">
        {{ t("Development", "开发对话") }}</button><button
        :aria-pressed="pane === 'right'"
        @click="pane = 'right'"
      >
        {{ bundle ? t("Results", "任务成果") : t("Live preview", "实时预览") }}
      </button>
    </div>
    <div class="studio-body" :class="{ right: pane === 'right', expanded }">
      <section
        class="development"
        v-if="!manual"
        :aria-label="t('Development', '开发对话')"
      >
        <div class="thread" ref="thread">
          <div class="welcome" v-if="!project?.turns.length && !thinking">
            <CodeXml class="hero" />
            <h2>
              {{ t("What should your agent do?", "想让 Agent 帮你做什么？") }}
            </h2>
            <p>
              {{
                demo
                  ? t(
                      "Choose a template below and send the request. Edit its code and test cases before publishing.",
                      "选择下方模板并发送，保存后可编辑源码、试跑样例并发布。",
                    )
                  : t(
                      "Discuss a plan or describe what you want to build.",
                      "先聊聊思路，或直接描述要实现的功能。",
                    )
              }}
            </p>
            <div class="suggestions" v-if="!goal">
              <button
                v-for="[label, text] in starters"
                :key="label"
                @click="
                  plan = !demo && label === starters[0][0];
                  fill(text);
                "
              >
                {{ label }}
              </button>
            </div>
          </div>
          <article class="turn" v-for="turn in project?.turns" :key="turn.at">
            <div class="bubble">{{ turn.goal }}</div>
            <div class="identity">
              <Terminal />Agent Studio <small>{{ turn.model }}</small>
            </div>
            <Answer :text="turn.reply" />
            <section
              class="release-step surface stack"
              v-if="turn === project?.turns.at(-1) && wantsReview && !thinking"
            >
              <div class="flow">
                <Rocket /><strong>{{
                  bundle?.agent?.name ||
                  agent?.spec.name ||
                  t("Release review", "发布评审")
                }}</strong>
                <span v-if="agent" class="tag">r{{ agent.revision }}</span>
                <span v-if="agent?.active" class="tag green"
                  >{{ t("Live", "线上") }} v{{ agent.active }}</span
                >
              </div>
              <p v-if="releaseStep === 'save'">
                {{
                  t(
                    "Changes are pending. Review them before testing.",
                    "候选内容还未保存，请先核对，再试跑。",
                  )
                }}
              </p>
              <p v-else-if="releaseStep === 'missing'">
                {{
                  t(
                    "This task has no agent. Choose an existing task or describe an agent to build.",
                    "本次任务还没有应用。请选择已有的开发任务，或先描述要创建的应用。",
                  )
                }}
              </p>
              <p v-else-if="releaseStep === 'live'">
                {{
                  t(
                    "This exact draft is already live.",
                    "当前草稿与线上版本一致，无需重复发布。",
                  )
                }}
              </p>
              <p v-else-if="releaseStep === 'activate'">
                {{ t("Snapshot ready", "快照已就绪") }} · v{{
                  sameRelease?.version
                }}
              </p>
              <p v-else-if="dirty">
                {{ t("Save changes and retest.", "保存修改后请重新试跑。") }}
              </p>
              <p v-else-if="spec.tests.length && !spec.tool">
                {{ t("Passed tests", "样例通过") }}
                {{ checks.filter((r) => r?.status === "passed").length }} /
                {{ checks.length }}
              </p>
              <p v-else>
                {{
                  ready
                    ? t("Preview complete", "已完成预览")
                    : t(
                        "A successful preview is required.",
                        "请先完成一次成功的预览。",
                      )
                }}
              </p>
              <div>
                <a-button
                  :type="releaseStep === 'live' ? 'default' : 'primary'"
                  :disabled="busy || pending || !!goal"
                  @click="advance"
                  >{{ releaseAction }}</a-button
                >
              </div>
            </section>
            <div
              class="suggestions"
              v-if="turn.at === project?.turns.at(-1)?.at && !goal && !thinking"
            >
              <button v-for="s of turn.suggestions" :key="s" @click="fill(s)">
                {{ s }} ↗
              </button>
            </div>
          </article>
          <div v-if="thinking" class="turn">
            <div class="bubble">{{ thinking }}</div>
            <div class="identity">
              <Terminal />Agent Studio
              <small>{{ demo ? t("Templates", "内置模板") : ws.model }}</small>
            </div>
            <div v-if="partial" class="stream" :class="{ writing: !composing }">
              <Markdown :text="partial" streaming />
            </div>
            <p role="status" v-if="!partial || composing">
              {{
                composing
                  ? t("Preparing changes for review…", "正在整理待确认的内容…")
                  : t("Thinking…", "思考中…")
              }}
            </p>
          </div>
        </div>
        <form class="composer" @submit.prevent="perform(send)">
          <div class="line review-prompt" v-if="bundle && !wantsReview">
            <span
              >{{ t("Pending review", "待确认") }} ·
              {{ bundle.resources.length + Number(!!bundle.agent) }}
              {{ t("items", "项成果") }}</span
            ><a-button
              :disabled="busy"
              type="primary"
              @click="dialog = 'save'"
              >{{ t("Review and save", "核对并保存") }}</a-button
            >
          </div>
          <div
            class="compose-box input-drop"
            :class="{ hovering }"
            @dragover="drag"
            @dragleave="hovering = false"
            @drop="drop"
          >
            <div class="drop-hint" v-if="hovering">
              <Paperclip />{{
                t(
                  "Drop a Markdown or text file",
                  "松开以添加 Markdown 或 TXT 文件",
                )
              }}
            </div>
            <div v-if="file" class="file-chip flow">
              <Paperclip /><span>{{ file.name }}</span
              ><small>{{ file.size }}</small
              ><button
                class="icon"
                type="button"
                :aria-label="t('Remove attachment', '移除附件')"
                :disabled="busy"
                @click="file = undefined"
              >
                <Trash2 />
              </button>
            </div>
            <textarea
              ref="editor"
              maxlength="12000"
              v-model="goal"
              rows="3"
              :readonly="busy"
              :aria-label="t('Goal', '工作目标')"
              :placeholder="
                demo
                  ? t(
                      'Try “Create a weekly report agent”',
                      '试试「创建一个项目周报助手」',
                    )
                  : project
                    ? t('What should change?', '补充材料，或说说哪里需要调整…')
                    : t(
                        'Describe your goal or paste notes…',
                        '描述目标，或粘贴一段工作材料…',
                      )
              "
              @keydown="promptKeys"
            ></textarea>
            <div v-if="adding" class="attachments">
              <a-checkbox
                v-for="r in ws.library"
                :key="keyOf(r)"
                :checked="selected.some((v) => keyOf(v) === keyOf(r))"
                :disabled="
                  busy ||
                  (selected.length >= 8 &&
                    !selected.some((v) => keyOf(v) === keyOf(r)))
                "
                @change="
                  selected = $event.target.checked
                    ? [...selected, r]
                    : selected.filter((v) => keyOf(v) !== keyOf(r))
                "
                >{{ kinds[r.kind] }} · {{ r.name }}</a-checkbox
              >
              <p v-if="!ws.library.length">
                {{
                  t(
                    "Add resources manually in the resource center.",
                    "资源中心暂无资源。",
                  )
                }}
              </p>
            </div>
            <small v-if="selected.length">{{
              selected.map((s) => s.name).join(" · ")
            }}</small>
            <div class="flow controls">
              <button
                type="button"
                class="icon"
                :disabled="busy"
                :aria-label="t('Select resources', '选择资源')"
                :aria-expanded="adding"
                @click="adding = !adding"
              >
                <Plus />
              </button>
              <button
                type="button"
                class="icon"
                :disabled="busy"
                :aria-label="t('Add text', '添加文本附件')"
                @click="dialog = 'attachment'"
              >
                <Paperclip />
              </button>
              <small>{{
                demo
                  ? t("Templates", "内置模板")
                  : ws.model || t("No model configured", "尚未配置模型")
              }}</small>
              <a-select
                class="scope"
                v-model:value="scope"
                :aria-label="t('Scope', '执行范围')"
                :disabled="busy"
                :bordered="false"
                :dropdown-match-select-width="false"
                :options="[
                  { value: 'create', label: t('Create', '创作') },
                  { value: 'discuss', label: t('Discuss only', '只讨论') },
                ]"
              >
                <template #option="{ value, label }"
                  ><div class="scope-option">
                    <CodeXml v-if="value === 'create'" /><MessageSquareText
                      v-else
                    />
                    <div>
                      <strong>{{ label }}</strong><small>{{
                        value === "create"
                          ? t(
                              "Propose agents and resources",
                              "生成或调整应用和资源",
                            )
                          : t("Talk through the plan", "梳理方案，保留当前草稿")
                      }}</small>
                    </div>
                  </div></template
                >
              </a-select>
              <SendButton
                :label="t('Send', '发送')"
                :waiting="!!thinking"
                :disabled="busy || !connected || !goal.trim() || dirty"
              />
            </div>
          </div>
          <small>{{
            dirty
              ? t(
                  "Save your manual edits before continuing.",
                  "请先保存手动修改再继续。",
                )
              : demo
                ? t(
                    "Template mode · No model calls. Use sample data only.",
                    "模板模式 · 不调用模型，请使用示例数据。",
                  )
                : !ws.model
                  ? t(
                      "Use “publish” to review an app. Other requests need a model.",
                      "输入“发布吧”可进入评审。其他对话需先配置模型。",
                    )
                  : t(
                      "Your goal and selected materials go to the model.",
                      "工作目标、当前应用及所选资料会发送给模型。",
                    )
          }}</small>
        </form>
      </section>
      <section class="inspector" :aria-label="t('Live preview', '实时预览')">
        <div class="inspector-head">
          <nav class="inspector-nav" v-if="bundle">
            <button aria-pressed="true" @click="switchTab('results')">
              <Layers />{{ t("Results", "任务成果") }}
            </button>
            <button class="push" :disabled="busy" @click="dialog = 'discard'">
              {{ t("Discard", "放弃候选") }}
            </button>
          </nav>
          <nav v-else class="inspector-nav">
            <template v-for="item in tabs" :key="item.id"
              ><button
                v-if="
                  agent ||
                  (manual && ['config', 'source'].includes(item.id)) ||
                  (!manual && item.id === 'preview')
                "
                :aria-pressed="tab === item.id"
                @click="item.id === 'review' ? review() : switchTab(item.id)"
              >
                <component :is="item.icon" />{{ item.label }}
              </button></template
            >
          </nav>
          <button
            v-if="!manual"
            class="icon panel-size"
            :aria-label="expandLabel"
            :title="expandLabel"
            @click="expanded = !expanded"
          >
            <Minimize2 v-if="expanded" /><Maximize2 v-else />
          </button>
        </div>
        <div v-if="bundle" class="scroll stack">
          <Proposal :bundle="bundle" :agent="agent" />
          <div>
            <a-button
              type="primary"
              :disabled="busy"
              @click="dialog = 'save'"
              >{{ t("Review and save", "核对并保存") }}</a-button
            >
          </div>
        </div>
        <template v-else-if="tab === 'preview'">
          <div v-if="!agent" class="welcome">
            <div class="illustration"><Bot /><MessageSquareText /></div>
            <h2>{{ t("Try your agent here", "在这里试用 Agent") }}</h2>
            <p>
              {{
                t(
                  "Review your results and save a draft to begin.",
                  "核对并保存应用草稿后，即可在这里试跑。",
                )
              }}
            </p>
          </div>
          <div v-else-if="dirty" class="welcome">
            <p>
              {{ t("Save the draft before running.", "保存草稿后即可试跑。") }}
            </p>
            <a-button type="primary" :loading="busy" @click="perform(save)">{{
              t("Save draft", "保存草稿")
            }}</a-button>
          </div>
          <Conversation
            v-else
            :spec="spec"
            :rows="previews"
            :submit="preview"
            @sample="sample"
          />
        </template>
        <div v-else :key="tab" class="scroll">
          <fieldset
            :disabled="busy || pending"
            class="stack"
            :class="{ 'source-workspace': tab === 'source' }"
          >
            <template v-if="tab === 'config'"
              ><AgentForm v-model="spec" :locked="busy || pending"
            /></template>
            <template v-else-if="tab === 'source'"
              ><div class="line">
                <label for="source-code" class="flow"
                  ><CodeXml />transform.ts</label
                ><small>TypeScript</small>
              </div>
              <textarea
                id="source-code"
                v-model="spec.source"
                class="code"
                spellcheck="false"
              ></textarea>
              <p>
                {{
                  t(
                    "Synchronous TypeScript only. No imports, network or file access.",
                    "只支持同步 TypeScript 函数，不提供导入、网络和文件接口。",
                  )
                }}
              </p></template
            >
            <template v-else-if="tab === 'samples'">
              <div class="line">
                <h2>{{ t("Test cases", "业务样例") }}</h2>
                <a-button
                  :disabled="spec.tests.length >= 10 || busy || pending"
                  @click="spec.tests.push({ input: '', contains: '' })"
                  ><Plus />{{ t("New case", "新增样例") }}</a-button
                >
              </div>
              <div class="case-grid" v-if="spec.tests.length">
                <article
                  class="surface stack"
                  v-for="(s, i) in spec.tests"
                  :key="i"
                >
                  <div class="line">
                    <strong>{{ t("Case", "样例") }} {{ i + 1 }}</strong
                    ><span
                      v-if="!dirty && checks[i]"
                      class="tag"
                      :class="{ green: checks[i]?.status === 'passed' }"
                      >{{ checks[i]?.status }}</span
                    ><button
                      class="icon"
                      :aria-label="t('Remove case ', '删除样例 ') + (i + 1)"
                      @click="spec.tests.splice(i, 1)"
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <label
                    >{{ t("Input", "试跑输入")
                    }}<textarea
                      rows="2"
                      v-model="s.input"
                      maxlength="12000"
                      :placeholder="
                        t('Leave blank to test empty input', '留空将测试空输入')
                      "
                    ></textarea>
                    <small v-if="!s.input.trim()">{{
                      showInput(s.input)
                    }}</small>
                  </label>
                  <label
                    >{{ t("Output contains", "输出包含")
                    }}<textarea
                      rows="1"
                      v-model="s.contains"
                      maxlength="1000"
                      required
                    ></textarea>
                  </label>
                  <template v-if="!dirty && checks[i]"
                    ><RunResult :run="checks[i]!" /><template
                      v-if="compareRun(checks[i]!)"
                      ><strong>{{ t("Live comparison", "线上对照") }}</strong
                      ><RunResult :run="compareRun(checks[i]!)!" /></template
                  ></template>
                </article>
              </div>
              <a-checkbox
                v-if="
                  agent?.active &&
                  !spec.tool &&
                  !releases.find((r) => r.version === agent?.active)?.spec.tool
                "
                v-model:checked="compare"
                :disabled="busy || pending"
                >{{
                  t("Also run against the live version", "同时试跑当前线上版")
                }}</a-checkbox
              >
              <p v-if="spec.tool">
                {{
                  t(
                    "Approve a preview manually for tool agents.",
                    "工具应用请在预览中手动确认，禁止自动测试。",
                  )
                }}
              </p>
              <div
                v-if="demo && spec.tests.length"
                class="flow demo-test-actions"
              >
                <template v-if="ready">
                  <a-button type="primary" @click="review"
                    ><Rocket />{{
                      t("Review release", "核对发布内容")
                    }}</a-button
                  >
                  <a-button
                    :disabled="busy || pending"
                    @click="perform(test)"
                    >{{ t("Run again", "重新试跑") }}</a-button
                  >
                </template>
                <a-button
                  v-else
                  type="primary"
                  :loading="busy || pending"
                  :disabled="!!spec.tool || pending"
                  @click="perform(test)"
                  >{{ t("Save and test", "保存并试跑") }}</a-button
                >
              </div>
              <a-button
                v-else-if="!demo"
                type="primary"
                :loading="busy || pending"
                :disabled="!spec.tests.length || !!spec.tool || pending"
                @click="perform(test)"
                >{{ t("Save and test", "保存并试跑") }}</a-button
              >
            </template>
            <template v-else-if="tab === 'review'">
              <h2>{{ t("Release review", "发布评审") }}</h2>
              <div class="review-grid">
                <div class="surface stack">
                  <h3>{{ spec.name }} · r{{ agent?.revision }}</h3>
                  <p>{{ spec.description }}</p>
                  <p>
                    {{ spec.mode === "model" ? ws.model : "QuickJS" }} ·
                    {{ spec.skills.length }} Skills ·
                    {{ spec.context?.length || 0 }}
                    {{ t("references", "份资料") }} · MCP {{ spec.tool || "—" }}
                  </p>
                  <template v-if="spec.mode === 'model'">
                    <h4>{{ t("Instructions", "运行指令") }}</h4>
                    <pre>{{ spec.instructions }}</pre>
                  </template>
                  <h4>transform.ts</h4>
                  <pre>{{ spec.source }}</pre>
                  <details>
                    <summary>
                      {{ t("Review definition", "核对应用内容") }}
                    </summary>
                    <pre>{{ JSON.stringify(spec, null, 2) }}</pre>
                  </details>
                </div>
                <section class="stack">
                  <h3>{{ t("Run results", "试跑结果") }}</h3>
                  <p v-if="!ready" class="alert">
                    {{
                      dirty
                        ? t(
                            "Draft changed. Save and retest.",
                            "草稿已变化，请保存并重新试跑。",
                          )
                        : t(
                            "Pass all samples or run a preview if there are no automatic tests.",
                            "请通过全部业务样例。无自动样例或绑定工具时，请先完成一次预览。",
                          )
                    }}
                  </p>
                  <template v-if="!dirty"
                    ><template v-for="r in proof.filter(Boolean)" :key="r!.id"
                      ><article class="surface stack">
                        <strong>{{ showInput(r!.input) }}</strong><RunResult
                          :run="r!"
                        /></article></template
                  ></template>
                  <a-checkbox
                    v-model:checked="reviewed"
                    :disabled="!ready || busy"
                    >{{
                      t(
                        "I reviewed the runs and changes",
                        "我已核对试跑结果和本次变更",
                      )
                    }}</a-checkbox
                  >
                  <a-button
                    type="primary"
                    :disabled="!ready || !reviewed || busy"
                    @click="perform(() => publish())"
                    >{{ t("Prepare snapshot", "确认并准备发布快照") }}</a-button
                  >
                </section>
              </div>
            </template>
            <template v-else-if="tab === 'versions'">
              <h2>{{ t("Versions & releases", "版本与发布") }}</h2>
              <p v-if="!releases.length">
                {{
                  t(
                    "No snapshots yet. Review a draft to prepare one.",
                    "尚无快照，请前往发布评审。",
                  )
                }}
              </p>
              <article
                class="surface stack"
                v-for="r in releases"
                :key="r.version"
              >
                <div class="line">
                  <strong>v{{ r.version }} · {{ r.spec.name }}</strong
                  ><span class="tag green" v-if="r.version === agent?.active">{{
                    t("Live", "已激活")
                  }}</span
                  ><a-button
                    v-else
                    type="primary"
                    :disabled="dirty || busy"
                    @click="
                      version = r.version;
                      dialog = 'activate';
                    "
                    >{{ t("Activate", "激活") }} v{{ r.version }}</a-button
                  >
                </div>
                <div v-if="demo && r.version === agent?.active" class="flow">
                  <a-button type="primary" @click="demoChat = true"
                    ><MessageSquareText />{{
                      t("Start chat", "开始会话")
                    }}</a-button
                  >
                  <small>{{
                    t(
                      "This version is live in this browser only.",
                      "此版本仅在当前浏览器生效。",
                    )
                  }}</small>
                </div>
                <small
                  >{{ when(r.created) }} · {{ r.model || "QuickJS" }}</small
                >
                <details>
                  <summary>{{ t("Snapshot", "版本内容") }}</summary>
                  <pre>{{ JSON.stringify(r.spec, null, 2) }}</pre>
                </details>
                <button class="link" @click="download(r.spec)">
                  <Download />{{ t("Export", "导出") }}
                </button>
              </article>
            </template>
          </fieldset>
        </div>
      </section>
    </div>
    <Live
      v-if="demo && demoChat && agent"
      :agent="agent"
      @close="demoChat = false"
    />
    <Popup
      v-if="dialog === 'attachment'"
      :title="t('Attach a document', '添加文本附件')"
      @close="
        dialog = '';
        error = '';
      "
    >
      <div class="stack">
        <FileDrop :apply="attach" />
        <p>
          {{
            t(
              "The text stays local until you send your message. Remove any secrets first.",
              "发送消息时会将文件正文一并发给模型，请先移除敏感信息。",
            )
          }}
        </p>
      </div>
    </Popup>
    <Popup
      v-else-if="dialog === 'recent'"
      :title="t('Recent tasks', '最近任务')"
      @close="dialog = ''"
    >
      <a-button :disabled="busy" @click="perform(() => hydrate())"
        ><Plus />{{ t("New task", "新建任务") }}</a-button
      >
      <button
        class="job line"
        v-for="p in ws.projects"
        :key="p.id"
        @click="
          perform(() =>
            hydrate(
              ws.agents.find((a) => a.id === p.agent),
              p.id,
            ),
          )
        "
      >
        {{ p.title }}<small>{{ when(p.updated) }} ↗</small>
      </button>
    </Popup>
    <Popup
      v-else-if="dialog"
      :layout="dialog === 'save' ? 'review' : undefined"
      :title="
        dialog === 'save'
          ? t('Review and save', '核对并保存')
          : dialog === 'activate'
            ? t('Activate version', '激活版本') + ' v' + version
            : dialog === 'exit'
              ? t('Discard unsaved edits?', '放弃未保存的修改？')
              : t('Discard pending results?', '放弃待确认的成果？')
      "
      @close="
        dialog = '';
        error = '';
      "
    >
      <template v-if="dialog === 'save' && bundle"
        ><p>
          {{
            t(
              "Save all listed drafts together. Nothing will be published.",
              "一次保存下列全部内容，不会自动发布应用。",
            )
          }}
        </p>
        <Proposal :bundle="bundle" :agent="agent" expanded
      /></template>
      <p v-if="dialog === 'activate'">
        {{
          t(
            "New chats will use this version. Existing conversations keep their version.",
            "新会话将使用此版本，已有会话保持原版本。",
          )
        }}
      </p>
      <template #footer
        ><a-button autofocus :disabled="busy" @click="dialog = ''">{{
          t("Cancel", "取消")
        }}</a-button>
        <a-button
          type="primary"
          :loading="busy"
          @click="
            dialog === 'exit'
              ? emit('close')
              : perform(() =>
                  dialog === 'activate'
                    ? publish(version)
                    : confirm(dialog === 'discard'),
                )
          "
          >{{
            dialog === "save"
              ? t("Confirm save", "确认保存")
              : t("Confirm", "确认")
          }}</a-button
        ></template
      >
    </Popup>
  </main>
</template>
<style scoped>
.demo-test-actions {
  --edge: -22px;
  position: sticky;
  bottom: var(--edge);
  margin-bottom: var(--edge);
  z-index: 1;
  padding: 10px 0;
  border-top: 1px solid var(--line);
  background: color-mix(in srgb, var(--muted) 30%, var(--card));
}
@media (max-width: 760px) {
  .demo-test-actions {
    --edge: -14px;
  }
}
</style>
