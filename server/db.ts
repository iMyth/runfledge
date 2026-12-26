import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { specSchema } from "../shared/spec.ts";
export function connect() {
  const target = process.env.RUNFLEDGE_DATABASE_URL;
  return target
    ? postgres(target, { onnotice: () => {} })
    : postgres({
        path: "/var/run/postgresql/.s.PGSQL.5432",
        database: "runfledge",
        username: "runfledge",
        onnotice: () => {},
      });
}
export type DB = ReturnType<typeof connect>;
export async function initialize(db: DB) {
  await db.file(new URL("tables.sql", import.meta.url));
  await db.begin(async (sql) => {
    const [added] =
      await sql`insert into settings(id) values (1) on conflict do nothing returning id`;
    if (!added) return;
    for (const name of ["extract-links", "triage", "changelog"]) {
      const file = new URL(`../examples/${name}.json`, import.meta.url);
      const spec = specSchema.parse(JSON.parse(await readFile(file, "utf8")));
      await sql`insert into agents (spec) values (${sql.json(spec)})`;
    }
  });
  // One app process per workspace. Never repeat a tool invocation after a crash.
  await db`update runs set status='failed', output='Run interrupted by server restart. Check external effects before retrying.' where status='running'`;
}
