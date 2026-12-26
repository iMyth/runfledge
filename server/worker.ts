import type { DB } from "./db.ts";
import { execute, Problem } from "./runtime.ts";

export async function work(db: DB) {
  const [job] = await db`update runs set status='running' where id=(
    select id from runs where status='queued' order by created for update skip locked limit 1
  ) returning *`;
  if (!job) return false;
  const event = async (line: string) => {
    await db`update runs set events=array_append(events,${line}::text) where id=${job.id}`;
  };
  try {
    const previous = job.parent
      ? await db`with recursive chain as (
select input,output,parent,1 as n from runs where id=${job.parent}
union all select r.input,r.output,r.parent,c.n+1 from runs r join chain c on r.id=c.parent where c.n<6
) select input,output from chain order by n desc`
      : [];
    let lastWrite = 0;
    const output = await execute(
      job.spec,
      job.input,
      job.binding,
      job.arguments,
      event,
      previous.flatMap((row) => [
        { role: "user" as const, content: row.input.slice(0, 2000) },
        { role: "assistant" as const, content: row.output.slice(0, 3000) },
      ]),
      job.expected
        ? undefined
        : async (partial) => {
            // Bound database writes independently of the model's token rate.
            if (Date.now() - lastWrite < 90) return;
            lastWrite = Date.now();
            await db`update runs set output=${partial} where id=${job.id}`;
          },
    );
    const state = !job.expected
      ? "completed"
      : output.includes(job.expected)
        ? "passed"
        : "failed";
    if (job.expected)
      await event(
        state === "passed" ? "Assertion passed" : "Expected text missing",
      );
    await db`update runs set status=${state}, output=${output} where id=${job.id}`;
  } catch (error) {
    const message = error instanceof Problem ? error.message : "Run failed.";
    await db`update runs set status='failed', output=${message} where id=${job.id}`;
  }
  return true;
}
export function startWorker(db: DB) {
  let stopped = false;
  const done = (async () => {
    while (!stopped) {
      try {
        if (await work(db)) continue;
      } catch {
        console.error("Worker storage error");
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  })();
  return () => {
    stopped = true;
    return done;
  };
}
