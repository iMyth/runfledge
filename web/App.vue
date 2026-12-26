<script setup lang="ts">
import {
  ref,
  computed,
  watchEffect,
  onMounted,
  nextTick,
  onUnmounted,
} from "vue";
import {
  Boxes,
  Activity,
  BookOpen,
  Settings2,
  Plus,
  ArrowUpRight,
  Download,
  Upload,
  Globe,
  LogOut,
  Sparkles,
  Code2,
  SlidersHorizontal,
  History,
  FlaskConical,
  Play,
  Send,
  FileText,
  Tags,
  Link2,
  Box,
  Trash2,
  ChevronRight,
  Terminal,
  RefreshCw,
  Check,
  ArrowRight,
} from "@lucide/vue";
import {
  type Spec,
  type Agent,
  type Release,
  type Run,
  initial,
  specSchema,
} from "../shared/spec.ts";
import { t, zh, api, running, copy, download } from "./client.ts";
import RunResult from "./RunResult.vue";

type Workspace = {
  agents: Agent[];
  skills: Spec["skills"];
  model: string | null;
  tools: string[];
};
const workspace = ref<Workspace>({
  agents: [],
  skills: [],
  model: null,
  tools: [],
});
const session = ref<{ setup: boolean; loggedIn: boolean }>();
const password = ref(""),
  busy = ref(false),
  error = ref(""),
  notice = ref("");
const page = ref("studio"),
  tab = ref("config"),
  current = ref<Agent>(),
  spec = ref<Spec>(copy(initial));
const releases = ref<Release[]>([]),
  history = ref<Run[]>([]),
  results = ref<Run[]>([]);
const goal = ref(""),
  input = ref(""),
  target = ref<"draft" | "live">("draft"),
  args = ref("{}");
const skill = ref({ name: "", text: "" });
const modal = ref<HTMLDialogElement>(),
  action = ref(""),
  version = ref(0),
  chosen = ref<Agent>();
const importFile = ref<HTMLInputElement>();
const tabs = computed(() => [
  { id: "config", label: t("Configure", "配置"), icon: SlidersHorizontal },
  { id: "source", label: t("Code", "源码"), icon: Code2 },
  { id: "tests", label: t("Tests", "测试"), icon: FlaskConical },
  { id: "releases", label: t("Versions", "版本"), icon: History },
]);
const pages = computed(() => [
  { id: "studio", label: t("Agents", "智能体"), icon: Boxes },
  { id: "skills", label: t("Skills", "技能库"), icon: BookOpen },
  { id: "runs", label: t("Run history", "运行记录"), icon: Activity },
  { id: "settings", label: t("Connections", "连接设置"), icon: Settings2 },
]);
const root = computed(() => "agents/" + current.value?.id);
const dirty = computed(
  () =>
    !!current.value &&
    JSON.stringify(spec.value) !== JSON.stringify(current.value.spec),
);
const live = computed(() =>
  releases.value.find((v) => v.version === current.value?.active),
);
const preview = computed(() =>
  target.value === "draft" ? spec.value : live.value?.spec,
);
const icon = (name: string) =>
  name === "Release notes"
    ? FileText
    : name === "Issue triage"
      ? Tags
      : name === "Link collector"
        ? Link2
        : Box;
const heading = computed(
  () => pages.value.find((p) => p.id === page.value)?.label,
);
const activeRuns = computed(() => results.value.some(running));
const streams = new Map<string, EventSource>();
function clearStreams() {
  streams.forEach((s) => s.close());
  streams.clear();
}
onUnmounted(clearStreams);
watchEffect(() => {
  document.documentElement.lang = zh.value ? "zh-CN" : "en";
  document.title =
    (session.value?.loggedIn ? heading.value : t("Welcome", "欢迎")) +
    " · RunFledge";
  localStorage.setItem("lang", document.documentElement.lang);
});
async function act(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await fn();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function openDialog(type: string) {
  action.value = type;
  error.value = "";
  notice.value = "";
  nextTick(() => modal.value?.showModal());
}
async function load() {
  workspace.value = await api("workspace");
}
async function select(agent: Agent) {
  const versions = await api<Release[]>("agents/" + agent.id + "/releases");
  clearStreams();
  current.value = agent;
  spec.value = copy(agent.spec);
  releases.value = versions;
  results.value = [];
  input.value = spec.value.tests[0]?.input || "";
  target.value = "draft";
  args.value = "{}";
  page.value = "studio";
  tab.value = "config";
  goal.value = "";
}
function choose(agent: Agent) {
  if (busy.value) return;
  if (current.value?.id === agent.id) {
    go("studio");
    return;
  }
  if (dirty.value) {
    chosen.value = agent;
    openDialog("discard");
  } else act(() => select(agent));
}
async function start() {
  session.value = await api("session");
  if (!session.value?.loggedIn) return;
  await load();
  if (workspace.value.agents.length) await select(workspace.value.agents[0]);
}
onMounted(() => act(start));
async function signIn() {
  await api(session.value?.setup ? "setup" : "login", {
    password: password.value,
  });
  password.value = "";
  await start();
}
function go(id: string) {
  act(async () => {
    if (id === "runs") history.value = await api("runs");
    page.value = id;
    await nextTick();
    document.querySelector<HTMLElement>("main h1")?.focus();
  });
}
async function refreshAgent(agent: Agent) {
  current.value = agent;
  spec.value = copy(agent.spec);
  workspace.value.agents = workspace.value.agents.map((a) =>
    a.id === agent.id ? agent : a,
  );
}
async function save() {
  if (dirty.value)
    await refreshAgent(
      await api(
        root.value,
        { spec: spec.value, revision: current.value!.revision },
        "PUT",
      ),
    );
  notice.value = t("Draft saved", "草稿已保存");
}
async function create(value: Spec) {
  const agent = await api<Agent>("agents", value);
  workspace.value.agents.unshift(agent);
  await select(agent);
}
async function readFile(event: Event, type: string) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  field.value = "";
  if (!file) return;
  if (file.size > 1000000) throw Error("File exceeds 1 MB");
  const text = await file.text();
  if (type === "skill") {
    skill.value = { name: file.name.replace(/\.md$/i, ""), text };
    return;
  }
  const parsed = specSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw Error(t("Invalid agent file", "智能体格式错误"));
  await create(parsed.data);
  modal.value?.close();
}
async function release(activate?: number) {
  await save();
  const agent = await api<Agent>(root.value + "/releases", {
    revision: current.value!.revision,
    activate,
  });
  await refreshAgent(agent);
  releases.value = await api(root.value + "/releases");
  notice.value = t("Live version", "已上线版本") + " v" + agent.active;
}
function track(id: string) {
  const source = new EventSource("/api/runs/" + id + "/events");
  streams.set(id, source);
  source.onmessage = (event) => {
    if (streams.get(id) !== source) return;
    const run = JSON.parse(event.data) as Run;
    results.value = results.value.map((r) => (r.id === id ? run : r));
    if (!running(run)) {
      source.close();
      streams.delete(id);
    }
  };
  source.onerror = () => {
    if (source.readyState === EventSource.CLOSED) {
      streams.delete(id);
      results.value = results.value.filter((r) => r.id !== id);
      error.value = t(
        "Stream interrupted. Check run history.",
        "连接已中断，请查看运行记录。",
      );
    }
  };
}
async function launch(test = false) {
  if (test || target.value === "draft") await save();
  const tool = preview.value?.tool;
  const { ids } = await api<{ ids: string[] }>(root.value + "/runs", {
    target: test ? "test" : target.value,
    revision: current.value!.revision,
    input: test ? undefined : input.value,
    approval:
      !test && tool ? { tool, arguments: JSON.parse(args.value) } : undefined,
  });
  notice.value = "";
  clearStreams();
  results.value = await Promise.all(ids.map((id) => api<Run>("runs/" + id)));
  results.value.filter(running).forEach((r) => track(r.id));
}
async function confirm() {
  switch (action.value) {
    case "new":
      await create(
        goal.value.trim()
          ? await api<Spec>("design", { goal: goal.value })
          : copy(initial),
      );
      break;
    case "revise":
      spec.value = await api("design", {
        goal: goal.value,
        current: spec.value,
      });
      goal.value = "";
      target.value = "draft";
      tab.value = "config";
      notice.value = t(
        "Review the suggested draft before saving.",
        "请检查 AI 草稿，再保存。",
      );
      break;
    case "publish":
      await release();
      break;
    case "rollback":
      await release(version.value);
      break;
    case "discard":
      await select(chosen.value!);
      break;
    case "tool":
      await launch();
      break;
    case "logout":
      await api("logout", {});
      current.value = undefined;
      location.reload();
      return;
  }
  modal.value?.close();
}
const dialogTitles = computed<Record<string, string>>(() => ({
  new: t("New agent", "新建智能体"),
  revise: t("Edit with AI", "用 AI 编辑"),
  publish: t("Publish this draft?", "发布当前草稿？"),
  rollback: t("Activate version", "激活版本") + " v" + version.value + "?",
  discard: t("Discard unsaved edits?", "放弃未保存的修改？"),
  tool: t("Approve tool call", "确认工具调用"),
  logout: t("Sign out?", "退出登录？"),
}));
function attach(item: Spec["skills"][number]) {
  const list = spec.value.skills;
  const index = list.findIndex((s) => s.name === item.name);
  if (index === -1) list.push(copy(item));
  else list.splice(index, 1);
}
async function saveSkill() {
  await api("skills", skill.value);
  await load();
  skill.value = { name: "", text: "" };
  notice.value = t(
    "Skill saved. Attached copies stay unchanged.",
    "技能已保存，已绑定的副本保持原样。",
  );
}
window.addEventListener("beforeunload", (e) => {
  if (dirty.value) {
    e.preventDefault();
    e.returnValue = true;
  }
});
</script>
<template>
  <div class="gate" v-if="!session?.loggedIn">
    <form class="panel login" @submit.prevent="act(signIn)">
      <div class="brand">
        <img src="/wing.svg" width="36" height="36" alt="" />RunFledge
      </div>
      <template v-if="session">
        <h1>
          {{
            session.setup
              ? t("Create your workspace", "创建工作空间")
              : t("Welcome back", "欢迎回来")
          }}
        </h1>
        <label for="password">{{ t("Owner password", "管理员密码") }}</label>
        <input
          id="password"
          v-model="password"
          required
          minlength="12"
          maxlength="256"
          type="password"
          :autocomplete="session.setup ? 'new-password' : 'current-password'"
          aria-describedby="minimum"
        />
        <p id="minimum" class="hint">
          {{
            t(
              "At least 12 characters. Keep this password safe.",
              "至少 12 个字符，请妥善保管。",
            )
          }}
        </p>
        <button class="primary" :disabled="busy">
          {{
            session.setup ? t("Get started", "开始使用") : t("Sign in", "登录")
          }}
          <ArrowRight />
        </button>
      </template>
      <p role="alert" v-if="error">{{ error }}</p>
      <button type="button" class="bare" @click="zh = !zh">
        <Globe />{{ t("中文", "English") }}
      </button>
    </form>
  </div>
  <div v-else class="frame">
    <aside>
      <div class="brand">
        <img src="/wing.svg" width="32" height="32" alt="" />RunFledge
      </div>
      <nav :aria-label="t('Workspace', '工作空间')">
        <button
          v-for="p in pages"
          :key="p.id"
          :aria-current="p.id === page ? 'page' : undefined"
          @click="go(p.id)"
        >
          <component :is="p.icon" />{{ p.label }}
        </button>
      </nav>
      <div class="caption row">
        {{ t("My agents", "我的智能体")
        }}<button
          :disabled="busy || dirty"
          :aria-label="t('New agent', '新建智能体')"
          @click="
            goal = '';
            openDialog('new');
          "
        >
          <Plus />
        </button>
      </div>
      <div class="agents">
        <button
          v-for="a in workspace.agents"
          :key="a.id"
          :class="{ selected: current?.id === a.id && page === 'studio' }"
          @click="choose(a)"
        >
          <component :is="icon(a.spec.name)" /><span>{{ a.spec.name }}</span
          ><i v-if="a.active" :aria-label="t('Live', '已发布')"></i>
        </button>
      </div>
      <div class="bottom">
        <button @click="zh = !zh"><Globe />{{ t("中文", "English") }}</button>
        <button @click="openDialog('logout')">
          <LogOut />{{ t("Sign out", "退出登录") }}
        </button>
      </div>
    </aside>
    <main>
      <header class="row">
        <div class="row crumbs">
          <span>{{ t("Workspace", "工作空间") }}</span
          ><ChevronRight />{{ heading }}
        </div>
        <button
          class="outline"
          @click="
            goal = '';
            openDialog('new');
          "
          :disabled="busy || dirty"
        >
          <Plus />{{ t("New agent", "新建智能体") }}
        </button>
      </header>
      <div class="content">
        <p v-if="error && !modal?.open" role="alert">{{ error }}</p>
        <div v-if="notice" role="status"><Check />{{ notice }}</div>
        <template v-if="page === 'studio' && current">
          <div class="title row">
            <div class="identity">
              <span class="symbol"
                ><component :is="icon(current.spec.name)"
              /></span>
              <div>
                <div class="inline">
                  <h1 tabindex="-1">{{ current.spec.name }}</h1>
                  <span class="badge" :class="{ passed: current.active }">{{
                    current.active
                      ? "Live · v" + current.active
                      : t("Draft", "草稿")
                  }}</span>
                </div>
                <p>
                  {{
                    current.spec.description ||
                    t(
                      "Configure your agent and try a sample input.",
                      "配置智能体，输入样例试跑。",
                    )
                  }}
                </p>
              </div>
            </div>
            <div class="inline">
              <button
                class="outline"
                :aria-label="t('Export JSON', '导出 JSON')"
                @click="download(spec)"
              >
                <Download />
              </button>
              <button
                class="outline"
                :disabled="busy || !dirty"
                @click="act(save)"
              >
                {{ t("Save draft", "保存草稿") }}
              </button>
              <button
                class="primary"
                :disabled="busy"
                @click="openDialog('publish')"
              >
                <Send />{{ t("Publish", "发布") }}
              </button>
            </div>
          </div>
          <div class="grid">
            <section class="panel editor">
              <div class="tabs">
                <button
                  v-for="item in tabs"
                  :key="item.id"
                  :aria-pressed="tab === item.id"
                  @click="tab = item.id"
                >
                  <component :is="item.icon" />{{ item.label }}
                </button>
              </div>
              <fieldset :disabled="busy">
                <div class="pad" v-if="tab === 'config'">
                  <div class="row">
                    <h2>{{ t("Agent setup", "智能体设置") }}</h2>
                    <button
                      v-if="workspace.model"
                      class="soft"
                      @click="
                        goal = '';
                        openDialog('revise');
                      "
                    >
                      <Sparkles />{{ t("Edit with AI", "用 AI 编辑") }}
                    </button>
                    <button v-else class="soft" @click="go('settings')">
                      <Sparkles />{{ t("Connect AI", "连接模型")
                      }}<ArrowUpRight />
                    </button>
                  </div>
                  <label for="name">{{ t("Name", "名称") }}</label><input
                    id="name"
                    v-model="spec.name"
                    maxlength="80"
                  />
                  <label for="desc">{{ t("Description", "描述") }}</label><input
                    id="desc"
                    v-model="spec.description"
                    maxlength="240"
                  />
                  <label for="mode">{{ t("Execution", "执行方式") }}</label>
                  <select id="mode" v-model="spec.mode">
                    <option value="local">
                      {{ t("TypeScript only · Local", "仅 TypeScript · 本地") }}
                    </option>
                    <option value="model">
                      TypeScript →
                      {{
                        workspace.model ||
                        t("Model (not configured)", "模型（未配置）")
                      }}
                    </option>
                  </select>
                  <template v-if="spec.mode === 'model'">
                    <label for="prompt">{{
                      t("Instructions", "系统指令")
                    }}</label><textarea
                      id="prompt"
                      v-model="spec.instructions"
                      rows="6"
                    ></textarea>
                    <h3>Skills</h3>
                    <p
                      v-if="!workspace.skills.length && !spec.skills.length"
                      class="hint"
                    >
                      {{
                        t(
                          "Add a Markdown skill in Skills.",
                          "在技能库添加 Markdown 技能。",
                        )
                      }}
                    </p>
                    <div class="inline wrap">
                      <button
                        v-for="item in spec.skills"
                        :key="item.name"
                        class="soft"
                        @click="attach(item)"
                      >
                        <Check />{{ item.name }} ×
                      </button>
                      <button
                        v-for="item in workspace.skills.filter(
                          (s) => !spec.skills.some((a) => a.name === s.name),
                        )"
                        :key="item.name"
                        class="outline"
                        @click="attach(item)"
                      >
                        <Plus />{{ item.name }}
                      </button>
                    </div>
                  </template>
                  <div v-else class="note">
                    <Code2 />
                    <div>
                      <strong>{{ t("Local transform", "本地转换") }}</strong>
                      <p>
                        {{
                          t(
                            "Edit the TypeScript function in Code. No model key required.",
                            "在源码页编辑 TypeScript 函数，无需模型密钥。",
                          )
                        }}
                      </p>
                    </div>
                  </div>
                  <label for="tool">{{ t("MCP tool", "MCP 工具") }}</label>
                  <select id="tool" v-model="spec.tool">
                    <option :value="null">{{ t("None", "无") }}</option>
                    <option v-for="name in workspace.tools" :key="name">
                      {{ name }}
                    </option>
                    <option
                      v-if="spec.tool && !workspace.tools.includes(spec.tool)"
                      :value="spec.tool"
                    >
                      {{ spec.tool }} · unavailable
                    </option>
                  </select>
                </div>
                <div v-else-if="tab === 'source'" class="pad">
                  <label for="code">transform.ts</label>
                  <p class="hint">
                    {{
                      t(
                        "Return a string. Runs before any model call. No imports, network or file access.",
                        "返回字符串。在模型调用之前执行，不支持导入、网络和文件读写。",
                      )
                    }}
                  </p>
                  <textarea
                    class="code"
                    v-model="spec.source"
                    id="code"
                    rows="20"
                    spellcheck="false"
                  ></textarea>
                </div>
                <div v-else-if="tab === 'tests'" class="pad">
                  <div class="row">
                    <h2>{{ t("Test cases", "测试样例") }}</h2>
                    <button
                      class="outline"
                      :disabled="spec.tests.length >= 10"
                      @click="spec.tests.push({ input: '', contains: '' })"
                    >
                      <Plus />{{ t("Add case", "新增") }}
                    </button>
                  </div>
                  <div class="case" v-for="(sample, i) in spec.tests" :key="i">
                    <div class="row">
                      <strong>{{ t("Case", "样例") }} {{ i + 1 }}</strong
                      ><button
                        class="bare"
                        :aria-label="t('Remove case ', '移除样例 ') + (i + 1)"
                        @click="spec.tests.splice(i, 1)"
                      >
                        <Trash2 />
                      </button>
                    </div>
                    <label :for="'case' + i">{{
                      t("Input", "输入")
                    }}</label><textarea
                      :id="'case' + i"
                      v-model="sample.input"
                      rows="3"
                    ></textarea>
                    <label :for="'match' + i">{{
                      t("Output contains", "输出包含")
                    }}</label><textarea
                      :id="'match' + i"
                      v-model="sample.contains"
                      rows="2"
                    ></textarea>
                  </div>
                  <p v-if="spec.tool" class="hint">
                    {{
                      t(
                        "Tests cannot call external tools.",
                        "测试禁止调用外部工具。",
                      )
                    }}
                  </p>
                  <button
                    class="primary wide"
                    :disabled="activeRuns || !!spec.tool || !spec.tests.length"
                    @click="act(() => launch(true))"
                  >
                    <FlaskConical />{{ t("Save & run tests", "保存并测试") }}
                  </button>
                </div>
                <div v-else class="pad">
                  <h2>{{ t("Release history", "发布历史") }}</h2>
                  <p v-if="!releases.length">
                    {{
                      t(
                        "Publish your first version to create a snapshot.",
                        "发布第一个版本以生成快照。",
                      )
                    }}
                  </p>
                  <div v-for="r in releases" :key="r.version" class="case">
                    <div class="row">
                      <strong>v{{ r.version }} · {{ r.spec.name }}</strong>
                      <button
                        class="outline"
                        @click="download(r.spec)"
                        :aria-label="'Export v' + r.version"
                      >
                        <Download />
                      </button>
                    </div>
                    <p>
                      {{ new Date(r.created).toLocaleString() }} ·
                      {{ r.model || "QuickJS" }}
                    </p>
                    <button
                      v-if="r.version !== current.active"
                      class="outline"
                      @click="
                        version = r.version;
                        openDialog('rollback');
                      "
                    >
                      {{ t("Activate", "激活") }}</button><span
                      v-else
                      class="badge passed"
                      >Live</span
                    >
                  </div>
                </div>
              </fieldset>
            </section>
            <section class="panel playground">
              <div class="row panelhead">
                <h2><Terminal />{{ t("Playground", "试运行") }}</h2>
                <select
                  v-model="target"
                  :aria-label="t('Run target', '运行版本')"
                >
                  <option value="draft">{{ t("Draft", "草稿") }}</option>
                  <option v-if="live" value="live">
                    Live v{{ live.version }}
                  </option>
                </select>
              </div>
              <div class="pad">
                <div class="row">
                  <label for="input">{{ t("Input", "输入") }}</label>
                  <button
                    class="link"
                    v-if="preview?.tests.length"
                    @click="input = preview.tests[0].input"
                  >
                    {{ t("Load sample", "载入样例") }}
                  </button>
                </div>
                <textarea
                  v-model="input"
                  id="input"
                  rows="5"
                  :placeholder="t('Enter your input…', '请输入内容…')"
                ></textarea>
                <template v-if="preview?.tool"
                  ><label for="args">{{ preview.tool }} · JSON</label
                  ><textarea id="args" v-model="args"></textarea>
                </template>
                <button
                  class="ink wide"
                  :disabled="busy || activeRuns || !input.trim()"
                  @click="
                    preview?.tool ? openDialog('tool') : act(() => launch())
                  "
                >
                  <Play />{{
                    dirty && target === "draft"
                      ? t("Save & run", "保存并运行")
                      : t("Run agent", "运行智能体")
                  }}
                </button>
                <h3>{{ t("Output", "输出") }}</h3>
                <div class="empty" v-if="!results.length">
                  <Terminal />
                  <p>
                    {{
                      t(
                        "Run the agent to see its output.",
                        "运行智能体后在这里查看结果。",
                      )
                    }}
                  </p>
                </div>
                <div v-else aria-live="polite">
                  <RunResult v-for="run in results" :key="run.id" :run="run" />
                </div>
              </div>
            </section>
          </div>
        </template>
        <template v-else-if="page === 'runs'">
          <div class="title row">
            <h1 tabindex="-1">{{ heading }}</h1>
            <button class="outline" @click="go('runs')">
              <RefreshCw />{{ t("Refresh", "刷新") }}
            </button>
          </div>
          <p v-if="!history.length">
            {{
              t(
                "Run an agent to start recording history.",
                "运行智能体后可查看记录。",
              )
            }}
          </p>
          <details class="panel log" v-for="run in history" :key="run.id">
            <summary>
              {{ run.name }} · {{ new Date(run.created).toLocaleString() }} ·
              {{ run.status }}
            </summary>
            <p>{{ run.input }}</p>
            <RunResult :run="run" />
          </details>
        </template>
        <template v-else-if="page === 'skills'">
          <h1 tabindex="-1" class="title">{{ heading }}</h1>
          <div class="grid">
            <form class="panel pad" @submit.prevent="act(saveSkill)">
              <h2>{{ t("Markdown skill", "Markdown 技能") }}</h2>
              <p>
                {{
                  t(
                    "Attach a copy to a model agent. Saving the same name updates the library.",
                    "模型智能体可以绑定技能副本。同名保存会更新技能库。",
                  )
                }}
              </p>
              <input
                type="file"
                accept=".md,.txt"
                aria-label="Import Markdown"
                @change="act(() => readFile($event, 'skill'))"
              />
              <label for="skill">{{ t("Name", "名称") }}</label><input
                id="skill"
                required
                v-model="skill.name"
              />
              <label for="text">{{ t("Instructions", "指令") }}</label><textarea
                id="text"
                rows="8"
                required
                v-model="skill.text"
              ></textarea>
              <button class="primary wide" :disabled="busy">
                {{ t("Save skill", "保存技能") }}
              </button>
            </form>
            <div class="panel pad">
              <h2>{{ t("Library", "技能库") }}</h2>
              <p v-if="!workspace.skills.length">
                {{ t("No skills yet.", "暂无技能。") }}
              </p>
              <button
                class="outline wide"
                v-for="item in workspace.skills"
                :key="item.name"
                @click="skill = copy(item)"
              >
                {{ item.name }}
              </button>
            </div>
          </div>
        </template>
        <template v-else-if="page === 'settings'"
          ><h1 tabindex="-1" class="title">{{ heading }}</h1>
          <div class="panel pad">
            <h2>
              OpenAI-compatible ·
              {{ workspace.model || t("Disconnected", "未连接") }}
            </h2>
            <p>
              {{
                t(
                  "Configure OPENAI_BASE_URL, OPENAI_MODEL and OPENAI_API_KEY in .env on the host. Model runs send input and attached skills to that provider.",
                  "在服务端 .env 配置 OPENAI_BASE_URL、OPENAI_MODEL 和 OPENAI_API_KEY。模型运行会将输入和绑定技能发给该服务。",
                )
              }}
            </p>
            <h2>
              MCP ·
              {{ workspace.tools.join(", ") || t("Disconnected", "未连接") }}
            </h2>
            <p>
              {{
                t(
                  "Set MCP_URL and a comma-separated MCP_TOOLS allowlist. Each run requires approval.",
                  "设置 MCP_URL 与逗号分隔的 MCP_TOOLS 白名单。每次调用都需要确认。",
                )
              }}
            </p>
            <p>
              {{ t("After editing .env, run", "修改 .env 后执行") }}
              <code>docker compose up -d</code>
            </p>
            <a
              href="https://github.com/iMyth/runfledge#connections"
              target="_blank"
              rel="noreferrer"
              >{{ t("Connection guide", "连接指南") }} ↗</a
            >
          </div></template
        >
      </div>
    </main>
    <dialog
      ref="modal"
      aria-labelledby="dialog-title"
      @cancel="busy && $event.preventDefault()"
    >
      <form @submit.prevent="act(confirm)">
        <h1 id="dialog-title">{{ dialogTitles[action] }}</h1>
        <template v-if="action === 'new' || action === 'revise'">
          <template v-if="workspace.model">
            <label for="goal">{{
              t("Describe the task for AI", "描述需求")
            }}</label><textarea
              id="goal"
              v-model="goal"
              rows="5"
              :required="action === 'revise'"
              autofocus
            ></textarea>
            <p>
              {{
                t(
                  "The request and current definition go to",
                  "需求与当前配置会发送到",
                )
              }}
              {{ workspace.model }}.
            </p></template
          >
          <p v-else>
            {{
              t(
                "Start with a local TypeScript function or import JSON. To generate with AI, configure a model in Connections.",
                "从本地 TypeScript 函数开始，或导入 JSON。在连接设置配置模型后即可使用 AI 创建。",
              )
            }}
          </p>
          <template v-if="action === 'new'"
            ><input
              hidden
              ref="importFile"
              type="file"
              accept=".json"
              @change="act(() => readFile($event, 'agent'))"
            />
            <button
              type="button"
              class="outline"
              :disabled="busy"
              @click="importFile?.click()"
            >
              <Upload />{{ t("Import JSON", "导入 JSON") }}
            </button></template
          >
        </template>
        <p v-if="action === 'publish' || action === 'rollback'">
          {{
            t(
              "This saves your draft and switches the version used for new live runs. Existing runs keep their snapshots.",
              "将保存草稿并切换新任务使用的线上版本。已有任务保留原快照。",
            )
          }}
        </p>
        <p v-if="action === 'tool'">
          {{
            t(
              "Send these arguments once. This may change external data.",
              "本次将发送以下参数，可能更改外部数据。",
            )
          }}
          {{ preview?.tool }} · {{ args }}
        </p>
        <p v-if="action === 'logout' && dirty">
          {{ t("Unsaved changes will be lost.", "未保存的修改会丢失。") }}
        </p>
        <p role="alert" v-if="error">{{ error }}</p>
        <div class="inline actions">
          <button
            type="button"
            class="outline"
            :disabled="busy"
            @click="modal?.close()"
            autofocus
          >
            {{ t("Cancel", "取消") }}
          </button>
          <button class="primary" :disabled="busy">
            {{
              busy
                ? t("Working…", "处理中…")
                : action === "new" && !goal.trim()
                  ? t("Create blank", "创建空白智能体")
                  : t("Confirm", "确认")
            }}
          </button>
        </div>
      </form>
    </dialog>
  </div>
</template>
