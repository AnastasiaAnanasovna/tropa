import { queryOptions } from "@tanstack/react-query"
import { api } from "../api/client"
import { unwrap } from "../api/errors"
import type { components } from "../api/schema"

export type OrderStatus = components["schemas"]["OrderStatusEnum"]
export type ManagerOrder = components["schemas"]["ManagerOrderOutput"]
export type ManagerProduct = components["schemas"]["ManagerProduct"]
export type ManagerReview = components["schemas"]["ManagerReview"]

export const managerKey = (epoch: number) => ["private", epoch, "manager"] as const

export const managerOrdersQuery = (epoch: number, status?: OrderStatus, page = 1) => queryOptions({
  queryKey: [...managerKey(epoch), "orders", status ?? "", page],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/manager/orders/", {
    params: { query: { page, status } }, signal,
  })),
})

export const managerOrderQuery = (epoch: number, id: number) => queryOptions({
  queryKey: [...managerKey(epoch), "order", id],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/manager/orders/{id}/", {
    params: { path: { id } }, signal,
  })),
})

export const managerProductsQuery = (epoch: number, q = "") => queryOptions({
  queryKey: [...managerKey(epoch), "products", q],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/manager/products/", {
    params: { query: { q: q || undefined } }, signal,
  })),
})

export const managerProductQuery = (epoch: number, id: number) => queryOptions({
  queryKey: [...managerKey(epoch), "product", id],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/manager/products/{id}/", {
    params: { path: { id } }, signal,
  })),
})

export const managerReviewsQuery = (epoch: number) => queryOptions({
  queryKey: [...managerKey(epoch), "reviews", "pending"],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/manager/reviews/", {
    params: { query: { status: "pending" } }, signal,
  })),
})
