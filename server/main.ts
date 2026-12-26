import { connect, initialize } from "./db.ts";
import { createApp } from "./app.ts";
import { startWorker } from "./worker.ts";

const db = connect();
await initialize(db);
const app = await createApp(db);
const stop = startWorker(db);
await app.listen({ host: process.env.HOST || "127.0.0.1", port: 4180 });
console.log("RunFledge ready at http://localhost:4180");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await Promise.all([app.close(), stop()]);
    await db.end();
  });
