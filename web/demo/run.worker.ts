import { evaluate } from "./transform.ts";
self.onmessage = async ({
  data,
}: {
  data: { source: string; input: string };
}) => {
  try {
    const output = await evaluate(data.source, data.input);
    self.postMessage({ output });
  } catch {
    self.postMessage({ failed: true });
  }
};
