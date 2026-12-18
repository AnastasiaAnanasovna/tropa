import { beforeEach, describe, expect, it } from "vitest"
import { delay, http, HttpResponse } from "msw"
import { server } from "./setup"
import { api } from "../api/client"
import { sessionStore } from "../api/session"
import { product } from "./fixtures"
import { safeNext } from "../auth/auth"

const origin = "http://localhost:5173"

beforeEach(() => sessionStore.clear())

describe("JWT middleware", () => {
  it("shares one refresh across concurrent requests and retries with the new token", async () => {
    let refreshes = 0
    const headers: (string | null)[] = []
    server.use(
      http.get(`${origin}/api/catalog/products/:slug/`, ({ request }) => {
        const authorization = request.headers.get("Authorization")
        headers.push(authorization)
        return authorization === "Bearer fresh" ? HttpResponse.json(product) : new HttpResponse(null, { status: 401 })
      }),
      http.post(`${origin}/api/auth/token/refresh/`, async ({ request }) => {
        refreshes += 1
        expect(await request.json()).toEqual({ refresh: "refresh" })
        expect(request.headers.get("Authorization")).toBeNull()
        await delay(35)
        return HttpResponse.json({ access: "fresh" })
      }),
    )
    sessionStore.login({ access: "expired", refresh: "refresh" })
    const results = await Promise.all(["alpina", "other", "third"].map((slug) =>
      api.GET("/api/catalog/products/{slug}/", { params: { path: { slug } } }),
    ))
    expect(refreshes).toBe(1)
    expect(results.map((result) => result.response.status)).toEqual([200, 200, 200])
    expect(headers.filter((value) => value === "Bearer fresh")).toHaveLength(3)
    expect(sessionStore.getSnapshot().tokens?.access).toBe("fresh")
  })

  it("preserves a POST body during retry", async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(`${origin}/api/catalog/products/:slug/reviews/`, async ({ request }) => {
        bodies.push(await request.json())
        return request.headers.get("Authorization") === "Bearer fresh"
          ? HttpResponse.json({ id: 8, rating: 4, text: "Хорошо", status: "pending", created_at: product.created_at }, { status: 201 })
          : new HttpResponse(null, { status: 401 })
      }),
      http.post(`${origin}/api/auth/token/refresh/`, () => HttpResponse.json({ access: "fresh" })),
    )
    sessionStore.login({ access: "expired", refresh: "refresh" })
    const body = { rating: 4, text: "Хорошо" }
    const result = await api.POST("/api/catalog/products/{slug}/reviews/", {
      params: { path: { slug: "alpina" } }, body,
    })
    expect(result.response.status).toBe(201)
    expect(bodies).toEqual([body, body])
  })

  it("clears a failed session and retries a public read anonymously", async () => {
    server.use(
      http.get(`${origin}/api/catalog/products/:slug/`, ({ request }) =>
        request.headers.has("Authorization") ? new HttpResponse(null, { status: 401 }) : HttpResponse.json(product)),
      http.post(`${origin}/api/auth/token/refresh/`, () => new HttpResponse(null, { status: 401 })),
    )
    sessionStore.login({ access: "expired", refresh: "bad-refresh" })
    const result = await api.GET("/api/catalog/products/{slug}/", { params: { path: { slug: "alpina" } } })
    expect(result.response.status).toBe(200)
    expect(sessionStore.getSnapshot().tokens).toBeNull()
  })

  it("rejects external and protocol-relative next values", () => {
    for (const value of ["https://example.test", "//example.test", "/\\example.test", "javascript:alert(1)"]) {
      expect(safeNext(value)).toBe("/")
    }
    expect(safeNext("/products/alpina?q=tents")).toBe("/products/alpina?q=tents")
  })
})
