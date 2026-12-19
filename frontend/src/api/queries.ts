import { QueryClient, queryOptions, infiniteQueryOptions } from "@tanstack/react-query"
import { api } from "./client"
import { ApiError, unwrap } from "./errors"
import { sessionStore } from "./session"
import type { operations, components } from "./schema"

export type Product = components["schemas"]["Product"]
export type ProductDetail = components["schemas"]["ProductDetail"]
export type Category = components["schemas"]["Category"]
export type Cart = components["schemas"]["CartOutput"]
export type CartItem = components["schemas"]["CartItemOutput"]
export type Order = components["schemas"]["OrderOutput"]
export type CatalogFilters = NonNullable<operations["catalog_products_list"]["parameters"]["query"]>

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => count < 1 && (!(error instanceof ApiError) || error.status >= 500),
      refetchOnWindowFocus: false,
    },
  },
})

let previousEpoch = sessionStore.getSnapshot().epoch
sessionStore.subscribe(() => {
  const epoch = sessionStore.getSnapshot().epoch
  if (epoch !== previousEpoch) {
    previousEpoch = epoch
    void queryClient.cancelQueries({ queryKey: ["private"] })
    queryClient.removeQueries({ queryKey: ["private"] })
  }
})

export const categoriesQuery = () => queryOptions({
  queryKey: ["categories"],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/catalog/categories/", { signal })),
})

export const catalogQuery = (filters: CatalogFilters) => queryOptions({
  queryKey: ["products", "catalog", filters],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/catalog/products/", {
    params: { query: filters }, signal,
  })),
})

export const productQuery = (slug: string, epoch = sessionStore.getSnapshot().epoch) => queryOptions({
  queryKey: ["private", epoch, "product", slug],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/catalog/products/{slug}/", {
    params: { path: { slug } }, signal,
  })),
})

export function nextPage(url: string | null | undefined) {
  if (!url) return undefined
  const page = Number(new URL(url, window.location.origin).searchParams.get("page"))
  return Number.isInteger(page) && page > 0 ? page : undefined
}

export const reviewsQuery = (slug: string) => infiniteQueryOptions({
  queryKey: ["reviews", slug],
  initialPageParam: 1,
  queryFn: async ({ pageParam, signal }) => unwrap(await api.GET("/api/catalog/products/{slug}/reviews/", {
    params: { path: { slug }, query: { page: pageParam } }, signal,
  })),
  getNextPageParam: (last) => nextPage(last.next),
})

export const meQuery = (epoch: number) => queryOptions({
  queryKey: ["private", epoch, "me"],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/auth/me/", { signal })),
  retry: false,
})

export const cartQuery = (epoch: number) => queryOptions({
  queryKey: ["private", epoch, "cart"],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/cart/", { signal })),
})

export const ordersQuery = (epoch: number, page = 1) => queryOptions({
  queryKey: ["private", epoch, "orders", page],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/orders/", { params: { query: { page } }, signal })),
})

export const orderQuery = (epoch: number, id: number) => queryOptions({
  queryKey: ["private", epoch, "order", id],
  queryFn: async ({ signal }) => unwrap(await api.GET("/api/orders/{id}/", { params: { path: { id } }, signal })),
})

export function invalidateProducts(client: QueryClient, epoch: number, slug?: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ["products"] }),
    client.invalidateQueries({ queryKey: ["private", epoch, "product", ...(slug ? [slug] : [])] }),
    ...(slug ? [client.invalidateQueries({ queryKey: ["reviews", slug] })] : []),
  ])
}
