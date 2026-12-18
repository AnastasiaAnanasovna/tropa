import { useSyncExternalStore } from "react"
import type { Cart, CartItem, Product } from "../api/queries"
import { z } from "../lib/zod"

const key = "tropa.guest-cart"
const decimal = z.string().regex(/^\d+(?:\.\d{1,2})?$/)
const storedItems = z.array(z.object({
  product_id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  image: z.string().nullable(),
  stock: z.number().int().nonnegative(),
  price: decimal,
  weight_kg: decimal,
  is_hazardous: z.boolean(),
  quantity: z.number().int().positive(),
  total: decimal,
})).max(100)

export function summarize(items: CartItem[]): Cart {
  const normalized = items.map((item) => ({
    ...item, total: (Number(item.price) * item.quantity).toFixed(2),
  }))
  return {
    items: normalized,
    total: normalized.reduce((sum, item) => sum + Number(item.total), 0).toFixed(2),
    total_weight_kg: normalized.reduce((sum, item) =>
      sum + Number(item.weight_kg) * item.quantity, 0).toFixed(2),
    has_hazardous: normalized.some((item) => item.is_hazardous),
  }
}

export const emptyCart = summarize([])

function read(): Cart {
  try {
    const data = storedItems.safeParse(JSON.parse(localStorage.getItem(key) ?? "[]"))
    if (data.success) return summarize(data.data)
  } catch { /* Invalid or unavailable storage. */ }
  return emptyCart
}
let snapshot = read()
const listeners = new Set<() => void>()
function update(items: CartItem[], persist = true) {
  snapshot = summarize(items)
  if (persist) {
    try { localStorage.setItem(key, JSON.stringify(snapshot.items)) } catch { /* Use memory. */ }
  }
  listeners.forEach((listener) => listener())
}
window.addEventListener("storage", (event) => {
  if (event.key === key || event.key === null) update(read().items, false)
})

export function cartLine(product: Product): CartItem {
  return {
    product_id: product.id, name: product.name, slug: product.slug, image: product.image,
    stock: product.stock, price: product.price, weight_kg: product.weight_kg,
    is_hazardous: product.is_hazardous, quantity: 1, total: product.price,
  }
}

export function withQuantity(cart: Cart, line: CartItem, quantity: number): Cart {
  const existing = cart.items.find((item) => item.product_id === line.product_id)
  const items = cart.items.filter((item) => item.product_id !== line.product_id)
  if (quantity > 0) {
    const position = existing ? cart.items.indexOf(existing) : items.length
    items.splice(position, 0, { ...line, quantity })
  }
  return summarize(items)
}

export const guestCart = {
  getSnapshot: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  set(line: CartItem, quantity: number) {
    const bounded = Math.max(0, Math.min(quantity, line.stock))
    if (bounded > 0 && snapshot.items.length >= 100
      && !snapshot.items.some((item) => item.product_id === line.product_id)) {
      throw new Error("В гостевую корзину можно добавить до 100 разных товаров.")
    }
    update(withQuantity(snapshot, line, bounded).items)
  },
  completeMerge(merged: Cart) {
    const quantities = new Map(merged.items.map((item) => [item.product_id, item.quantity]))
    update(snapshot.items.flatMap((item) => {
      const quantity = Math.max(0, item.quantity - (quantities.get(item.product_id) ?? 0))
      return quantity ? [{ ...item, quantity }] : []
    }))
  },
  clear() { update([]) },
}

export function useGuestCart() {
  return useSyncExternalStore(guestCart.subscribe, guestCart.getSnapshot)
}

export function pickupOnly(cart: Cart): boolean {
  return cart.has_hazardous || Number(cart.total_weight_kg) > 20
}
