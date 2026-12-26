import Fastify from "fastify";
import cookies from "@fastify/cookie";
import limit from "@fastify/rate-limit";
import files from "@fastify/static";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { DB } from "./db.ts";
import { author, binding, Problem, tools } from "./runtime.ts";
import { auth } from "./auth.ts";
import { inputText, specSchema, skillSchema } from "../shared/spec.ts";

const uuid = z.string().uuid();
const revision = z.number().int().positive();
function id(req: { params: unknown }) {
  return z.object({ id: uuid }).parse(req.params).id;
}
const stale = () =>
  new Problem(
    "Draft changed. Export your edits and reload the workspace.",
    409,
  );
const missing = () => new Problem("Agent, version or run not found.", 404);
export async function createApp(db: DB, serveUI = true) {
  const app = Fastify({ bodyLimit: 1024 * 1024, logger: false });
  await app.register(cookies);
  await app.register(limit, { global: false });
  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return reply
        .code(400)
        .send({ error: issue.path.join(".") + " " + issue.message });
    }
    const status = error.statusCode ?? 500;
    return reply
      .code(status)
      .send({
        error:
          error instanceof Problem
            ? error.message
            : status === 429
              ? "Too many attempts. Wait a minute."
              : status >= 500
                ? "Server error."
                : "Invalid request.",
      });
  });
  auth(app, db);
  app.get("/api/health", async () => {
    await db`select 1`;
    return { ok: true };
  });
  app.get("/api/workspace", async () => ({
    agents:
      await db`select id,spec,revision,active from agents order by updated desc,id`,
    skills: await db`select name,body as text from skills order by name`,
    tools: tools(),
    model: process.env.OPENAI_MODEL || null,
  }));
  app.post("/api/skills", async (req) => {
    const skill = skillSchema.parse(req.body);
    await db`insert into skills(name,body) values(${skill.name},${skill.text}) on conflict(name) do update set body=excluded.body`;
    return skill;
  });
  app.post("/api/design", async (req) => {
    const body = z
      .object({ goal: inputText, current: specSchema.optional() })
      .parse(req.body);
    return author(body.goal, body.current);
  });
  app.post("/api/agents", async (req) => {
    const spec = specSchema.parse(req.body);
    const [row] =
      await db`insert into agents(spec) values(${db.json(spec)}) returning id,spec,revision,active`;
    return row;
  });
  app.put("/api/agents/:id", async (req) => {
    const data = z.object({ spec: specSchema, revision }).parse(req.body);
    const [row] =
      await db`update agents set spec=${db.json(data.spec)},revision=revision+1,updated=now()
      where id=${id(req)} and revision=${data.revision} returning id,spec,revision,active`;
    if (!row) throw stale();
    return row;
  });
  app.get(
    "/api/agents/:id/releases",
    async (req) =>
      db`select version,spec,created,model from releases where agent=${id(req)} order by version desc`,
  );
  app.post("/api/agents/:id/releases", async (req) => {
    const agent = id(req);
    const data = z
      .object({ revision, activate: revision.optional() })
      .parse(req.body);
    return db.begin(async (sql) => {
      const [row] =
        await sql`select * from agents where id=${agent} and revision=${data.revision} for update`;
      if (!row) throw stale();
      let version = data.activate;
      if (version) {
        const [existing] =
          await sql`select * from releases where agent=${agent} and version=${version}`;
        if (!existing) throw missing();
        if (binding(existing.spec).binding !== existing.binding)
          throw new Problem(
            "This version requires its original provider and tool configuration.",
          );
      } else {
        const snapshot = binding(row.spec);
        const [next] =
          await sql`select coalesce(max(version),0)+1 as v from releases where agent=${agent}`;
        version = Number(next.v);
        await sql`insert into releases(agent,version,spec,model,binding) values
         (${agent},${version},${sql.json(row.spec)},${snapshot.model},${snapshot.binding})`;
      }
      const [saved] =
        await sql`update agents set active=${version},revision=revision+1,updated=now()
        where id=${agent} returning id,spec,revision,active`;
      return saved;
    });
  });
  app.post("/api/agents/:id/runs", async (req) => {
    const agent = id(req);
    const data = z
      .object({
        target: z.enum(["draft", "live", "test"]),
        revision: revision.optional(),
        input: inputText.optional(),
        approval: z
          .object({
            tool: z.string(),
            arguments: z.record(z.string(), z.json()),
          })
          .optional(),
      })
      .strict()
      .parse(req.body);
    return db.begin(async (sql) => {
      const [row] = await sql`select * from agents where id=${agent} for share`;
      if (!row) throw missing();
      const live = data.target === "live";
      if (
        (!live || data.revision !== undefined) &&
        row.revision !== data.revision
      )
        throw stale();
      const [release] = live
        ? await sql`select * from releases where agent=${agent} and version=${row.active}`
        : [row];
      if (!release) throw new Problem("Publish a version first.");
      const spec = specSchema.parse(release.spec);
      const config = binding(spec);
      if (live && release.binding !== config.binding)
        throw new Problem("Provider configuration changed. Publish again.");
      if (
        spec.tool &&
        (data.target === "test" ||
          data.approval?.tool !== spec.tool ||
          !data.revision)
      )
        throw new Problem(
          "Explicit tool approval and current revision required. Automated tests cannot invoke tools.",
        );
      const samples =
        data.target === "test"
          ? spec.tests
          : [{ input: inputText.parse(data.input), contains: null }];
      if (!samples.length) throw new Problem("Add at least one test.");
      const ids = [];
      for (const sample of samples) {
        const [run] =
          await sql`insert into runs(agent,version,spec,input,expected,model,binding,arguments)
          values (${agent},${live ? row.active : null},${sql.json(spec)},${sample.input},${sample.contains},${config.model},${config.binding},
          ${data.approval ? sql.json(data.approval.arguments) : null}) returning id`;
        ids.push(run.id);
      }
      return { ids };
    });
  });
  const fields = db`id,agent,spec->>'name' as name,version,input,status,output,events,expected,created,model`;
  app.get(
    "/api/runs",
    async () => db`select ${fields} from runs order by created desc limit 50`,
  );
  async function readRun(key: string) {
    const [run] = await db`select ${fields} from runs where id=${key}`;
    if (!run) throw missing();
    return run;
  }
  app.get("/api/runs/:id", async (req) => readRun(id(req)));
  app.get("/api/runs/:id/events", async (req, reply) => {
    const key = id(req);
    let run = await readRun(key);
    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    try {
      let last = "";
      while (!reply.raw.destroyed) {
        const value = JSON.stringify(run);
        if (last !== value) reply.raw.write("data: " + value + "\n\n");
        last = value;
        if (!["queued", "running"].includes(run.status)) break;
        await new Promise((r) => setTimeout(r, 400));
        run = await readRun(key);
      }
    } finally {
      reply.raw.end();
    }
  });
  if (serveUI)
    await app.register(files, {
      root: fileURLToPath(new URL("../dist", import.meta.url)),
    });
  return app;
}
