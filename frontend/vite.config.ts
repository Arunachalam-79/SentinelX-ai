import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:8000", ws: true, changeOrigin: false } } },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: { three: ["three"], charts: ["recharts"], motion: ["framer-motion"], react: ["react", "react-dom", "react-router-dom", "@tanstack/react-query"] } } },
  },
});
