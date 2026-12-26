export class RuntimeUnavailable extends Error {}
let engine: Promise<Worker> | undefined;

// Load once per tab. The page can start fetching the WASM before the first test.
// Each evalCode call still creates its own QuickJS runtime and context.
function ready() {
  if (!engine) {
    engine = new Promise<Worker>((resolve, reject) => {
      const worker = new Worker(new URL("./run.worker.ts", import.meta.url), {
        type: "module",
      });
      const timer = setTimeout(fail, 60000);
      function fail() {
        clearTimeout(timer);
        worker.terminate();
        reject(new RuntimeUnavailable());
      }
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        if (!data.ready) return fail();
        clearTimeout(timer);
        resolve(worker);
      };
    }).catch(() => {
      engine = undefined;
      throw new RuntimeUnavailable();
    });
  }
  return engine;
}

export function warmup() {
  // A failed prefetch can be retried when the visitor runs an agent.
  void ready().catch(() => {});
}

async function run(source: string, input: string) {
  const worker = await ready();
  return new Promise<string>((resolve, reject) => {
    // The watchdog for a hung parser starts only after all assets are loaded.
    const timer = setTimeout(fail, 3000);
    function fail() {
      clearTimeout(timer);
      worker.terminate();
      engine = undefined;
      reject(new Error("Transform failed"));
    }
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      if (typeof data.output === "string") resolve(data.output);
      else reject(new Error("Transform failed"));
    };
    worker.postMessage({ source, input });
  });
}

// Keep requests serialized even in browsers without the Web Locks API.
let queue = Promise.resolve();
export function execute(source: string, input: string) {
  const result = queue.then(() => run(source, input));
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
