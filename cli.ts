import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { specSchema, type Agent, type Run } from "./shared/spec.ts";
const [command, id, ...args] = process.argv.slice(2);
async function api<T>(path: string, body?: unknown): Promise<T> {
  if (!process.env.RUNFLEDGE_TOKEN)
    throw Error("Configure RUNFLEDGE_TOKEN in .env first.");
  const response = await fetch("http://127.0.0.1:4180/api/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: {
      authorization: "Bearer " + process.env.RUNFLEDGE_TOKEN,
      "x-runfledge": "1",
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw Error((await response.json()).error);
  return response.json() as Promise<T>;
}
async function main() {
  if (!command || command === "help")
    return "Commands: list | import FILE | export ID | run ID INPUT | test ID | publish ID | rollback ID VERSION | logs";
  if (command === "logs") return api("runs");
  if (command === "import")
    return api(
      "agents",
      specSchema.parse(JSON.parse(await readFile(id, "utf8"))),
    );
  const { agents } = await api<{ agents: Agent[] }>("workspace");
  if (command === "list")
    return agents.map((a) => ({
      id: a.id,
      name: a.spec.name,
      active: a.active,
    }));
  const agent = agents.find((a) => a.id === id);
  if (!agent) throw Error("Unknown agent ID. Try list.");
  const root = "agents/" + agent.id;
  const revision = agent.revision;
  if (command === "export") return agent.spec;
  if (command === "publish") return api(root + "/releases", { revision });
  if (command === "rollback") {
    if (!/^[1-9]\d*$/.test(args[0] || "")) throw Error("Version required");
    return api(root + "/releases", { revision, activate: Number(args[0]) });
  }
  if (command !== "run" && command !== "test")
    throw Error("Unknown command. Try help.");
  const { ids } = await api<{ ids: string[] }>(root + "/runs", {
    revision,
    target: command === "test" ? "test" : "live",
    input: args.join(" ") || undefined,
  });
  const results: Run[] = [];
  for (const id of ids) {
    let run;
    do {
      await wait(350);
      run = await api<Run>("runs/" + id);
    } while (["queued", "running"].includes(run.status));
    if (run.status === "failed") process.exitCode = 1;
    results.push(run);
  }
  return results;
}
try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
