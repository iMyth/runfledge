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
    const output = await execute(
      job.spec,
      job.input,
      job.binding,
      job.arguments,
      event,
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
