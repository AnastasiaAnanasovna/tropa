import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"
import { loadEnv } from "vite"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_")
  const target = process.env.VITE_PROXY_TARGET ?? env.VITE_PROXY_TARGET ?? "http://127.0.0.1:8000"
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const modulePath = id.replaceAll("\\", "/")
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(modulePath)) return "vendor-react"
            if (/\/node_modules\/(react-router|cookie|set-cookie-parser)\//.test(modulePath)) return "vendor-router"
            if (/\/node_modules\/@tanstack\//.test(modulePath)) return "vendor-query"
            if (/\/node_modules\/(react-hook-form|@hookform\/resolvers|zod)\//.test(modulePath)) return "vendor-forms"
          },
        },
      },
    },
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
  }
})
