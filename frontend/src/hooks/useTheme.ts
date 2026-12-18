import { useSyncExternalStore } from "react"

type Theme = "light" | "dark"
const key = "tropa.theme"
const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null
let explicit: Theme | null = null
try {
  const stored = localStorage.getItem(key)
  explicit = stored === "light" || stored === "dark" ? stored : null
} catch { /* Use system preference. */ }
let theme: Theme = explicit ?? (media?.matches ? "dark" : "light")
const listeners = new Set<() => void>()

function apply(next: Theme) {
  theme = next
  document.documentElement.dataset.theme = next
  listeners.forEach((listener) => listener())
}
apply(theme)
media?.addEventListener("change", (event) => {
  if (explicit === null) apply(event.matches ? "dark" : "light")
})
window.addEventListener("storage", (event) => {
  if (event.key === key || event.key === null) {
    explicit = event.newValue === "light" || event.newValue === "dark" ? event.newValue : null
    apply(explicit ?? (media?.matches ? "dark" : "light"))
  }
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useTheme() {
  const value = useSyncExternalStore(subscribe, () => theme)
  return {
    theme: value,
    toggle() {
      explicit = value === "light" ? "dark" : "light"
      try { localStorage.setItem(key, explicit) } catch { /* Use memory. */ }
      apply(explicit)
    },
  }
}
