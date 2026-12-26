// A fresh worker also bounds parsing time and isolates consecutive runs.
export function execute(source: string, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./run.worker.ts", import.meta.url), {
      type: "module",
    });
    const timer = setTimeout(() => finish(), 12000);
    function finish(output?: string) {
      clearTimeout(timer);
      worker.terminate();
      if (typeof output === "string") resolve(output);
      else reject(new Error("Transform failed"));
    }
    worker.onerror = () => finish();
    worker.onmessage = (event) => finish(event.data?.output);
    worker.postMessage({ source, input });
  });
}
