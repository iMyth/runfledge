import { getQuickJS } from "quickjs-emscripten";
import { evaluate } from "./transform.ts";
void getQuickJS().then(
  () => self.postMessage({ ready: true }),
  () => self.postMessage({ ready: false }),
);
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
