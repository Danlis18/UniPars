import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import prerender from "./scripts/prerender.mjs";

export default defineConfig({
  plugins: [react(), prerender()],
  server: {
    port: 5173,
    proxy: { "/api": { target: process.env.API_PROXY_TARGET || "http://127.0.0.1:8000", changeOrigin: true } },
  },
  build: {
    sourcemap: process.env.SOURCEMAP === "1",
    minify: process.env.SOURCEMAP !== "1", // для діагностики — читабельні імена функцій
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          markdown: ["react-markdown", "remark-gfm", "remark-math", "rehype-katex", "katex"],
          vendor: ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "@supabase/supabase-js"],
        },
      },
    },
  },
});
