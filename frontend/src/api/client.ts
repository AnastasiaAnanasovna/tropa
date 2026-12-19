import createClient, { type Middleware } from "openapi-fetch"
import type { paths } from "./schema"
import { sessionStore } from "./session"

const baseUrl = () => window.location.origin
const raw = createClient<paths>({ baseUrl: baseUrl(), credentials: "omit", fetch: (req) => fetch(req) })
export const api = createClient<paths>({ baseUrl: baseUrl(), credentials: "omit", fetch: (req) => fetch(req) })

type RequestState = { copy: Request; epoch: number; access: string; publicRead: boolean }
const pendingRequests = new Map<string, RequestState>()
let refreshing: { epoch: number; promise: Promise<string | null> } | undefined

async function refreshAccess(epoch: number, previousAccess: string): Promise<string | null> {
  const current = sessionStore.getSnapshot()
  if (current.epoch !== epoch || !current.tokens) return null
  if (current.tokens.access !== previousAccess) return current.tokens.access
  if (refreshing?.epoch === epoch) return refreshing.promise

  const refresh = current.tokens.refresh
  const promise = (async () => {
    try {
      const result = await raw.POST("/api/auth/token/refresh/", { body: { refresh } })
      if (!result.data?.access) throw new Error("Refresh failed")
      sessionStore.refresh(epoch, result.data.access)
      return sessionStore.getSnapshot().epoch === epoch ? result.data.access : null
    } catch {
      sessionStore.clear(epoch)
      return null
    } finally {
      if (refreshing?.epoch === epoch) refreshing = undefined
    }
  })()
  refreshing = { epoch, promise }
  return promise
}

const publicPaths = new Set([
  "/api/catalog/categories/", "/api/catalog/products/",
  "/api/catalog/products/{slug}/", "/api/catalog/products/{slug}/reviews/",
])

const jwtMiddleware: Middleware = {
  onRequest({ request, schemaPath, id }) {
    // Public catalogue reads use the session to determine whether reviews are allowed.
    const current = sessionStore.getSnapshot()
    const authEndpoint = schemaPath === "/api/auth/register/"
      || schemaPath === "/api/auth/token/" || schemaPath === "/api/auth/token/refresh/"
    if (current.tokens && !authEndpoint) {
      request.headers.set("Authorization", `Bearer ${current.tokens.access}`)
      pendingRequests.set(id, {
        copy: request.clone(),
        epoch: current.epoch,
        access: current.tokens.access,
        publicRead: request.method === "GET" && publicPaths.has(schemaPath),
      })
    }
    return request
  },
  async onResponse({ response, id }) {
    const state = pendingRequests.get(id)
    pendingRequests.delete(id)
    if (!state || response.status !== 401) return response
    const access = await refreshAccess(state.epoch, state.access)
    if (!access && !state.publicRead) return response
    const headers = new Headers(state.copy.headers)
    if (access) headers.set("Authorization", `Bearer ${access}`)
    else headers.delete("Authorization")
    return fetch(new Request(state.copy, { headers }))
  },
  onError({ id }) {
    pendingRequests.delete(id)
  },
}

api.use(jwtMiddleware)
