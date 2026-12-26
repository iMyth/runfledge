// A fresh process and QuickJS heap for every transform. No host functions are installed.
import { getQuickJS } from "quickjs-emscripten";
import { stripTypeScriptTypes } from "node:module";

process.once(
  "message",
  async ({ source, input }: { source: string; input: string }) => {
    try {
      const program = stripTypeScriptTypes(source);
      const js = await getQuickJS();
      const deadline = Date.now() + 400;
      const result = js.evalCode(
        `"use strict";\n${program}\n;String(transform(${JSON.stringify(input)}))`,
        {
          memoryLimitBytes: 16 * 1024 * 1024,
          maxStackSizeBytes: 512 * 1024,
          shouldInterrupt: () => Date.now() > deadline,
        },
      );
      if (typeof result !== "string" || result.length > 32000) throw Error();
      process.send?.({ result });
    } catch {
      process.send?.({ error: true });
    }
  },
);
