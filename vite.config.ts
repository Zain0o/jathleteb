import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", sourcemap: false },
  optimizeDeps: { entries: ["index.html"] },
  server: {
    watch: { ignored: ["**/accumulated/**", "**/research/**", "**/design/**"] },
  },
});
