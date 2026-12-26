import { RuntimeUnavailable } from "./execute.ts";
import {
  specSchema,
  inputText,
  resourceSchema,
  requestsReview,
  type Agent,
  type Item,
  type Project,
  type Release,
  type Run,
  type Spec,
} from "../../shared/spec.ts";
import { templates, templateFor } from "./templates.ts";

type Draft = Agent & { versions: Release[]; evidence: string[] };
export type Data = {
  agents: Draft[];
  library: Item[];
  projects: Project[];
  runs: Run[];
};
export type Executor = (source: string, input: string) => Promise<string>;
type Request = {
  revision?: number;
  spec?: Spec;
  prepare?: boolean;
  activate?: number;
  evidence?: string[];
  target?: "live" | "draft" | "test";
  input?: string;
  parent?: string;
  compare?: boolean;
  generation?: number;
  discard?: boolean;
};
export type Goal = {
  goal: string;
  id?: string;
  agent?: string;
  revision?: number;
  generation?: number;
  selected?: Item[];
  plan?: boolean;
};
type Translate = (en: string, cn: string) => string;
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const clone = <T>(v: T): T => structuredClone(v);
const same = (a: Spec, b: Spec) => JSON.stringify(a) === JSON.stringify(b);
const snapshot = (spec: Spec, version: number): Release => ({
  spec: clone(spec),
  version,
  created: now(),
  model: null,
});
function draft(spec: Spec): Draft {
  return {
    id: id(),
    spec,
    revision: 1,
    active: null,
    updated: now(),
    versions: [],
    evidence: [],
  };
}
export function seed(zh: boolean): Data {
  const agents = templates(zh)
    .slice(0, 3)
    .map((x) => draft(specSchema.parse(x)));
  for (const app of agents) {
    app.versions.push(snapshot(app.spec, 1));
    app.active = 1;
  }
  return { agents, projects: [], runs: [], library: [] };
}
function present({ versions, evidence, ...app }: Draft): Agent {
  return {
    ...app,
    live: versions.find((r) => r.version === app.active)?.spec ?? null,
  };
}
export function workspace(db: Data, zh: boolean, execute: Executor) {
  const t: Translate = (en, cn) => (zh ? cn : en);
  function stale(): never {
    throw Error(
      t(
        "Workspace changed. Refresh and try again.",
        "内容已变化，请刷新后重试。",
      ),
    );
  }
  function local(value: unknown) {
    const spec = specSchema.safeParse(value);
    if (!spec.success)
      throw Error(
        t("Check the draft fields and test cases.", "请检查草稿和业务样例。"),
      );
    if (spec.data.mode !== "local" || spec.data.tool)
      throw Error(
        t(
          "Use self-hosted RunFledge for models and MCP. The demo runs local transforms only.",
          "演示版只运行本地代码，模型和 MCP 请使用自托管版。",
        ),
      );
    return spec.data;
  }
  function save(value: unknown, app?: Draft, revision?: number) {
    const spec = local(value);
    if (!app) {
      const added = draft(spec);
      db.agents.unshift(added);
      return added;
    }
    if (app.revision !== revision) stale();
    if (!same(app.spec, spec)) app.evidence = [];
    app.spec = spec;
    app.revision++;
    app.updated = now();
    return app;
  }
  function projectFor(key: string) {
    return db.projects.find((r) => r.id === key) ?? stale();
  }
  function agentFor(key: string) {
    return db.agents.find((r) => r.id === key) ?? stale();
  }
  function studio(req: Goal) {
    const { goal, plan } = req;
    const app = req.agent ? agentFor(req.agent) : undefined;
    if (app && req.revision !== app.revision) stale();
    const project: Project = req.id
      ? projectFor(req.id)
      : {
          id: id(),
          title: goal.slice(0, 60),
          agent: app?.id ?? null,
          generation: 0,
          updated: now(),
          turns: [],
          pending: null,
        };
    if (
      req.id &&
      (project.generation !== req.generation ||
        project.agent !== (app?.id ?? null))
    )
      stale();
    const review = !plan && requestsReview(goal);
    let reply: string;
    let suggestions: string[] = [];
    if (review) {
      reply = t(
        "Review the draft and its test results. Activation only affects this browser.",
        "请核对草稿与测试结果。确认激活后，版本仅在本浏览器生效。",
      );
    } else if (plan) {
      reply = t(
        "**Plan**\n\n1. Choose a template in Create mode.\n2. Edit its TypeScript and test cases.\n3. Run the tests, review a snapshot and activate it.\n\nThis demo uses built-in templates. Your draft is unchanged.",
        "**体验步骤**\n\n1. 切换到创作模式，选择模板。\n2. 编辑 TypeScript 源码和业务样例。\n3. 试跑并核对快照，激活后开始会话。\n\n演示版使用内置模板，未更改草稿。",
      );
    } else {
      const spec = templateFor(goal, zh, project.pending?.agent ?? app?.spec);
      for (const item of req.selected ?? []) {
        const { name, text, kind } = item;
        if (kind === "skill")
          spec.skills = [
            ...spec.skills.filter((x) => x.name !== name),
            { name, text },
          ];
        if (kind === "prompt" || kind === "knowledge")
          spec.context = [
            ...(spec.context ?? []).filter(
              (x) => x.kind !== kind || x.name !== name,
            ),
            { name, text, kind },
          ];
      }
      project.pending = {
        agent: local(spec),
        revision: app?.revision,
        resources: [],
      };
      reply = t(
        `**${spec.name}** · Browser template\n\n${spec.description}\n\nReview and save the draft to run ${spec.tests.length} test cases. You can customize the code and inputs before publishing.`,
        `**${spec.name}** · 本地模板\n\n${spec.description}\n\n核对并保存后可运行 ${spec.tests.length} 条样例。发布前可以修改源码和测试输入。`,
      );
      suggestions = [t("Publish it", "发布吧")];
    }
    project.generation++;
    project.updated = now();
    project.turns.push({
      goal,
      reply,
      suggestions,
      at: project.updated,
      model: t("Templates", "内置模板"),
      ...(review ? { action: "review" as const } : {}),
    });
    db.projects = [project, ...db.projects.filter((p) => p.id !== project.id)];
    return project;
  }
  function release(app: Draft, body: Request) {
    if (body.prepare) {
      const runs = evidenceFor(app).filter((r) => !r.version);
      const valid = (r?: Run) =>
        r &&
        body.evidence?.includes(r.id) &&
        (r.status === "passed" || r.status === "completed");
      const ok = app.spec.tests.length
        ? app.spec.tests.every((s) =>
            valid(
              runs.findLast(
                (r) => r.input === s.input && r.expected === s.contains,
              ),
            ),
          )
        : valid(runs.findLast((r) => r.expected === null));
      if (!ok)
        throw Error(
          t(
            "Run the current draft successfully first.",
            "请先试跑当前草稿并确保样例全部通过。",
          ),
        );
      app.versions.unshift(snapshot(app.spec, app.versions.length + 1));
    } else {
      const target =
        app.versions.find((r) => r.version === body.activate) ?? stale();
      app.active = target.version;
    }
    app.revision++;
    app.updated = now();
    return present(app);
  }
  function evidenceFor(app: Draft) {
    return db.runs.filter(
      (r) =>
        r.agent === app.id &&
        app.evidence.includes(r.id) &&
        (!r.version || r.version === app.active),
    );
  }
  async function run(app: Draft, body: Request) {
    const ids: string[] = [];
    const parent = body.parent
      ? (db.runs.find(
          (r) =>
            r.id === body.parent &&
            r.agent === app.id &&
            r.version &&
            !r.expected &&
            r.status === "completed",
        ) ?? stale())
      : undefined;
    const live = app.versions.find(
      (v) => v.version === (parent?.version ?? app.active),
    );
    if ((body.target === "live" || body.compare) && !live) stale();
    async function evaluate(
      input: string,
      expected: string | null,
      version?: Release,
      comparison?: string,
    ) {
      const spec = version?.spec ?? app.spec;
      const row: Run = {
        id: id(),
        agent: app.id,
        name: spec.name,
        version: version?.version ?? null,
        parent: parent?.id ?? null,
        comparison: comparison ?? null,
        input,
        expected,
        created: now(),
        model: null,
        status: "failed",
        output: "",
        events: ["QuickJS · WebAssembly"],
      };
      try {
        row.output = await execute(spec.source, input);
        row.status =
          expected === null
            ? "completed"
            : row.output.includes(expected)
              ? "passed"
              : "failed";
        if (expected !== null)
          row.events.push(
            row.status === "passed"
              ? t("Assertion passed", "断言通过")
              : t("Expected text not found", "未包含预期文本"),
          );
      } catch (error) {
        if (error instanceof RuntimeUnavailable) {
          throw Error(
            t(
              "The browser runtime could not load. Check your connection and try again.",
              "浏览器运行环境未加载成功，请检查网络后重试。",
            ),
          );
        }
        row.output = t(
          "Transform failed. Check the TypeScript syntax and execution limits.",
          "执行失败，请检查 TypeScript 语法、运行时间和输出长度。",
        );
      }
      db.runs.push(row);
      ids.push(row.id);
      if (!version || comparison) app.evidence.push(row.id);
      return row.id;
    }
    if (body.target === "test") {
      for (const test of app.spec.tests) {
        const original = await evaluate(test.input, test.contains);
        if (body.compare)
          await evaluate(test.input, test.contains, live, original);
      }
    } else {
      await evaluate(
        inputText.parse(body.input),
        null,
        body.target === "live" ? live : undefined,
      );
    }
    db.runs = db.runs.slice(-160);
    const retained = new Set(db.runs.map((r) => r.id));
    for (const a of db.agents)
      a.evidence = a.evidence.filter((k) => retained.has(k));
    return { ids };
  }
  async function request(
    path: string,
    raw: unknown,
    method: string,
  ): Promise<unknown> {
    const [area, key, action] = path.split("/");
    const body = (raw ?? {}) as Request;
    if (area === "workspace")
      return {
        agents: db.agents.map(present),
        library: db.library,
        tools: [],
        model: null,
        projects: db.projects.map(({ pending, turns, ...p }) => ({
          ...p,
          proposing: !!pending?.agent,
        })),
      };
    if (area === "library") {
      const { revision, ...content } = raw as Item;
      const item = resourceSchema.parse(content);
      const old = db.library.find(
        (r) => r.kind === item.kind && r.name === item.name,
      );
      if ((old?.revision ?? 0) !== revision) stale();
      db.library = db.library.filter((r) => r !== old);
      if (key !== "remove")
        db.library.unshift({ ...item, revision: revision + 1 });
      return {};
    }
    if (area === "studio" && key) {
      const p = projectFor(key);
      if (action === "confirm") {
        if (!p.pending || body.generation !== p.generation) stale();
        if (!body.discard)
          p.agent = save(
            p.pending.agent,
            p.agent ? agentFor(p.agent) : undefined,
            p.pending.revision,
          ).id;
        p.pending = null;
        p.generation++;
        p.updated = now();
      }
      return p;
    }
    if (area === "runs") {
      if (!key) return db.runs.slice(-50).reverse();
      const row = db.runs.find((r) => r.id === key) ?? stale();
      if (action !== "thread") return row;
      const thread = [row];
      while (thread[0]?.parent) {
        const prev = db.runs.find((r) => r.id === thread[0]?.parent);
        if (!prev) break;
        thread.unshift(prev);
      }
      return thread;
    }
    if (area === "agents") {
      if (!key && method === "POST") return present(save(raw));
      const app = agentFor(key!);
      if (method === "GET") {
        if (action === "evidence") return evidenceFor(app);
        if (action === "releases")
          return app.versions.map((r) => ({
            ...r,
            matchesDraft: same(r.spec, app.spec),
          }));
      }
      if (body.revision !== app.revision) stale();
      if (method === "PUT" && !action)
        return present(save(body.spec, app, body.revision));
      if (action === "runs") return run(app, body);
      if (action === "releases") return release(app, body);
    }
    throw Error(t("Unavailable in this demo.", "演示版暂不支持此操作。"));
  }
  return { request, studio };
}
