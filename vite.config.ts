import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", sourcemap: false },
  optimizeDeps: { entries: ["index.html"] },
  server: {
    proxy: { "/api": "http://127.0.0.1:3001" },
    watch: { ignored: ["**/accumulated/**", "**/research/**", "**/design/**"] },
  },
});
