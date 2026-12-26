import { ref, computed, nextTick } from "vue";
const scheme = matchMedia("(prefers-color-scheme:dark)");
const system = ref(scheme.matches);
const choice = ref(localStorage.getItem("theme"));
export const dark = computed(() =>
  choice.value ? choice.value === "dark" : system.value,
);
scheme.addEventListener("change", () => (system.value = scheme.matches));
window.addEventListener("storage", (e) => {
  if (e.key === "theme" || e.key === null)
    choice.value = localStorage.getItem("theme");
});
export function toggleTheme(event: MouseEvent) {
  const button = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const target = !dark.value;
  const apply = () => {
    choice.value = target === system.value ? null : target ? "dark" : "light";
    if (choice.value) localStorage.setItem("theme", choice.value);
    else localStorage.removeItem("theme");
  };
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion:reduce)").matches
  ) {
    apply();
    return;
  }
  const root = document.documentElement;
  root.style.setProperty("--reveal-x", button.left + button.width / 2 + "px");
  root.style.setProperty("--reveal-y", button.top + button.height / 2 + "px");
  document.startViewTransition(async () => {
    apply();
    await nextTick();
  });
}
