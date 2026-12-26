<script setup lang="ts">
import { ref, watchEffect } from "vue";
import purify from "dompurify";
import { dark } from "./theme.ts";
import { parseMarkdown } from "./markdown.ts";
import { t } from "./client.ts";
import "./markdown.css";
const props = defineProps<{ text: string; streaming?: boolean }>();
const root = ref<HTMLElement>();
function decorateCode(pre: HTMLPreElement, signal: AbortSignal) {
  const code = pre.querySelector("code")!;
  const raw = code.textContent || "";
  const language = code.classList[0]?.slice("language-".length) || "text";
  const box = document.createElement("div");
  box.className = "snippet";
  const bar = document.createElement("div");
  bar.className = "line";
  bar.textContent = language;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = t("Copy code", "复制代码");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(raw);
      copy.textContent = t("Copied", "已复制");
    } catch {
      copy.textContent = t("Select and copy", "请手动复制");
    }
    setTimeout(() => {
      copy.textContent = t("Copy code", "复制代码");
    }, 1600);
  };
  bar.append(copy);
  pre.replaceWith(box);
  box.append(bar, pre);
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", language);
  if (raw.length > 16000) return;
  if (
    code.classList.contains("diagram") &&
    raw.length < 4000 &&
    raw.split("\n").length < 90
  ) {
    diagram(box, pre, raw, signal);
  } else if (language !== "text" && language !== "mermaid") {
    void import("./highlight.ts")
      .then(({ highlight }) => {
        if (signal.aborted) return;
        const html = highlight(raw, language);
        if (html)
          code.replaceChildren(
            purify.sanitize(html, {
              RETURN_DOM_FRAGMENT: true,
              ALLOWED_TAGS: ["span"],
              ALLOWED_ATTR: ["class"],
            }) ?? raw,
          );
      })
      .catch(() => {});
  }
}
function diagram(
  box: HTMLElement,
  pre: HTMLElement,
  source: string,
  signal: AbortSignal,
) {
  const style = getComputedStyle(box);
  const worker = new Worker(new URL("./diagram.worker.ts", import.meta.url), {
    type: "module",
  });
  const timer = setTimeout(stop, 6000);
  function stop() {
    clearTimeout(timer);
    worker.terminate();
    signal.removeEventListener("abort", stop);
  }
  signal.addEventListener("abort", stop);
  worker.onerror = stop;
  worker.onmessage = ({ data }) => {
    stop();
    if (signal.aborted || !data) return;
    const image = document.createElement("img");
    image.alt = t("Mermaid diagram", "Mermaid 图表");
    image.onload = () => {
      if (signal.aborted) return;
      const details = document.createElement("details"),
        summary = document.createElement("summary");
      summary.textContent = t("Diagram source", "查看图表源码");
      details.append(summary, pre);
      box.append(image, details);
    };
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(data);
  };
  worker.postMessage({
    source,
    bg: style.getPropertyValue("--canvas"),
    fg: style.getPropertyValue("--text"),
    accent: style.getPropertyValue("--blue"),
  });
}
watchEffect(
  (cleanup) => {
    const el = root.value;
    if (!el) return;
    const source = props.text;
    const streaming = props.streaming;
    if (/mermaid/i.test(source)) void dark.value;
    const abort = new AbortController();
    cleanup(() => abort.abort());
    try {
      const html = parseMarkdown(source);
      const fragment = purify.sanitize(html, {
        RETURN_DOM_FRAGMENT: true,
        ALLOWED_TAGS: [
          "p",
          "br",
          "hr",
          "strong",
          "em",
          "del",
          "a",
          "span",
          "code",
          "pre",
          "blockquote",
          "ul",
          "ol",
          "li",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "table",
          "thead",
          "tbody",
          "tr",
          "th",
          "td",
        ],
        ALLOWED_ATTR: ["href", "start", "class", "align"],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
      });
      if (!fragment) throw Error("Empty sanitized result");
      for (const link of fragment.querySelectorAll("a")) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      for (const th of fragment.querySelectorAll("th")) th.scope = "col";
      for (const table of fragment.querySelectorAll("table")) {
        const wrapper = document.createElement("div");
        wrapper.className = "md-table";
        wrapper.tabIndex = 0;
        table.replaceWith(wrapper);
        wrapper.append(table);
      }
      el.replaceChildren(fragment);
    } catch {
      el.textContent = source;
      return;
    }
    if (streaming) return;
    for (const pre of el.querySelectorAll("pre")) {
      try {
        decorateCode(pre, abort.signal);
      } catch {
        /* The original code remains readable. */
      }
    }
    const formulas = el.querySelectorAll<HTMLElement>(
      ".math-inline,.math-block",
    );
    if (formulas.length)
      void Promise.all([import("katex"), import("katex/dist/katex.min.css")])
        .then(([{ default: katex }]) => {
          if (abort.signal.aborted) return;
          for (const span of formulas) {
            const raw = span.textContent || "";
            const displayMode = span.classList.contains("math-block");
            const n = raw.startsWith("$") && !displayMode ? 1 : 2;
            if (raw.length > 2048) continue;
            try {
              katex.render(raw.slice(n, -n), span, {
                trust: false,
                throwOnError: true,
                displayMode,
                maxSize: 20,
                maxExpand: 500,
                strict: "error",
              });
            } catch {
              span.textContent = raw;
            }
          }
        })
        .catch(() => {});
  },
  { flush: "post" },
);
</script>
<template><div ref="root" class="markdown"></div></template>
