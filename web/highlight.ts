import hljs from "highlight.js/lib/core";
import ts from "highlight.js/lib/languages/typescript";
import js from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import bash from "highlight.js/lib/languages/bash";
import sql from "highlight.js/lib/languages/sql";
import yaml from "highlight.js/lib/languages/yaml";
import css from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
for (const [name, syntax] of Object.entries({
  typescript: ts,
  javascript: js,
  json,
  python,
  bash,
  sql,
  yaml,
  css,
  xml,
}))
  hljs.registerLanguage(name, syntax);
export function highlight(text: string, language: string) {
  if (!hljs.getLanguage(language)) return;
  return hljs.highlight(text, { language, ignoreIllegals: true }).value;
}
