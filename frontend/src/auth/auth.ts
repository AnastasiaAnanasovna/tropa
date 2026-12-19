import { useQuery } from "@tanstack/react-query"
import { redirect, type LoaderFunctionArgs } from "react-router"
import { api } from "../api/client"
import { ApiError, unwrap } from "../api/errors"
import { meQuery, queryClient } from "../api/queries"
import { sessionStore, useSession } from "../api/session"
import type { components } from "../api/schema"
import { mergeGuestCart } from "../cart/merge"

export function safeNext(value: string | null): string {
  if (!value?.startsWith("/") || value.startsWith("//")
    || [...value].some((char) => char === "\\" || char.charCodeAt(0) < 32)) return "/"
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin === window.location.origin) return url.pathname + url.search + url.hash
  } catch { /* Use the storefront. */ }
  return "/"
}

export function loginPath(next: string) {
  return `/login?next=${encodeURIComponent(next)}`
}

export async function login(credentials: components["schemas"]["TokenObtainPairRequest"]) {
  const tokens = unwrap(await api.POST("/api/auth/token/", { body: credentials }))
  sessionStore.login(tokens)
  const { epoch } = sessionStore.getSnapshot()
  try { await mergeGuestCart(epoch) } catch { /* The cart retains guest items for a retry. */ }
}

export function logout() {
  sessionStore.clear()
}

export function useUser() {
  const { tokens, epoch } = useSession()
  const query = useQuery({ ...meQuery(epoch), enabled: !!tokens })
  return { user: tokens ? query.data : undefined, authenticated: !!tokens, loading: !!tokens && query.isPending }
}

export async function requireUser({ request }: LoaderFunctionArgs) {
  const { tokens, epoch } = sessionStore.getSnapshot()
  const url = new URL(request.url)
  const loginUrl = loginPath(url.pathname + url.search)
  if (!tokens) throw redirect(loginUrl)
  try {
    return await queryClient.ensureQueryData(meQuery(epoch))
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw redirect(loginUrl)
    throw error
  }
}

export async function requireManager(args: LoaderFunctionArgs) {
  const user = await requireUser(args)
  if (!user.is_manager) throw new Response("Нет доступа", { status: 403 })
  return user
}
