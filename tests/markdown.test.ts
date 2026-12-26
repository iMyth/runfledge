import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMarkdown } from "../web/markdown.ts";

test("Markdown handles tables, tasks, references and code fences", () => {
  const html = parseMarkdown(
    '> **Results**\n\n|Status|Total|\n|---|---:|\n|Passed|2|\n\n- [x] Ready\n\n[Guide][doc]\n\n~~~ts\nconst a = "<b>"\n~~~\n\n[doc]: https://example.org/help',
  );
  for (const tag of ["blockquote", "strong", "table", "th", "td", "ul"])
    assert.match(html, new RegExp("<" + tag + "[ >]"));
  assert.match(html, /☑/);
  assert.match(html, /href="https:\/\/example.org\/help"/);
  assert.match(html, /class="language-ts"/);
  assert.match(html, /&lt;b&gt;/);
});

test("Raw HTML, remote images and non-web link protocols stay inert", () => {
  const html = parseMarkdown(
    '<img src="https://example.org/image.png">\n\n![image](https://example.org/image.png)\n\n[text](javascript:alert)\n\n[local](file:///example)\n\n<script>text</script>',
  );
  assert.doesNotMatch(html, /<(?:img|script|a)\b/i);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /image/);
});

test("Keep incomplete diagrams, code examples and prices readable", () => {
  const source = "~~~mermaid\ngraph LR\nA-->B";
  assert.doesNotMatch(parseMarkdown(source), /language-mermaid diagram/);
  assert.match(parseMarkdown(source + "\n~~~"), /language-mermaid diagram/);
  assert.match(parseMarkdown("$x_i^2$"), /math-inline/);
  assert.match(parseMarkdown("$$\na+b\n$$"), /math-block/);
  assert.doesNotMatch(parseMarkdown("Pay $2 or $3 for `$x$`."), /math-inline/);
});
