import { useSyncExternalStore } from "react"
import type { components } from "./schema"

type Tokens = components["schemas"]["TokenObtainPair"]
type Session = Readonly<{ tokens: Tokens | null; epoch: number }>
const storageKey = "tropa.session"
const listeners = new Set<() => void>()

function readTokens(): Tokens | null {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "null")
    if (raw && typeof raw === "object" && "access" in raw && "refresh" in raw
      && typeof raw.access === "string" && typeof raw.refresh === "string") {
      return { access: raw.access, refresh: raw.refresh }
    }
  } catch { /* Storage may be disabled. */ }
  return null
}

let session: Session = { tokens: readTokens(), epoch: 0 }

function publish(next: Session) {
  session = next
  try {
    if (next.tokens) sessionStorage.setItem(storageKey, JSON.stringify(next.tokens))
    else sessionStorage.removeItem(storageKey)
  } catch { /* Keep the in-memory session. */ }
  listeners.forEach((listener) => listener())
}

export const sessionStore = {
  getSnapshot: () => session,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  login(tokens: Tokens) {
    publish({ tokens, epoch: session.epoch + 1 })
  },
  refresh(epoch: number, access: string) {
    if (session.epoch === epoch && session.tokens) {
      publish({ ...session, tokens: { ...session.tokens, access } })
    }
  },
  clear(epoch = session.epoch) {
    if (session.epoch === epoch && session.tokens) {
      publish({ tokens: null, epoch: epoch + 1 })
    }
  },
}

export function useSession() {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.getSnapshot)
}
