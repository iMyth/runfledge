import { Marked, type MarkedExtension } from "marked";
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function formula(
  block: boolean,
): NonNullable<MarkedExtension["extensions"]>[number] {
  const name = block ? "blockEquation" : "inlineEquation";
  return {
    name,
    level: block ? "block" : "inline",
    start(source) {
      return block
        ? source.search(/^(\$\$|\\\[)/m)
        : source.search(/\$|\\[([]/);
    },
    tokenizer(source) {
      const display = source.startsWith("$$") || source.startsWith("\\[");
      if (block && !display) return;
      const raw = (
        source.startsWith("$$")
          ? /^\$\$[\s\S]+?\$\$/
          : source.startsWith("\\[")
            ? /^\\\[[\s\S]+?\\\]/
            : source.startsWith("\\(")
              ? /^\\\([^\n]+?\\\)/
              : /^\$(?!\s|\$)(?:\\[^\n]|[^\n\\\x60$])+(?<!\s)\$(?![\d$])/
      ).exec(source)?.[0];
      if (!raw || (block && !/^\s*(?:\n|$)/.test(source.slice(raw.length))))
        return;
      return { type: name, raw, display };
    },
    renderer(token) {
      return (
        '<span class="' +
        (token.display ? "math-block" : "math-inline") +
        '">' +
        escape(token.raw) +
        "</span>"
      );
    },
  };
}
const parser = new Marked({ gfm: true, breaks: true, async: false });
parser.use({
  extensions: [formula(true), formula(false)],
  renderer: {
    html: ({ text }) => escape(text),
    image: ({ text }) => escape(text),
    checkbox: ({ checked }) => (checked ? "☑ " : "☐ "),
    link({ tokens, href }) {
      const label = this.parser.parseInline(tokens);
      try {
        const address = new URL(href);
        if (["https:", "http:", "mailto:", "tel:"].includes(address.protocol))
          return '<a href="' + escape(address.href) + '">' + label + "</a>";
      } catch {
        /* Invalid and relative destinations keep the label. */
      }
      return label;
    },
    code({ raw, text, lang }) {
      const language =
        /^[A-Za-z0-9_+.#-]{1,32}(?=\s|$)/
          .exec(lang || "")?.[0]
          ?.toLowerCase() || "text";
      const fence = raw.trimStart().match(/^(`{3,}|~{3,})/)?.[0];
      const last = raw.trimEnd().split("\n").at(-1)?.trim();
      const diagram =
        language === "mermaid" &&
        fence &&
        last?.startsWith(fence) &&
        /^(?:`+|~+)$/.test(last);
      return (
        '<pre><code class="language-' +
        language +
        (diagram ? " diagram" : "") +
        '">' +
        escape(text) +
        "</code></pre>"
      );
    },
  },
});
// The result is intermediate markup. The only DOM sink is the allowlist in Markdown.vue.
export function parseMarkdown(source: string) {
  return parser.parse(source, { async: false });
}
