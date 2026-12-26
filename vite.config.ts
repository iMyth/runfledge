import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? "/runfledge/" : "/",
  worker: { format: "es" },
  root: "web",
  plugins: [vue()],
  build: {
    outDir: mode === "demo" ? "../dist-demo" : "../dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("/node_modules/@vue/") ||
            id.includes("/node_modules/vue/")
          )
            return "vue-runtime";
        },
      },
    },
  },
}));
