import { studio } from "./studio.ts";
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
    return reply.code(status).send({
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
  studio(app, db);
  app.get("/api/health", async () => {
    await db`select 1`;
    return { ok: true };
  });
  app.get("/api/workspace", async () => ({
    agents:
      await db`select a.id,a.spec,a.revision,a.active,a.updated,r.spec as live from agents a left join releases r on r.agent=a.id and r.version=a.active order by a.updated desc,a.id`,
    skills:
      await db`select name,body as text from library where kind='skill' order by name`,
    library:
      await db`select kind,name,body as text,revision from library order by kind,name`,
    projects:
      await db`select id,title,agent,updated,generation,pending->'agent' is not null as proposing from projects order by updated desc`,
    tools: tools(),
    model: process.env.OPENAI_MODEL || null,
  }));
  app.post("/api/skills", async (req) => {
    const skill = skillSchema.parse(req.body);
    await db`insert into library(kind,name,body) values('skill',${skill.name},${skill.text}) on conflict(kind,name) do update set body=excluded.body,revision=library.revision+1`;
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
  app.get("/api/agents/:id/releases", async (req) => {
    const versions =
      await db`select r.version,r.spec,r.created,r.model,r.binding,r.spec=a.spec as same
         from releases r join agents a on a.id=r.agent where r.agent=${id(req)} order by r.version desc`;
    return versions.map(({ binding: signature, same, ...version }) => {
      let matchesDraft = false;
      try {
        matchesDraft = same && binding(version.spec).binding === signature;
      } catch {
        /* A disconnected version is still inspectable. */
      }
      return { ...version, matchesDraft };
    });
  });
  app.post("/api/agents/:id/releases", async (req) => {
    const agent = id(req);
    const data = z
      .object({
        revision,
        activate: revision.optional(),
        prepare: z.boolean().optional(),
        evidence: z.array(uuid).max(12).optional(),
      })
      .parse(req.body);
    return db.begin(async (sql) => {
      const [row] =
        await sql`select * from agents where id=${agent} and revision=${data.revision} for update`;
      if (!row) throw stale();
      if (data.prepare) {
        if (data.activate || !data.evidence?.length)
          throw new Problem(
            "Review the current preview or test results first.",
          );
        // A newer failed or in-progress rerun supersedes old passing evidence.
        const checked =
          await sql`select input,expected,status from runs r where agent=${agent} and version is null
          and spec=${sql.json(row.spec)} and binding=${binding(row.spec).binding} and id in ${sql(data.evidence)}
          and not exists (select 1 from runs n where n.agent=r.agent and n.version is null
             and n.spec=r.spec and n.binding=r.binding and n.created>r.created
             and n.expected is not distinct from r.expected and (r.expected is null or n.input=r.input))`;
        if (
          checked.length !== data.evidence.length ||
          checked.some((r) => !["completed", "passed"].includes(r.status))
        )
          throw stale();
        const current = specSchema.parse(row.spec);
        if (
          current.tests.length &&
          !current.tool &&
          !current.tests.every((sample) =>
            checked.some(
              (r) =>
                r.input === sample.input &&
                r.expected === sample.contains &&
                r.status === "passed",
            ),
          )
        )
          throw new Problem(
            "Run all draft samples before preparing the snapshot.",
          );
      }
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
        await sql`update agents set active=${data.prepare ? row.active : version},revision=revision+1,updated=now()
        where id=${agent} returning id,spec,revision,active`;
      return saved;
    });
  });
  app.post("/api/agents/:id/runs", async (req) => {
    const agent = id(req);
    const data = z
      .object({
        parent: uuid.optional(),
        compare: z.boolean().optional(),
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
      let pinned = row.active;
      if (data.parent) {
        const [previous] =
          await sql`select version from runs where id=${data.parent} and agent=${agent} and version is not null and expected is null and status='completed'`;
        if (!live || !previous)
          throw new Problem("Cannot continue this conversation.");
        pinned = previous.version;
      }
      const [release] = live
        ? await sql`select * from releases where agent=${agent} and version=${pinned}`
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
      const [baseline] =
        data.compare && data.target === "test" && row.active
          ? await sql`select * from releases where agent=${agent} and version=${row.active}`
          : [];
      if (
        data.compare &&
        (!baseline ||
          baseline.spec.tool ||
          baseline.binding !== binding(baseline.spec).binding)
      )
        throw new Problem("Live comparison unavailable.");
      const ids = [];
      for (const sample of samples) {
        const [run] =
          await sql`insert into runs(agent,version,spec,input,expected,model,binding,arguments,parent)
          values (${agent},${live ? pinned : null},${sql.json(spec)},${sample.input},${sample.contains},${config.model},${config.binding},
          ${data.approval ? sql.json(data.approval.arguments) : null},${data.parent ?? null}) returning id`;
        ids.push(run.id);
        if (baseline) {
          const [other] =
            await sql`insert into runs(agent,version,spec,input,expected,model,binding,comparison)
            values(${agent},${baseline.version},${sql.json(baseline.spec)},${sample.input},${sample.contains},${baseline.model},${baseline.binding},${run.id}) returning id`;
          ids.push(other.id);
        }
      }
      return { ids };
    });
  });
  const fields = db`id,parent,comparison,agent,spec->>'name' as name,version,input,status,output,events,expected,created,model`;
  app.get(
    "/api/runs",
    async () => db`select ${fields} from runs order by created desc limit 50`,
  );
  async function readRun(key: string) {
    const [run] = await db`select ${fields} from runs where id=${key}`;
    if (!run) throw missing();
    return run;
  }
  app.get("/api/agents/:id/evidence", async (req) => {
    const agent = id(req);
    const [row] = await db`select spec,active from agents where id=${agent}`;
    if (!row) throw missing();
    let signature: string;
    try {
      signature = binding(row.spec).binding;
    } catch {
      return [];
    }
    return db`with current as (select id from runs where agent=${agent} and version is null and spec=${db.json(row.spec)} and binding=${signature} order by created desc limit 40)
      select ${fields} from runs where id in (select id from current) or (comparison in (select id from current) and version=${row.active}) order by created`;
  });
  app.get("/api/runs/:id/thread", async (req) => {
    const run = await readRun(id(req));
    return db`with recursive thread as (select id,parent from runs where id=${run.id} union all select r.id,r.parent from runs r join thread t on r.id=t.parent) select ${fields} from runs where id in (select id from thread) order by created`;
  });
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
        await new Promise((r) =>
          setTimeout(
            r,
            run.status === "running" && run.model && !run.expected ? 100 : 400,
          ),
        );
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
