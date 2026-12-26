import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { initial, specSchema } from "../shared/spec.ts";
import { transform, execute, binding, author } from "../server/runtime.ts";

for (const sample of ["triage", "changelog", "extract-links"]) {
  test("offline · " + sample, async () => {
    const agent = specSchema.parse(
      JSON.parse(await readFile("examples/" + sample + ".json", "utf8")),
    );
    for (const check of agent.tests) {
      const result = await execute(
        agent,
        check.input,
        binding(agent).binding,
        null,
        async () => {},
      );
      assert.ok(result.includes(check.contains));
    }
  });
}
test("transform isolation and limits", async () => {
  assert.equal(
    await transform(
      'function transform(){return [typeof process, typeof fetch,typeof require].join(",")}',
      "x",
    ),
    "undefined,undefined,undefined",
  );
  await assert.rejects(transform("function transform(){while(true){}}", "x"));
  await assert.rejects(
    transform('function transform(){return "x".repeat(33000)}', "x"),
  );
  await assert.rejects(transform('throw new Error("oops")', "x"));
});
test("reject malformed or secret-bearing extra fields", () => {
  assert.throws(() => specSchema.parse({ ...initial, apiKey: "placeholder" }));
  assert.throws(() => specSchema.parse({ ...initial, name: " " }));
});
test("OpenAI-compatible design, skill context and release pinning with a local HTTP fixture", async (t) => {
  let calls = 0;
  const fixture = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    assert.equal(req.url, "/v1/chat/completions");
    const { messages } = JSON.parse(body);
    const content =
      ++calls === 1
        ? JSON.stringify({ ...initial, name: "Demo" })
        : messages[0].content;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: "sample",
        created: 1,
        object: "chat.completion",
        model: "sample",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content },
            finish_reason: "stop",
          },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    fixture.close();
  });
  const address = fixture.address();
  assert.ok(address && typeof address === "object");
  process.env.OPENAI_BASE_URL = "http://127.0.0.1:" + address.port + "/v1";
  process.env.OPENAI_MODEL = "sample";
  process.env.OPENAI_API_KEY = "fixture";
  const spec = await author("Design a demo");
  assert.equal(spec.name, "Demo");
  spec.skills.push({ name: "Formatting", text: "Use short sentences." });
  const pinned = binding(spec).binding;
  assert.match(
    await execute(spec, "hi", pinned, null, async () => {}),
    /Use short sentences/,
  );
  process.env.OPENAI_MODEL = "other";
  await assert.rejects(
    execute(spec, "hi", pinned, null, async () => {}),
    /configuration changed/,
  );
  assert.equal(calls, 2);
});

test("MCP requires explicit arguments and calls a permitted tool exactly once", async (t) => {
  const seen: string[] = [];
  const fixture = createServer(async (req, res) => {
    let body = "";
    for await (const data of req) body += data;
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    const msg = JSON.parse(body);
    if (msg.method === "notifications/initialized") {
      res.writeHead(202);
      res.end();
      return;
    }
    const init = msg.method === "initialize";
    if (!init) seen.push(msg.params.name + " " + msg.params.arguments.query);
    const result = init
      ? {
          protocolVersion: msg.params.protocolVersion,
          serverInfo: { name: "fixture", version: "1" },
          capabilities: { tools: {} },
        }
      : { content: [{ type: "text", text: "local fixture result" }] };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
  });
  await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    fixture.close();
  });
  const address = fixture.address();
  assert.ok(address && typeof address === "object");
  process.env.MCP_URL = "http://127.0.0.1:" + address.port + "/mcp";
  process.env.MCP_TOOLS = "lookup";
  process.env.MCP_TOKEN = "";
  const spec = { ...initial, tool: "lookup" };
  const signature = binding(spec).binding;
  await assert.rejects(
    execute(spec, "notes", signature, null, async () => {}),
    /approval/,
  );
  assert.throws(() => binding({ ...spec, tool: "other" }));
  const response = await execute(
    spec,
    "notes",
    signature,
    { query: "example" },
    async () => {},
  );
  assert.match(response, /local fixture result/);
  assert.deepEqual(seen, ["lookup example"]);
});
