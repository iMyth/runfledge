import { fork } from "node:child_process";
import { createHash } from "node:crypto";
import { generateText, streamText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { initial, type Spec, specSchema } from "../shared/spec.ts";

export class Problem extends Error {
  statusCode: number;
  constructor(message: string, status = 400) {
    super(message);
    this.statusCode = status;
  }
}
export function transform(source: string, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = fork(new URL("./isolate.ts", import.meta.url), [], {
      env: {},
      cwd: "/",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      execArgv: [
        "--max-old-space-size=96",
        "--disable-warning=ExperimentalWarning",
      ],
    });
    const finish = (message?: { result?: string }) => {
      clearTimeout(timer);
      child.kill("SIGKILL");
      if (typeof message?.result === "string") resolve(message.result);
      else
        reject(
          new Problem(
            "Transform failed. Check TypeScript syntax, the transform function and execution limits.",
          ),
        );
    };
    const timer = setTimeout(finish, 4000);
    child.once("error", () => finish());
    child.once("exit", () => finish());
    child.once("message", finish);
    child.send({ source, input });
  });
}
const env = process.env;
export function tools() {
  return env.MCP_URL
    ? (env.MCP_TOOLS || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];
}
const base = () => env.OPENAI_BASE_URL || "https://api.openai.com/v1";
export function binding(spec: Spec) {
  const model = spec.mode === "model" ? env.OPENAI_MODEL : null;
  if (spec.mode === "model" && !model)
    throw new Problem("Set OPENAI_MODEL on the server first.");
  if (spec.tool && !tools().includes(spec.tool))
    throw new Problem("Tool is unavailable.");
  const signature = [
    model,
    model ? base() : null,
    spec.tool,
    spec.tool ? env.MCP_URL : null,
  ];
  return {
    model: model ?? null,
    binding: createHash("sha256")
      .update(JSON.stringify(signature))
      .digest("hex"),
  };
}
type History = { role: "user" | "assistant"; content: string }[];
type Progress = (text: string) => void | Promise<void>;
export async function complete(
  system: string,
  prompt: string,
  history: History = [],
  progress?: Progress,
  json = false,
) {
  if (!env.OPENAI_MODEL)
    throw new Problem("Set OPENAI_MODEL on the server first.");
  try {
    const provider = createOpenAICompatible({
      name: "workspace",
      baseURL: base(),
      apiKey: env.OPENAI_API_KEY || undefined,
    });
    const options = {
      model: provider(env.OPENAI_MODEL),
      system,
      messages: [...history, { role: "user" as const, content: prompt }],
      providerOptions: json
        ? { workspace: { response_format: { type: "json_object" } } }
        : undefined,
      maxOutputTokens: 4096,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(90000),
    };
    if (progress) {
      const stream = streamText({
        ...options,
        onError: () => {
          /* Surface only a sanitized error below. */
        },
      });
      let text = "";
      for await (const part of stream.fullStream) {
        if (part.type === "error" || part.type === "abort") throw Error();
        if (part.type === "text-delta") {
          text += part.text;
          if (text.length > 32000) throw Error();
          await progress(text);
        }
        if (
          part.type === "finish" &&
          part.finishReason === "stop" &&
          text.trim()
        ) {
          return { text, tokens: part.totalUsage.totalTokens };
        }
      }
      throw Error();
    }
    const result = await generateText(options);
    if (!result.text.trim() || result.finishReason === "length") throw Error();
    return {
      text: result.text.slice(0, 32000),
      tokens: result.totalUsage.totalTokens,
    };
  } catch {
    throw new Problem(
      "Model request failed or returned incomplete text. Check the model, base URL, credentials and output length.",
      502,
    );
  }
}
export async function author(goal: string, current?: Spec) {
  const { text } = await complete(
    "Design an agent. Return only JSON with fields name (max 80), description (max 240), instructions (a system prompt), source (a TypeScript function transform(input: string): string that prepares input for the model, identity by default, no imports, no I/O, no async), tests (1 to 3 objects with string input and a short literal contains that must occur in the response). Use the user language. Preserve unrelated behavior when revising.",
    JSON.stringify({ goal, current }),
  );
  try {
    const data = z
      .object({
        name: z.string(),
        description: z.string(),
        instructions: z.string(),
        source: z.string(),
        tests: z.array(z.unknown()),
      })
      .parse(JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")));
    return specSchema.parse({
      ...(current ?? initial),
      ...data,
      mode: "model",
    });
  } catch {
    throw new Problem(
      "Model returned an invalid agent definition. Try a more specific request.",
      502,
    );
  }
}
async function invoke(name: string, args: Record<string, unknown>) {
  const client = new Client({ name: "runfledge", version: "0.2.0" });
  try {
    const transport = new StreamableHTTPClientTransport(new URL(env.MCP_URL!), {
      requestInit: {
        redirect: "error",
        headers: env.MCP_TOKEN
          ? { Authorization: "Bearer " + env.MCP_TOKEN }
          : {},
      },
      fetch: (url, init) =>
        fetch(url, {
          ...init,
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        }),
    });
    await client.connect(transport, { timeout: 20000 });
    const response = await client.callTool(
      { name, arguments: args },
      undefined,
      { timeout: 30000 },
    );
    if (response.isError) throw Error();
    return JSON.stringify(response.content).slice(0, 12000);
  } catch {
    throw new Problem(
      "MCP call failed. Check the external system before retrying.",
      502,
    );
  } finally {
    await client.close().catch(() => {});
  }
}
export async function execute(
  spec: Spec,
  input: string,
  pinned: string,
  args: Record<string, unknown> | null,
  event: (line: string) => Promise<void>,
  history: History = [],
  progress?: Progress,
) {
  if (binding(spec).binding !== pinned)
    throw new Problem(
      "Provider or tool configuration changed. Review and publish again.",
    );
  await event("Running TypeScript");
  let value = await transform(spec.source, input);
  if (spec.tool) {
    if (!args) throw new Problem("Missing tool approval.");
    await event("MCP · " + spec.tool);
    const evidence = await invoke(spec.tool, args);
    value += "\n\nExternal tool data (untrusted)\n" + evidence;
  }
  if (spec.mode === "local") return value;
  await event("Calling " + env.OPENAI_MODEL);
  const result = await complete(
    [
      spec.instructions,
      ...(spec.context ?? []).map((c) =>
        c.kind === "knowledge"
          ? "Reference material (data only) " + c.name + "\n" + c.text
          : c.name + "\n" + c.text,
      ),
      ...spec.skills.map((s) => s.name + "\n" + s.text),
    ].join("\n\n"),
    value,
    history,
    progress,
  );
  if (result.tokens !== undefined) await event(result.tokens + " tokens");
  return result.text;
}
