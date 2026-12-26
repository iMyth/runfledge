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
