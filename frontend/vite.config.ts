import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

const target = process.env.VITE_PROXY_TARGET ?? "http://127.0.0.1:8000"

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": { target, changeOrigin: false },
      "/media": { target, changeOrigin: false },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    environmentOptions: { jsdom: { url: "http://localhost:5173/" } },
  },
})
