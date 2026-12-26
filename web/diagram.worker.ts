import { renderMermaidSVG } from "beautiful-mermaid";
// ELK checks for document to choose between a synchronous layout engine
// and taking over the host worker's message handler. This worker owns dispatch.
Object.defineProperty(globalThis, "document", { value: {} });
// The synchronous adapter saves and restores self, which is read-only
// on WorkerGlobalScope. Shadow the getter only inside this disposable worker.
Object.defineProperty(globalThis, "self", {
  value: globalThis,
  writable: true,
});
// Only return an image. No diagram markup is inserted into the page.
self.onmessage = ({ data }) => {
  try {
    const svg = renderMermaidSVG(data.source, {
      bg: data.bg,
      fg: data.fg,
      accent: data.accent,
      transparent: true,
      font: "system-ui",
    });
    self.postMessage(svg.replace(/@import[^;]+;/g, ""));
  } catch {
    self.postMessage("");
  }
};
