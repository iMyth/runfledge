import test from "node:test";
import assert from "node:assert/strict";
import { seed, workspace } from "../web/demo/workspace.ts";
import { templates } from "../web/demo/templates.ts";
import { evaluate } from "../web/demo/transform.ts";
import type { Agent, Project, Run } from "../shared/spec.ts";

test("Pages templates run their actual TypeScript samples in both languages", async () => {
  for (const zh of [true, false]) {
    for (const spec of templates(zh)) {
      for (const item of spec.tests) {
        const output = await evaluate(spec.source, item.input);
        assert.ok(output.includes(item.contains), spec.name);
      }
    }
  }
  assert.equal(
    await evaluate(
      "function transform(s: string){return [typeof window,typeof fetch,typeof localStorage].join(',')}",
      "",
    ),
    "undefined,undefined,undefined",
  );
  await assert.rejects(evaluate("function transform(){while(true){}}", ""));
});

test("Pages proposals, assertions, activation and pinned conversations", async () => {
  const data = seed(false);
  const { request, studio } = workspace(data, false, evaluate);
  const p = studio({ goal: "Build a weekly report agent" });
  assert.ok(p.pending?.agent);
  const saved = (await request(
    "studio/" + p.id + "/confirm",
    { generation: p.generation },
    "POST",
  )) as Project;
  const root = "agents/" + saved.agent;
  const post = (path: string, body: unknown) =>
    request(root + path, body, "POST");
  const run = async (body: object) => {
    const { ids } = (await post("/runs", body)) as { ids: string[] };
    return await Promise.all(
      ids.map(
        (key) => request("runs/" + key, undefined, "GET") as Promise<Run>,
      ),
    );
  };
  const prepare = (revision: number, rows: Run[]) =>
    post("/releases", {
      revision,
      prepare: true,
      evidence: rows.map((r) => r.id),
    }) as Promise<Agent>;
  const rows = await run({ revision: 1, target: "test" });
  assert.ok(rows.every((r) => r.status === "passed"));
  await assert.rejects(prepare(1, rows.slice(0, 1)));
  assert.equal((await prepare(1, rows)).active, null);
  await assert.rejects(
    run({ revision: 2, target: "live", input: "Next week" }),
  );
  const activated = (await post("/releases", {
    revision: 2,
    activate: 1,
  })) as Agent;
  const [first] = await run({
    revision: 3,
    target: "live",
    input: "Next week",
  });
  assert.match(first.output, /Next steps/);
  const spec = {
    ...activated.spec,
    source: "function transform(s:string){return s.toUpperCase()}",
  };
  await request(root, { spec, revision: 3 }, "PUT");
  await assert.rejects(prepare(4, rows));
  const failed = await run({ target: "test", revision: 4 });
  assert.equal(failed[0].status, "failed");
  await assert.rejects(prepare(4, failed));
  spec.tests = [{ input: "hello", contains: "HELLO" }];
  await request(root, { spec, revision: 4 }, "PUT");
  const [pass, comparison] = await run({
    target: "test",
    revision: 5,
    compare: true,
  });
  assert.equal(pass.status, "passed");
  assert.equal(comparison.comparison, pass.id);
  assert.equal(comparison.version, 1);
  assert.equal((await prepare(5, [pass])).active, 1);
  await post("/releases", { revision: 6, activate: 2 });
  const [next] = await run({ target: "live", revision: 7, input: "hello" });
  assert.equal(next.output, "HELLO");
  const [continued] = await run({
    target: "live",
    revision: 7,
    input: "next week",
    parent: first.id,
  });
  assert.equal(continued.version, 1);
  const thread = (await request(
    "runs/" + continued.id + "/thread",
    undefined,
    "GET",
  )) as Run[];
  assert.deepEqual(
    thread.map((r) => r.id),
    [first.id, continued.id],
  );
});
test("Pages keeps changes isolated and refuses stale, model and tool writes", async () => {
  const db = seed(true);
  const { request, studio } = workspace(db, true, evaluate);
  const a = db.agents[0];
  const item = { name: "文档", kind: "knowledge", text: "正文", revision: 0 };
  await request("library", item, "POST");
  await assert.rejects(request("library", item, "POST"));
  assert.equal(seed(true).library.length, 0);
  await assert.rejects(request("agents", { ...a.spec, mode: "model" }, "POST"));
  await assert.rejects(
    request("agents", { ...a.spec, tool: "external" }, "POST"),
  );
  const proposal = studio({ goal: "创建周报助手", agent: a.id, revision: 1 });
  await request(
    "agents/" + a.id,
    { revision: 1, spec: { ...a.spec, name: "新草稿" } },
    "PUT",
  );
  await assert.rejects(
    request("studio/" + proposal.id + "/confirm", { generation: 1 }, "POST"),
  );
  assert.equal(a.spec.name, "新草稿");
});

test("A missing browser runtime is not recorded as a failed assertion", async () => {
  const { RuntimeUnavailable } = await import("../web/demo/execute.ts");
  const db = seed(false);
  const { request } = workspace(db, false, async () => {
    throw new RuntimeUnavailable();
  });
  const agent = db.agents[0];
  await assert.rejects(
    request(
      "agents/" + agent.id + "/runs",
      { revision: agent.revision, target: "test" },
      "POST",
    ),
    /runtime could not load/,
  );
  assert.equal(db.runs.length, 0);
  await evaluate(
    "function transform(){globalThis.demoMarker=1;return 'done'}",
    "",
  );
  assert.equal(
    await evaluate(
      "function transform(){return typeof globalThis.demoMarker}",
      "",
    ),
    "undefined",
  );
});
