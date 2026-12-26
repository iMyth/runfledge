// Runs only on a fresh, disposable Compose project created by tests/compose.sh.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { connect, initialize } from "../server/db.ts";
import { createApp } from "../server/app.ts";
import { work } from "../server/worker.ts";
import { initial } from "../shared/spec.ts";

test("session, drafts, optimistic concurrency, immutable releases and queued work", async (t) => {
  if (!process.env.RUNFLEDGE_DISPOSABLE) throw Error("Use tests/compose.sh");
  const db = connect();
  await initialize(db);
  const app = await createApp(db, false);
  t.after(async () => {
    await app.close();
    await db.end();
  });
  let cookie = "";
  async function request(
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: object,
    status = 200,
  ) {
    const response = await app.inject({
      method,
      url: "/api/" + path,
      payload: body,
      headers: { cookie, "x-runfledge": "1" },
    });
    assert.equal(response.statusCode, status, response.body.slice(0, 150));
    if (response.cookies[0])
      cookie = response.cookies[0].name + "=" + response.cookies[0].value;
    return response.json();
  }
  await request("GET", "workspace", undefined, 401);
  const secret = { password: randomBytes(20).toString("hex") };
  assert.equal(
    (await app.inject({ method: "POST", url: "/api/setup", payload: secret }))
      .statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/setup",
        payload: secret,
        headers: { origin: "https://example.org", "x-runfledge": "1" },
      })
    ).statusCode,
    403,
  );
  await request("POST", "setup", secret);
  await request("POST", "setup", secret, 409);
  assert.equal((await request("GET", "workspace")).agents.length, 3);
  const agent = await request("POST", "agents", initial);
  const root = "agents/" + agent.id;
  await request("POST", root + "/runs", { target: "live", input: "abc" }, 400);
  await request("POST", root + "/releases", { revision: 1 });
  await request("PUT", root, { revision: 1, spec: initial }, 409);
  const updated = {
    ...initial,
    source: "function transform(input:string){return input.toUpperCase()}",
    tests: [
      { input: "abc", contains: "ABC" },
      { input: "abc", contains: "x" },
    ],
  };
  await request("PUT", root, { revision: 2, spec: updated });
  const first = await request("POST", root + "/runs", {
    target: "live",
    input: "abc",
  });
  const checks = await request("POST", root + "/runs", {
    target: "test",
    revision: 3,
  });
  await request("POST", root + "/releases", { revision: 3 });
  const second = await request("POST", root + "/runs", {
    target: "live",
    input: "abc",
  });
  const rollback = await request("POST", root + "/releases", {
    revision: 4,
    activate: 1,
  });
  assert.equal(rollback.active, 1);
  const third = await request("POST", root + "/runs", {
    target: "live",
    input: "abc",
  });
  while (await work(db)) {}
  const run = (id: string) => request("GET", "runs/" + id);
  assert.equal((await run(first.ids[0])).output, "abc");
  assert.equal((await run(second.ids[0])).output, "ABC");
  assert.equal((await run(third.ids[0])).output, "abc");
  assert.equal((await run(checks.ids[0])).status, "passed");
  assert.equal((await run(checks.ids[1])).status, "failed");
  // A follow-up remains on v2 after rolling the active version back to v1.
  const follow = await request("POST", root + "/runs", {
    target: "live",
    input: "next",
    parent: second.ids[0],
  });
  await request(
    "POST",
    root + "/runs",
    { target: "live", input: "next", parent: checks.ids[0] },
    400,
  );
  const pairs = await request("POST", root + "/runs", {
    target: "test",
    revision: 5,
    compare: true,
  });
  while (await work(db)) {}
  const messages = await request("GET", "runs/" + follow.ids[0] + "/thread");
  assert.deepEqual(
    messages.map((r: { version: number }) => r.version),
    [2, 2],
  );
  assert.equal(messages[1].output, "NEXT");
  assert.equal(pairs.ids.length, 4);
  const baseline = await run(pairs.ids[1]);
  assert.equal(baseline.comparison, pairs.ids[0]);
  assert.equal(baseline.version, 1);
  assert.equal(baseline.output, "abc");
  const review = { revision: 5, prepare: true };
  await request("POST", root + "/releases", review, 400);
  await request(
    "POST",
    root + "/releases",
    { ...review, evidence: checks.ids },
    409,
  );
  await request(
    "POST",
    root + "/releases",
    { ...review, evidence: [checks.ids[0]] },
    409,
  );
  await request(
    "POST",
    root + "/releases",
    { ...review, evidence: [pairs.ids[0]] },
    400,
  );

  const other = await request("POST", "agents", initial);
  const path = "agents/" + other.id;
  const previousTrial = await request("POST", path + "/runs", {
    revision: 1,
    target: "draft",
    input: "first",
  });
  const trial = await request("POST", path + "/runs", {
    revision: 1,
    target: "draft",
    input: "trial",
  });
  while (await work(db)) {}
  const proof = await request("GET", path + "/evidence");
  assert.equal(proof.at(-1).id, trial.ids[0]);
  await request(
    "POST",
    path + "/releases",
    { revision: 1, prepare: true, evidence: previousTrial.ids },
    409,
  );
  const prepared = await request("POST", path + "/releases", {
    revision: 1,
    prepare: true,
    evidence: trial.ids,
  });
  assert.equal(prepared.active, null);
  await request(
    "POST",
    path + "/runs",
    { target: "live", input: "trial" },
    400,
  );
  const activated = await request("POST", path + "/releases", {
    revision: 2,
    activate: 1,
  });
  assert.equal(activated.active, 1);
  await request(
    "POST",
    path + "/runs",
    { target: "live", input: "trial", parent: second.ids[0] },
    400,
  );
  await request("PUT", path, { revision: 3, spec: updated });
  await request(
    "POST",
    path + "/releases",
    { revision: 4, prepare: true, evidence: trial.ids },
    409,
  );

  const note = {
    name: "Guide",
    kind: "knowledge",
    text: "Before",
    revision: 0,
  };
  await request("POST", "library", note);
  await request("POST", "library", note, 409);
  const proposal = {
    resources: [
      { ...note, name: "New document" },
      { ...note, revision: 1 },
    ],
    agent: initial,
  };
  const [task] =
    await db`insert into projects(title,turns,pending) values('Review','[]',${db.json(proposal)}) returning id`;
  const confirm = "studio/" + task.id + "/confirm";
  await request("POST", confirm, { generation: 2 }, 409);
  await request("POST", "library", { ...note, text: "Updated", revision: 1 });
  await request("POST", confirm, { generation: 1 }, 409);
  const unchanged = await request("GET", "workspace");
  assert.equal(unchanged.library.length, 1);
  assert.equal(unchanged.library[0].text, "Updated");
  assert.equal(unchanged.projects[0].proposing, true);
  assert.equal(unchanged.agents.length, 5);
  const discarded = await request("POST", confirm, {
    generation: 1,
    discard: true,
  });
  assert.equal(discarded.pending, null);
  assert.equal(discarded.agent, null);
  await request("POST", "library/remove", { ...note, revision: 1 }, 409);
  await request("POST", "library/remove", { ...note, revision: 2 });
  const [next] =
    await db`insert into projects(title,turns,pending) values('Combined save','[]',${db.json({ resources: [note], agent: initial })}) returning id`;
  const saved = await request("POST", "studio/" + next.id + "/confirm", {
    generation: 1,
  });
  assert.ok(saved.agent);
  assert.equal(saved.pending, null);
  assert.equal(
    (await request("GET", "agents/" + saved.agent + "/releases")).length,
    0,
  );
  await request(
    "POST",
    "studio/" + next.id + "/confirm",
    { generation: 1 },
    409,
  );
  // A direct review request is local. It preserves candidates and requires separate explicit writes.
  const [pendingTask] =
    await db`insert into projects(title,turns,pending) values('Review via chat','[]',${db.json({ resources: [], agent: initial })}) returning id`;
  const command = { goal: "非常好 发布吧", id: pendingTask.id, generation: 1 };
  const guided = await request("POST", "studio", command);
  assert.equal(guided.turns[0].action, "review");
  assert.deepEqual(guided.pending.agent, initial);
  assert.equal(guided.agent, null);
  await request("POST", "studio", command, 409);
  const response = await app.inject({
    method: "POST",
    url: "/api/studio",
    headers: { cookie, "x-runfledge": "1", accept: "text/event-stream" },
    payload: { goal: "ship it", agent: saved.agent, revision: 1 },
  });
  assert.equal(response.statusCode, 200);
  assert.match(
    response.headers["content-type"] as string,
    /text\/event-stream/,
  );
  assert.match(response.body, /"action":"review"/);
  assert.equal(
    (await request("GET", "agents/" + saved.agent + "/releases")).length,
    0,
  );
  // Blank input is a valid boundary case only through the saved test runner.
  const boundary = {
    ...initial,
    source: 'function transform(input:string){return "len="+input.length}',
    tests: [
      { input: "abc", contains: "len=3" },
      { input: "", contains: "len=0" },
      { input: "  ", contains: "len=2" },
    ],
  };
  const [boundaryTask] =
    await db`insert into projects(title, turns, pending) values('Boundary','[]',${db.json({ agent: boundary, resources: [] })}) returning id`;
  const draft = await request(
    "POST",
    "studio/" + boundaryTask.id + "/confirm",
    { generation: 1 },
  );
  const base = "agents/" + draft.agent;
  const { ids } = await request("POST", base + "/runs", {
    target: "test",
    revision: 1,
  });
  while (await work(db)) {}
  const results = await Promise.all(ids.map(run));
  assert.deepEqual(
    results.map((r) => r.input),
    ["abc", "", "  "],
  );
  assert.ok(results.every((r) => r.status === "passed"));
  await request(
    "POST",
    base + "/releases",
    { revision: 1, prepare: true, evidence: [ids[0]] },
    400,
  );
  const snapshot = await request("POST", base + "/releases", {
    revision: 1,
    prepare: true,
    evidence: ids,
  });
  assert.equal(snapshot.active, null);
  assert.deepEqual(snapshot.spec.tests, boundary.tests);
  await request("POST", "studio", { goal: "  " }, 400);
  await request(
    "POST",
    base + "/runs",
    { target: "draft", input: " ", revision: 2 },
    400,
  );
  await request("POST", base + "/runs", { target: "live", input: "" }, 400);
  await db`update runs set status='running' where id=${first.ids[0]}`;
  await initialize(db);
  assert.equal((await run(first.ids[0])).status, "failed");
  process.env.MCP_URL = "http://127.0.0.1:1/mcp";
  process.env.MCP_TOOLS = "search";
  await request("PUT", root, {
    revision: 5,
    spec: { ...updated, tool: "search" },
  });
  await request(
    "POST",
    root + "/runs",
    { target: "draft", revision: 6, input: "abc" },
    400,
  );
  await request(
    "POST",
    root + "/runs",
    {
      target: "test",
      revision: 6,
      approval: { tool: "search", arguments: {} },
    },
    400,
  );
  await request("POST", "logout", {});
  await request("GET", "workspace", undefined, 401);
  await request("POST", "login", secret);
  await request("GET", "workspace");
});
