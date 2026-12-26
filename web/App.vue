<script setup lang="ts">
import {
  computed,
  ref,
  watch,
  watchEffect,
  nextTick,
  onMounted,
  onUnmounted,
  defineAsyncComponent,
} from "vue";
import {
  ConfigProvider,
  Tooltip as ATooltip,
  theme,
  Button as AButton,
  Dropdown as ADropdown,
  Menu as AMenu,
  MenuItem as AMenuItem,
} from "ant-design-vue";
import {
  LayoutDashboard,
  Sparkles,
  Bot,
  Boxes,
  PanelLeft,
  Search,
  Languages,
  Maximize,
  RefreshCw,
  LogOut,
  RotateCcw,
  ChevronDown,
  ChevronsLeft,
  X,
  History,
  BookOpen,
  Sun,
  Moon,
  Plug,
  FileText,
  ScrollText,
  Settings2,
} from "@lucide/vue";
import type { Agent, Run, Item } from "../shared/spec.ts";
import { api, demo, zh, t, download, showInput } from "./client.ts";
import {
  ws,
  modals,
  records,
  perform,
  busy,
  error,
  reload,
  kinds,
  when,
  message,
  type Open,
} from "./state.ts";
import { dark, toggleTheme } from "./theme.ts";
import type { LocalFile } from "./files.ts";
import type { Spec } from "../shared/spec.ts";
import { Input as AInput } from "ant-design-vue";
import Desk from "./Desk.vue";
const Library = defineAsyncComponent(() => import("./Library.vue"));
import Live from "./Live.vue";
import Popup from "./Popup.vue";
const FileDrop = defineAsyncComponent(() => import("./FileDrop.vue"));
const MenuSearch = defineAsyncComponent(() => import("./MenuSearch.vue"));
const DemoIntro = demo
  ? defineAsyncComponent(() => import("./demo/Intro.vue"))
  : null;
const Studio = defineAsyncComponent(() => import("./Studio.vue"));
const logo = import.meta.env.BASE_URL + "wing.svg";
const windowWidth = () => window.innerWidth;
const session = ref<{ setup: boolean; loggedIn: boolean }>(),
  password = ref("");
const page = ref("hub"),
  tabs = ref(["hub"]),
  filter = ref(""),
  status = ref("all");
const resources = ref(false),
  collapsed = ref(localStorage.getItem("sidebar") === "compact"),
  mobile = ref(false);
const studio = ref<Open>(),
  live = ref<{ agent: Agent; run?: Run }>(),
  dialog = ref("");
const tabBar = ref<HTMLElement>(),
  menuButton = ref<HTMLButtonElement>(),
  sidebar = ref<HTMLElement>();
watch(collapsed, (value) =>
  localStorage.setItem("sidebar", value ? "compact" : "expanded"),
);
watch([page, studio, zh], async () => {
  await nextTick();
  tabBar.value
    ?.querySelector(".selected")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
});
function toggleMenu() {
  if (windowWidth() > 760) {
    collapsed.value = !collapsed.value;
    return;
  }
  collapsed.value = false;
  mobile.value = !mobile.value;
  if (mobile.value)
    nextTick(() =>
      sidebar.value?.querySelector<HTMLButtonElement>("nav button")?.focus(),
    );
}
function hideMenu() {
  mobile.value = false;
  nextTick(() => menuButton.value?.focus());
}
function toggleResources() {
  if (collapsed.value) {
    collapsed.value = false;
    resources.value = true;
  } else resources.value = !resources.value;
}
function scrollTabs(e: WheelEvent) {
  const el = tabBar.value;
  if (!el || e.deltaX || !e.deltaY || el.scrollWidth <= el.clientWidth) return;
  const old = el.scrollLeft;
  el.scrollLeft += e.deltaY;
  if (old !== el.scrollLeft) e.preventDefault();
}

const imported = ref<Spec>();
const shortcutLabel = /mac|iphone|ipad/i.test(navigator.platform)
  ? "⌘ K"
  : "Ctrl K";
const menu = computed(() => [
  {
    id: "hub",
    title: t("Workspace", "工作台"),
    icon: LayoutDashboard,
    desc: t(
      "Pick up a task or start a conversation with a live agent.",
      "继续最近的工作，或选择已发布的应用开始会话。",
    ),
  },
  { id: "studio", title: "Agent Studio", icon: Sparkles, desc: "" },
  {
    id: "agents",
    title: t("App development", "应用开发"),
    icon: Bot,
    desc: t(
      "Build, test and release your agents.",
      "组合模型、工具与知识，发布可追溯的 Agent。",
    ),
  },
  {
    id: "runs",
    title: t("Conversations & tasks", "会话与任务"),
    icon: History,
    desc: t(
      "Reopen a conversation or inspect a test run.",
      "查看最近 50 次运行，继续已发布的会话。",
    ),
  },
]);
const library = computed(() =>
  (Object.keys(kinds.value) as Item["kind"][]).map((id) => ({
    id,
    title: kinds.value[id],
    icon: {
      knowledge: BookOpen,
      skill: ScrollText,
      mcp: Plug,
      prompt: FileText,
    }[id],
    desc: t(
      "Maintain resources manually. Attached copies stay pinned.",
      "手动管理资源。更新不会改写应用已绑定的副本。",
    ),
  })),
);
const links = computed(() => [
  ...menu.value,
  ...library.value,
  {
    id: "settings",
    title: t("Models and connections", "模型与连接"),
    desc: t("Configured on the server", "连接由服务端配置。"),
    icon: Settings2,
  },
]);
const link = (id: string) => links.value.find((l) => l.id === id)!;
const current = computed(() => link(page.value));
const kind = computed(() => library.value.find((r) => r.id === page.value)?.id);
const match = (s: string) =>
  s.toLowerCase().includes(filter.value.trim().toLowerCase());
const drafts = computed(() =>
  ws.value.projects.filter(
    (p) => p.proposing && !p.agent && match(p.title) && status.value !== "live",
  ),
);
const apps = computed(() =>
  ws.value.agents.filter(
    (a) =>
      match(a.spec.name + " " + a.spec.description) &&
      (status.value === "all" || !!a.active === (status.value === "live")),
  ),
);
async function init() {
  session.value = await api("session");
  if (session.value?.loggedIn) await reload();
}
async function signIn() {
  await api(session.value?.setup ? "setup" : "login", {
    password: password.value,
  });
  password.value = "";
  await init();
}
function open(options: Open = {}) {
  if (busy.value) return;
  dialog.value = "";
  mobile.value = false;
  error.value = "";
  message.value = "";
  studio.value = options;
}
function navigate(id: string) {
  if (busy.value) return;
  if (id === "studio") {
    open();
    return;
  }
  if (!tabs.value.includes(id)) tabs.value.push(id);
  page.value = id;
  filter.value = "";
  status.value = "all";
  mobile.value = false;
  error.value = "";
  message.value = "";
  if (kind.value || id === "settings") resources.value = true;
  if (["hub", "runs"].includes(id)) perform(reload);
}
function closeGroup(id: string, group: "others" | "right" | "all") {
  if (busy.value) return;
  const index = tabs.value.indexOf(id);
  tabs.value = tabs.value.filter(
    (key, i) =>
      key === "hub" ||
      (group === "others" && key === id) ||
      (group === "right" && i <= index),
  );
  if (!tabs.value.includes(page.value)) navigate(group === "all" ? "hub" : id);
}
function closeTab(id: string) {
  if (busy.value || id === "hub") return;
  tabs.value = tabs.value.filter((x) => x !== id);
  if (page.value === id) navigate(tabs.value.at(-1) || "hub");
}
function resume(run: Run) {
  const agent = ws.value.agents.find((a) => a.id === run.agent);
  if (agent && !busy.value) live.value = { agent, run };
}
function leave() {
  studio.value = undefined;
  live.value = undefined;
  perform(reload);
}
async function readAgent(file: LocalFile) {
  const { specSchema } = await import("../shared/spec.ts");
  let parsed;
  try {
    parsed = specSchema.parse(JSON.parse(file.text));
  } catch {
    throw Error(
      t(
        "Choose a valid RunFledge agent JSON file.",
        "请使用有效的 RunFledge 应用 JSON 文件。",
      ),
    );
  }
  imported.value = parsed;
}
async function importAgent() {
  if (!imported.value) return;
  const agent = await api<Agent>("agents", imported.value);
  dialog.value = "";
  imported.value = undefined;
  await reload();
  studio.value = { agent, manual: true, tab: "config" };
}
function searchMenu() {
  if (
    busy.value ||
    !session.value?.loggedIn ||
    studio.value ||
    document.querySelector("dialog[open]")
  )
    return;
  mobile.value = false;
  dialog.value = "search";
}
function chooseResult(id: string, query?: string) {
  dialog.value = "";
  navigate(id);
  if (query) filter.value = query;
}
function shortcut(e: KeyboardEvent) {
  if (e.key === "Escape" && mobile.value) {
    hideMenu();
    return;
  }
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === "k" &&
    session.value?.loggedIn &&
    !studio.value
  ) {
    e.preventDefault();
    searchMenu();
  }
}
async function logout() {
  await api("logout", {});
  location.reload();
}
function full() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
watchEffect(() => {
  document.documentElement.lang = zh.value ? "zh-CN" : "en";
  document.documentElement.dataset.theme = dark.value ? "dark" : "light";
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute("content", localStorage.getItem("theme") || "light dark");
  localStorage.setItem("lang", document.documentElement.lang);
  document.title =
    (studio.value ? "Agent Studio" : current.value.title) + " · RunFledge";
});
const desktop = window.matchMedia("(min-width:761px)");
function resize() {
  mobile.value = false;
}
onMounted(() => {
  perform(init);
  window.addEventListener("keydown", shortcut);
  desktop.addEventListener("change", resize);
});
onUnmounted(() => {
  window.removeEventListener("keydown", shortcut);
  desktop.removeEventListener("change", resize);
});
</script>
<template>
  <ConfigProvider
    :auto-insert-space-in-button="false"
    :theme="{
      algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
      token: {
        colorPrimary: '#0073e6',
        controlHeight: 34,
        colorBgElevated: dark ? '#23252a' : '#fff',
        colorTextPlaceholder: dark ? '#9699a2' : '#717783',
        colorBorder: dark ? '#41444b' : '#d7dce3',
        controlOutline: 'rgba(0,115,230,0.13)',
        borderRadius: 6,
        fontSize: 14,
        colorBgContainer: dark ? '#1c1e22' : '#fff',
      },
    }"
  >
    <div class="gate" v-if="demo && !session" role="status">
      {{ error || t("Opening demo…", "正在打开体验版…") }}
    </div>
    <div class="gate" v-else-if="!session?.loggedIn">
      <form class="login surface stack" @submit.prevent="perform(signIn)">
        <div class="brand">
          <img :src="logo" width="34" height="34" alt="" />RunFledge
        </div>
        <template v-if="session"
          ><h1>
            {{
              session.setup
                ? t("Create your workspace", "创建工作空间")
                : t("Welcome back", "欢迎回来")
            }}
          </h1>
          <label
            >{{ t("Owner password", "管理员密码")
            }}<input
              v-model="password"
              type="password"
              required
              minlength="12"
              maxlength="256"
              :autocomplete="
                session.setup ? 'new-password' : 'current-password'
              "
              aria-describedby="minimum"
          /></label>
          <p id="minimum">
            {{
              t(
                "At least 12 characters. Keep this password safe.",
                "至少 12 个字符，请妥善保管。",
              )
            }}
          </p>
          <a-button type="primary" html-type="submit" :loading="busy">{{
            session.setup ? t("Get started", "开始使用") : t("Sign in", "登录")
          }}</a-button></template
        >
        <p role="alert" v-if="error">{{ error }}</p>
        <button type="button" @click="zh = !zh">
          {{ t("中文", "English") }}
        </button>
      </form>
    </div>
    <Studio v-else-if="studio" :open="studio" @close="leave" />
    <div v-else class="shell" :class="{ collapsed, mobile }">
      <button
        class="scrim"
        tabindex="-1"
        :aria-label="t('Close menu', '关闭菜单')"
        @click="hideMenu"
      ></button>
      <aside ref="sidebar" class="sidebar" id="side-nav">
        <div class="brand">
          <img :src="logo" alt="" width="32" height="32" /><span
            >RunFledge</span
          >
        </div>
        <nav>
          <a-tooltip
            v-for="p of menu"
            :key="p.id"
            placement="right"
            :title="collapsed ? p.title : null"
            ><button
              :aria-label="p.title"
              :aria-current="page === p.id ? 'page' : undefined"
              @click="navigate(p.id)"
            >
              <component :is="p.icon" /><span>{{ p.title }}</span>
            </button></a-tooltip
          >
          <a-tooltip
            placement="right"
            :title="collapsed ? t('Resource center', '资源中心') : null"
            ><button
              :aria-expanded="resources"
              aria-controls="resource-list"
              :aria-label="t('Resource center', '资源中心')"
              @click="toggleResources"
            >
              <Boxes /><span>{{ t("Resource center", "资源中心") }}</span
              ><ChevronDown class="caret" /></button
          ></a-tooltip>
          <div
            id="resource-list"
            class="subnav"
            :inert="!resources"
            :class="{ expanded: resources }"
          >
            <div class="nested">
              <a-tooltip
                v-for="p of [...library, link('settings')]"
                :key="p.id"
                placement="right"
                :title="collapsed ? p.title : null"
                ><button
                  :aria-current="page === p.id ? 'page' : undefined"
                  :aria-label="p.title"
                  @click="navigate(p.id)"
                >
                  <component :is="p.icon" /><span>{{ p.title }}</span>
                </button></a-tooltip
              >
            </div>
          </div>
        </nav>
        <button
          class="icon fold"
          :aria-expanded="!collapsed"
          :aria-label="t('Toggle navigation', '折叠菜单')"
          @click="collapsed = !collapsed"
        >
          <ChevronsLeft />
        </button>
      </aside>
      <div class="body" :inert="mobile">
        <header class="line top">
          <div class="flow">
            <button
              ref="menuButton"
              class="icon"
              aria-controls="side-nav"
              :aria-label="t('Menu', '菜单')"
              @click="toggleMenu"
            >
              <PanelLeft /></button
            ><component :is="current.icon" />{{ current.title }}
          </div>
          <div class="flow">
            <button
              class="toolsearch"
              @click="searchMenu"
              :aria-label="t('Search menus', '搜索菜单')"
              aria-keyshortcuts="Meta+k Control+k"
            >
              <Search /><span>{{ t("Search", "搜索") }}</span
              ><kbd>{{ shortcutLabel }}</kbd>
            </button>
            <button
              class="icon"
              :aria-label="t('中文', 'English')"
              @click="zh = !zh"
            >
              <Languages /></button
            ><button
              class="icon"
              :aria-label="t('Theme', '主题')"
              @click="toggleTheme"
              :title="
                dark
                  ? t('Switch to light theme', '切换至浅色')
                  : t('Switch to dark theme', '切换至深色')
              "
            >
              <Sun v-if="dark" /><Moon v-else /></button
            ><button
              class="icon fullscreen"
              :aria-label="t('Fullscreen', '全屏')"
              @click="full"
            >
              <Maximize /></button
            ><button
              class="icon"
              :aria-label="
                demo ? t('Reset demo', '重置体验') : t('Sign out', '退出登录')
              "
              :title="
                demo ? t('Reset demo', '重置体验') : t('Sign out', '退出登录')
              "
              @click="dialog = 'logout'"
            >
              <RotateCcw v-if="demo" /><LogOut v-else /></button
            ><span class="avatar">RF</span>
          </div>
        </header>
        <nav
          ref="tabBar"
          class="tabs"
          @wheel="scrollTabs"
          :aria-label="t('Open pages', '打开的页面')"
        >
          <a-dropdown v-for="id of tabs" :key="id" :trigger="['contextmenu']">
            <div
              :class="{ selected: id === page }"
              @auxclick.middle.prevent="closeTab(id)"
            >
              <button
                :aria-current="id === page ? 'page' : undefined"
                @click="navigate(id)"
              >
                <component :is="link(id).icon" />{{ link(id).title }}</button
              ><button
                class="icon"
                v-if="id !== 'hub'"
                :aria-label="t('Close ', '关闭') + link(id).title"
                @click="closeTab(id)"
              >
                <X />
              </button>
            </div>
            <template #overlay
              ><a-menu>
                <a-menu-item :disabled="id === 'hub'" @click="closeTab(id)">{{
                  t("Close tab", "关闭当前标签")
                }}</a-menu-item>
                <a-menu-item
                  :disabled="tabs.at(-1) === id"
                  @click="closeGroup(id, 'right')"
                  >{{
                    t("Close tabs to the right", "关闭右侧标签")
                  }}</a-menu-item
                >
                <a-menu-item @click="closeGroup(id, 'others')">{{
                  t("Close other tabs", "关闭其他标签")
                }}</a-menu-item>
                <a-menu-item @click="closeGroup(id, 'all')">{{
                  t("Close all tabs", "关闭全部标签")
                }}</a-menu-item>
              </a-menu></template
            >
          </a-dropdown>
        </nav>
        <div
          class="progress-line"
          v-if="busy && !modals"
          aria-hidden="true"
        ></div>
        <main class="page" :key="page">
          <DemoIntro v-if="demo && page === 'hub'" @start="open()" />
          <div v-else class="line heading">
            <div>
              <div class="eyebrow">
                RUNFLEDGE{{ demo ? " DEMO" : "" }} / {{ page.toUpperCase() }}
              </div>
              <h1>
                {{
                  page === "agents"
                    ? t("Agent development", "Agent 开发")
                    : current.title
                }}
              </h1>
              <p>{{ current.desc }}</p>
            </div>
            <a-button @click="perform(reload)" :loading="busy"
              ><RefreshCw />{{ t("Refresh", "刷新") }}</a-button
            >
          </div>
          <p class="alert" role="alert" v-if="error && !modals">
            {{ error }}
          </p>
          <p v-if="message" role="status">{{ message }}</p>
          <div
            class="toolbar flow"
            :class="{ 'demo-search': demo && page === 'hub' }"
            v-if="page !== 'settings'"
          >
            <a-input
              class="page-search"
              allow-clear
              v-model:value="filter"
              :placeholder="t('Search by name or content', '搜索名称或内容')"
              :aria-label="t('Search', '搜索')"
              ><template #prefix><Search /></template
            ></a-input>
            <a-button
              v-if="demo && page === 'hub'"
              class="push"
              @click="perform(reload)"
              :loading="busy"
              ><RefreshCw />{{ t("Refresh", "刷新") }}</a-button
            >
            <template v-if="page === 'agents'">
              <a-button class="push" @click="dialog = 'history'"
                >{{ t("Development history", "开发记录") }}
                {{ ws.projects.length }}</a-button
              >
              <div class="split">
                <a-button type="primary" @click="open()">{{
                  demo
                    ? t("Create in Studio", "在 Studio 中创建")
                    : t("Create with chat", "通过对话创建")
                }}</a-button><a-dropdown :trigger="['click']"
                  ><a-button
                    type="primary"
                    :aria-label="t('More creation options', '更多创建方式')"
                    ><ChevronDown
                  /></a-button>
                  <template #overlay
                    ><a-menu
                      ><a-menu-item
                        @click="open({ manual: true, tab: 'config' })"
                        >{{ t("Manual setup", "手动配置") }}</a-menu-item
                      ><a-menu-item
                        @click="
                          imported = undefined;
                          dialog = 'import';
                        "
                        >{{ t("Import JSON", "导入 JSON") }}</a-menu-item
                      ></a-menu
                    ></template
                  ></a-dropdown
                >
              </div>
            </template>
          </div>
          <Desk
            v-if="page === 'hub'"
            :filter="filter"
            @chat="(agent) => (live = { agent })"
            @resume="resume"
            @all="navigate('runs')"
            @studio="open()"
            @open="(agent) => open({ agent, manual: true, tab: 'preview' })"
          />
          <template v-else-if="page === 'agents'">
            <div class="flow filters">
              <button
                v-for="[id, label] of [
                  ['all', t('All apps', '全部应用')],
                  ['draft', t('Drafts', '开发中')],
                  ['live', t('Published', '已发布')],
                ]"
                :key="id"
                :aria-pressed="status === id"
                @click="status = id"
              >
                {{ label }}
              </button>
            </div>
            <div class="cards">
              <article v-for="p of drafts" :key="p.id" class="card">
                <div class="line">
                  <div class="symbol">✦</div>
                  <span class="tag">{{ t("In development", "开发中") }}</span>
                </div>
                <h3>{{ p.title }}</h3>
                <p>{{ when(p.updated) }}</p>
                <div class="card-actions">
                  <a-button type="primary" @click="open({ project: p.id })">{{
                    t("Continue", "继续开发")
                  }}</a-button>
                </div>
              </article>
              <article v-for="a of apps" :key="a.id" class="card">
                <div class="line">
                  <div class="symbol">✦</div>
                  <span class="tag" :class="{ green: a.active }"
                    >{{
                      a.active
                        ? t("Live", "已发布") + " · v" + a.active
                        : t("Draft", "开发中")
                    }}
                    · r{{ a.revision }}</span
                  >
                </div>
                <h3>{{ a.spec.name }}</h3>
                <p class="clamp">{{ a.spec.description }}</p>
                <small>{{
                  a.spec.mode === "model"
                    ? ws.model || t("No model", "未配置模型")
                    : "TypeScript · QuickJS"
                }}</small>
                <div class="card-actions">
                  <a-button
                    type="primary"
                    @click="
                      open({
                        agent: a,
                        project: ws.projects.find((p) => p.agent === a.id)?.id,
                      })
                    "
                    >{{ t("Continue", "继续开发") }}</a-button
                  >
                  <a-button
                    @click="open({ agent: a, manual: true, tab: 'preview' })"
                    >{{ t("Debug", "调试") }}</a-button
                  >
                  <a-dropdown :trigger="['click']"
                    ><a-button>{{ t("More", "更多") }} ⋯</a-button>
                    <template #overlay
                      ><a-menu
                        ><a-menu-item
                          v-for="[id, label] of [
                            ['config', t('Edit settings', '编辑配置')],
                            ['source', t('Source', '源码')],
                            [
                              'versions',
                              t('Versions & releases', '版本与发布'),
                            ],
                          ]"
                          :key="id"
                          @click="open({ agent: a, tab: id, manual: true })"
                          >{{ label }}</a-menu-item
                        >
                        <a-menu-item @click="download(a.spec)">{{
                          t("Export JSON", "导出 JSON")
                        }}</a-menu-item></a-menu
                      ></template
                    ></a-dropdown
                  >
                </div>
              </article>
            </div>
            <p class="empty" v-if="!apps.length && !drafts.length">
              {{ t("No matching apps", "暂无匹配应用") }}
            </p></template
          >
          <Library v-else-if="kind" :key="kind" :kind="kind" :filter="filter" />
          <section v-else-if="page === 'runs'" class="surface">
            <button
              class="job line"
              v-for="r in records.filter((r) => match(r.input + ' ' + r.name))"
              :key="r.id"
              @click="resume(r)"
            >
              <span
                >{{ r.name }} ·
                {{ r.version ? "v" + r.version : t("Draft", "草稿")
                }}<small class="clamp">{{ showInput(r.input) }}</small></span
              ><small>{{ when(r.created) }} · {{ r.status }} ↗</small>
            </button>
            <p v-if="!records.length">
              {{ t("No runs yet", "还没有任务记录") }}
            </p>
          </section>
          <div v-else-if="demo" class="surface stack">
            <h2>{{ t("Browser demo", "浏览器体验版") }}</h2>
            <p>
              {{
                t(
                  "Studio uses built-in templates and runs TypeScript in QuickJS. Drafts, releases and recent runs are saved only in this browser. Export a JSON file to keep an agent.",
                  "Studio 使用内置模板，在浏览器内通过 QuickJS 运行 TypeScript。草稿、版本和近期记录保存在当前浏览器，可导出 JSON 留存。",
                )
              }}
            </p>
            <p>
              {{
                t(
                  "Use the self-hosted edition to connect a model or an MCP server.",
                  "如需接入真实模型或 MCP 服务，请使用自托管版。",
                )
              }}
            </p>
            <div>
              <a-button
                href="https://github.com/iMyth/runfledge#quick-start"
                target="_blank"
                rel="noopener noreferrer"
                >{{ t("Self-host RunFledge", "自托管指南") }} ↗</a-button
              >
            </div>
          </div>
          <div v-else class="surface stack">
            <h2>{{ ws.model || t("No model", "未连接模型") }}</h2>
            <p>
              {{
                t(
                  "Configure OPENAI_BASE_URL, OPENAI_MODEL and OPENAI_API_KEY in the server .env. Model requests send your input and attached material to this provider.",
                  "在服务端 .env 配置 OPENAI_BASE_URL、OPENAI_MODEL 和 OPENAI_API_KEY，模型请求会发送输入及绑定资料。",
                )
              }}
            </p>
            <h2>
              MCP · {{ ws.tools.join(", ") || t("Disconnected", "未连接") }}
            </h2>
            <p>
              {{ t("Apply changes with", "修改后执行") }}
              <code>docker compose up -d --wait</code>
            </p>
          </div>
        </main>
      </div>
      <MenuSearch
        v-if="dialog === 'search'"
        :links="links"
        @close="dialog = ''"
        @choose="chooseResult"
      />
      <Popup
        v-if="dialog === 'import'"
        :layout="imported ? 'review' : undefined"
        :title="t('Import agent', '导入应用')"
        @close="
          dialog = '';
          imported = undefined;
          error = '';
        "
      >
        <div :class="{ 'review-grid': imported }">
          <div class="stack" :class="{ surface: imported }">
            <FileDrop json :apply="readAgent" />
            <div v-if="imported" class="stack">
              <h3>{{ imported.name }}</h3>
              <p>{{ imported.description }}</p>
              <div class="flow">
                <span class="tag">{{
                  imported.mode === "model" ? t("Model", "模型") : "QuickJS"
                }}</span>
                <span class="tag"
                  >MCP · {{ imported.tool || t("No tool", "不使用工具") }}</span
                >
              </div>
              <h4>transform.ts</h4>
              <pre>{{ imported.source }}</pre>
            </div>
            <p>
              {{
                t(
                  "Import creates an editable draft. Review the code before running it.",
                  "导入后将创建可编辑的草稿。运行前请核对代码和工具配置。",
                )
              }}
            </p>
          </div>
          <section v-if="imported" class="surface stack">
            <h3>{{ t("Review agent definition", "核对应用内容") }}</h3>
            <pre>{{ JSON.stringify(imported, null, 2) }}</pre>
          </section>
        </div>
        <template #footer
          ><a-button
            :disabled="busy"
            @click="
              dialog = '';
              imported = undefined;
              error = '';
            "
            >{{ t("Cancel", "取消") }}</a-button
          >
          <a-button
            type="primary"
            :disabled="!imported || !!error"
            :loading="busy"
            @click="perform(importAgent)"
            >{{ t("Import draft", "导入草稿") }}</a-button
          ></template
        >
      </Popup>
      <Live v-if="live" :agent="live.agent" :run="live.run" @close="leave" />
      <Popup
        v-if="dialog === 'history'"
        :title="t('Development history', '开发记录')"
        @close="dialog = ''"
      >
        <button
          v-for="p in ws.projects"
          :key="p.id"
          class="job line"
          @click="
            open({
              project: p.id,
              agent: ws.agents.find((a) => a.id === p.agent),
            })
          "
        >
          {{ p.title }}<small>{{ when(p.updated) }} ↗</small>
        </button>
        <p v-if="!ws.projects.length">
          {{ t("No tasks yet", "暂无开发记录") }}
        </p></Popup
      >
      <Popup
        v-if="dialog === 'logout'"
        :title="
          demo ? t('Reset demo?', '重置体验？') : t('Sign out?', '退出登录？')
        "
        @close="dialog = ''"
        ><p v-if="demo">
          {{
            t(
              "This will erase demo drafts, versions, resources and conversations from this browser. Export any agents you want to keep first.",
              "将清除当前浏览器中的体验草稿、版本、资源和会话。如需保留应用，请先导出。",
            )
          }}
        </p>
        <template #footer
          ><a-button autofocus @click="dialog = ''">{{
            t("Cancel", "取消")
          }}</a-button
          ><a-button type="primary" @click="perform(logout)">{{
            t("Confirm", "确认")
          }}</a-button></template
        ></Popup
      >
    </div>
  </ConfigProvider>
</template>
