import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { partialReply, compose } from "../server/studio.ts";
import { complete } from "../server/runtime.ts";
import {
  initial,
  requestsReview,
  specSchema,
  inputText,
} from "../shared/spec.ts";

test("Direct release commands open a review without treating questions or negations as commands", () => {
  for (const goal of [
    "非常好 发布吧",
    "请帮我上线",
    "发布这个版本",
    "Looks good, ship it!",
    "Publish this agent",
  ])
    assert.equal(requestsReview(goal), true, goal);
  for (const goal of [
    "先别发布",
    "发布说明",
    "如何上线？",
    "do not publish",
    "can I ship it?",
    "请帮我".repeat(2000),
  ])
    assert.equal(requestsReview(goal), false);
});
const note = {
  kind: "knowledge" as const,
  name: "Hours",
  text: "Open weekdays",
};
const update = { ...note, text: "Open on Monday" };
const tool = { kind: "mcp" as const, name: "lookup", text: "Setup notes" };
const skill = { kind: "skill" as const, name: "Format", text: "One line" };

test("Studio shows the human reply while withholding partial definitions", async () => {
  assert.equal(await partialReply('{"agent":{"name":"unfinished'), undefined);
  assert.deepEqual(await partialReply('{"reply":"Line 1\\n中'), {
    reply: "Line 1\n中",
    composing: false,
  });
  assert.deepEqual(
    await partialReply('{"reply":"Ready","agent":{"name":"abc'),
    { reply: "Ready", composing: true },
  );
  assert.throws(() => compose('{"reply":"Ready","agent":{', undefined, [], []));
});

test("Studio keeps empty and whitespace fixtures without accepting blank messages", () => {
  const tests = [
    { input: "normal", contains: "ok" },
    { input: "", contains: "missing" },
    { input: " \t\u3000 ", contains: "blank" },
    { input: " padded ", contains: "ok" },
  ];
  const raw = JSON.stringify({ reply: "Review", agent: { ...initial, tests } });
  const { agent } = compose(raw, undefined, [], []);
  assert.deepEqual(agent?.tests, tests);
  assert.deepEqual(
    specSchema.parse(JSON.parse(JSON.stringify(agent))).tests,
    tests,
  );
  for (const input of ["", " \n\t"])
    assert.equal(inputText.safeParse(input).success, false);
});
test("Model JSON test inputs become text only at the Studio boundary", () => {
  const reply = (input: unknown, contains = "ok") =>
    JSON.stringify({
      reply: "Review",
      agent: {
        ...initial,
        tests: [
          { input: "one", contains: "ok" },
          { input, contains },
        ],
      },
    });
  for (const input of [{ ticket: 1 }, ["text"], false, 0]) {
    const raw = reply(input);
    assert.equal(
      compose(raw, undefined, [], []).agent?.tests[1].input,
      JSON.stringify(input),
    );
    assert.equal(specSchema.safeParse(JSON.parse(raw).agent).success, false);
  }
  for (const input of [null, undefined, "a".repeat(12001)])
    assert.throws(() => compose(reply(input), undefined, [], []));
  for (const contains of ["", "  ", "x".repeat(1001)])
    assert.throws(() => compose(reply("", contains), undefined, [], []));
});
test("Proposals preserve revision checks, pin copies and never authorize a tool", () => {
  const data = JSON.stringify({
    reply: "Review",
    agent: { ...initial, tool: "lookup" },
    resources: [note, tool],
  });
  const first = compose(data, undefined, [{ ...note, revision: 2 }], [skill]);
  assert.equal(first.agent?.tool, null);
  assert.deepEqual(first.agent?.skills, [
    { name: skill.name, text: skill.text },
  ]);
  assert.deepEqual(first.agent?.context, [note]);
  const edit = JSON.stringify({ reply: "Updated", resources: [update] });
  const second = compose(
    edit,
    first.agent,
    [{ ...note, revision: 3 }],
    [],
    first.resources,
    true,
  );
  assert.equal(second.resources[0].revision, 2);
  assert.equal(second.resources[1].revision, 0);
  assert.deepEqual(second.agent?.context, [update]);
  assert.deepEqual(first.agent?.context, [note]);
  assert.equal(compose(edit, initial, [], []).agent, undefined);
});

test("Model chunks reach the caller before completion and errors stay private", async (t) => {
  const parts = ['{"reply":"Hel', 'lo"}'];
  const fixture = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    assert.equal(request.stream, true);
    assert.equal(request.response_format.type, "json_object");
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    if (request.messages.at(-1).content === "fail") {
      res.end('data: {"error":{"message":"private provider error"}}\n\n');
      return;
    }
    for (const content of [...parts, null]) {
      const packet = {
        id: "a",
        model: "test",
        created: 1,
        object: "chat.completion.chunk",
        choices: [
          {
            index: 0,
            delta: content ? { content } : {},
            finish_reason: content ? null : "stop",
          },
        ],
      };
      res.write("data: " + JSON.stringify(packet) + "\n\n");
    }
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    fixture.close();
  });
  const address = fixture.address();
  assert.ok(address && typeof address === "object");
  process.env.OPENAI_BASE_URL = "http://127.0.0.1:" + address.port + "/v1";
  process.env.OPENAI_API_KEY = "fixture";
  process.env.OPENAI_MODEL = "test";
  const seen: string[] = [];
  const result = await complete(
    "JSON",
    "hello",
    [],
    (text) => {
      seen.push(text);
    },
    true,
  );
  assert.deepEqual(seen, [parts[0], parts.join("")]);
  assert.equal(result.text, parts.join(""));
  await assert.rejects(
    complete("JSON", "fail", [], () => {}, true),
    (e) =>
      e instanceof Error &&
      e.message.startsWith("Model request failed") &&
      !e.message.includes("private"),
  );
});
