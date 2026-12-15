import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Vercel Analytics only works where Vercel serves /_vercel/insights.
  // Render builds leave this false so production has no console errors.
  define: {
    "import.meta.env.VITE_ON_VERCEL": JSON.stringify(
      process.env.VERCEL === "1",
    ),
  },
  build: { target: "es2022", sourcemap: false },
  optimizeDeps: { entries: ["index.html"] },
  server: {
    proxy: { "/api": "http://127.0.0.1:3001" },
    watch: { ignored: ["**/accumulated/**", "**/research/**", "**/design/**"] },
  },
});
