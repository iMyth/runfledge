// Untrusted transforms run only inside QuickJS, never in the browser JS realm.
import { getQuickJS } from "quickjs-emscripten";
import { transform } from "sucrase";

export async function evaluate(source: string, input: string): Promise<string> {
  const js = await getQuickJS();
  const { code } = transform(source, {
    transforms: ["typescript"],
    disableESTransforms: true,
  });
  const deadline = performance.now() + 400;
  const output = js.evalCode(
    '"use strict";\n' +
      code +
      "\n;String(transform(" +
      JSON.stringify(input) +
      "))",
    {
      memoryLimitBytes: 16 * 1024 * 1024,
      maxStackSizeBytes: 512 * 1024,
      shouldInterrupt: () => performance.now() > deadline,
    },
  );
  if (typeof output !== "string" || output.length > 32000) throw Error();
  return output;
}
