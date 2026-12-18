import { act, renderHook, waitFor } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import { type PropsWithChildren } from "react"
import { beforeEach, expect, it } from "vitest"
import { delay, http, HttpResponse } from "msw"
import { server } from "./setup"
import { cart, product } from "./fixtures"
import { guestCart, cartLine, pickupOnly, summarize } from "../cart/guestCart"
import { useCart } from "../cart/useCart"
import { mergeGuestCart } from "../cart/merge"
import { queryClient } from "../api/queries"
import { sessionStore } from "../api/session"

const origin = "http://localhost:5173"

beforeEach(() => {
  sessionStore.clear()
  queryClient.clear()
  guestCart.clear()
})

it("caches external store snapshots and caps quantities at the stock", () => {
  expect(guestCart.getSnapshot()).toBe(guestCart.getSnapshot())
  guestCart.set(cartLine(product), 30)
  const snapshot = guestCart.getSnapshot()
  expect(snapshot.items[0].quantity).toBe(product.stock)
  expect(guestCart.getSnapshot()).toBe(snapshot)
  expect(JSON.parse(localStorage.getItem("tropa.guest-cart") ?? "[]")).toHaveLength(1)
})

it("merges guest items once on successful login and clears the merged snapshot", async () => {
  guestCart.set(cartLine(product), 2)
  sessionStore.login({ access: "token", refresh: "refresh" })
  let calls = 0
  server.use(http.post(`${origin}/api/cart/merge/`, async ({ request }) => {
    calls += 1
    expect(await request.json()).toEqual({ items: [{ product_id: 1, quantity: 2 }] })
    return HttpResponse.json(summarize([{ ...cart.items[0], quantity: 2 }]))
  }))
  const epoch = sessionStore.getSnapshot().epoch
  await Promise.all([mergeGuestCart(epoch), mergeGuestCart(epoch)])
  expect(calls).toBe(1)
  expect(guestCart.getSnapshot().items).toEqual([])
})

it("retains guest items when merging fails", async () => {
  guestCart.set(cartLine(product), 1)
  sessionStore.login({ access: "token", refresh: "refresh" })
  server.use(http.post(`${origin}/api/cart/merge/`, () => new HttpResponse(null, { status: 500 })))
  await expect(mergeGuestCart(sessionStore.getSnapshot().epoch)).rejects.toThrow()
  expect(guestCart.getSnapshot().items).toHaveLength(1)
})

it("optimistically updates quantity and rolls back a failed API mutation", async () => {
  sessionStore.login({ access: "token", refresh: "refresh" })
  server.use(
    http.get(`${origin}/api/cart/`, () => HttpResponse.json(cart)),
    http.patch(`${origin}/api/cart/items/1/`, async () => {
      await delay(100)
      return HttpResponse.json({ detail: "Остаток изменился." }, { status: 400 })
    }),
  )
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  const { result } = renderHook(useCart, { wrapper })
  await waitFor(() => expect(result.current.cart.items).toHaveLength(1))
  act(() => result.current.setQuantity(cart.items[0], 2))
  await waitFor(() => expect(result.current.cart.items[0].quantity).toBe(2))
  await waitFor(() => expect(result.current.cart.items[0].quantity).toBe(1))
  expect(result.current.actionError).toBeTruthy()
})

it("restricts pickup for hazardous items or weight above 20 kg", () => {
  expect(pickupOnly({ ...cart, total_weight_kg: "20.00" })).toBe(false)
  expect(pickupOnly({ ...cart, total_weight_kg: "20.01" })).toBe(true)
  expect(pickupOnly({ ...cart, has_hazardous: true })).toBe(true)
})
