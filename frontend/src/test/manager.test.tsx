import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClientProvider } from "@tanstack/react-query"
import { createMemoryRouter, isRouteErrorResponse } from "react-router"
import { RouterProvider } from "react-router/dom"
import { beforeEach, expect, it, vi } from "vitest"
import { delay, http, HttpResponse } from "msw"
import { File as NodeFile } from "node:buffer"
import { server } from "./setup"
import { category, product, user } from "./fixtures"
import { catalogQuery, productQuery, queryClient, reviewsQuery } from "../api/queries"
import { sessionStore } from "../api/session"
import { guestCart } from "../cart/guestCart"
import { managerReviewsQuery, type ManagerOrder, type ManagerProduct, type ManagerReview } from "../manager/queries"
import { routes } from "../router"

const origin = "http://localhost:5173"
const manager = { ...user, username: "manager-test", is_manager: true }

const initialOrder: ManagerOrder = {
  id: 101, status: "new", recipient_name: "Тестовый получатель", contact_email: "recipient@example.test",
  phone: "", delivery_method: "pickup", address: "", comment: "", subtotal: "8990.00",
  delivery_fee: "0.00", total: "8990.00", total_weight_kg: "2.40", has_hazardous: false,
  created_at: product.created_at, can_cancel: false, allowed_transitions: ["confirmed", "cancelled"],
  items: [{ product_id: 1, product_name: product.name, price: product.price, weight_kg: product.weight_kg, quantity: 1, total: product.price }],
  status_history: [{ status: "new", created_at: product.created_at, reason: "" }],
}
const initialProduct: ManagerProduct = {
  id: product.id, category: product.category, name: product.name, slug: product.slug, sku: product.sku,
  description: product.description, price: product.price, old_price: "9990.00", stock: product.stock,
  image: null, season: product.season, weight_kg: product.weight_kg, is_hazardous: false, is_active: false,
  created_at: product.created_at,
}
const initialReviews: ManagerReview[] = [
  { id: 8, rating: 4, text: "Тестовый отзыв на палатке", created_at: product.created_at, status: "pending",
    product_name: product.name, product_slug: product.slug, author_username: "reviewer-a", moderated_at: null, moderated_by: null },
  { id: 9, rating: 3, text: "Второй тестовый отзыв", created_at: product.created_at, status: "pending",
    product_name: product.name, product_slug: product.slug, author_username: "reviewer-b", moderated_at: null, moderated_by: null },
]

let orders: ManagerOrder[]
let products: ManagerProduct[]
let queue: ManagerReview[]

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router}/></QueryClientProvider>)
  return router
}

beforeEach(() => {
  sessionStore.clear()
  queryClient.clear()
  guestCart.clear()
  sessionStore.login({ access: "manager-access", refresh: "manager-refresh" })
  orders = [initialOrder, { ...initialOrder, id: 102, status: "delivered", allowed_transitions: [] }]
  products = [initialProduct]
  queue = [...initialReviews]
  server.use(
    http.get(`${origin}/api/auth/me/`, () => HttpResponse.json(manager)),
    http.get(`${origin}/api/catalog/categories/`, () => HttpResponse.json([category])),
    http.get(`${origin}/api/manager/orders/`, ({ request }) => {
      const status = new URL(request.url).searchParams.get("status")
      const results = status ? orders.filter((order) => order.status === status) : orders
      return HttpResponse.json({ count: results.length, results, next: null, previous: null })
    }),
    http.get(`${origin}/api/manager/orders/:id/`, ({ params }) => HttpResponse.json(orders.find((order) => order.id === Number(params.id)))),
    http.get(`${origin}/api/manager/products/`, ({ request }) => {
      const q = new URL(request.url).searchParams.get("q")?.toLowerCase()
      return HttpResponse.json(q ? products.filter((item) => item.name.toLowerCase().includes(q)) : products)
    }),
    http.get(`${origin}/api/manager/products/:id/`, ({ params }) => HttpResponse.json(products.find((item) => item.id === Number(params.id)))),
    http.get(`${origin}/api/manager/reviews/`, () => HttpResponse.json(queue)),
  )
})

it("redirects a guest to login preserving the manager route", async () => {
  sessionStore.clear()
  const router = open("/manager/reviews")
  expect(await screen.findByRole("heading", { name: "Войти в Тропу" })).toBeInTheDocument()
  expect(router.state.location.pathname).toBe("/login")
  expect(new URLSearchParams(router.state.location.search).get("next")).toBe("/manager/reviews")
})

it("rejects a buyer with a 403 before loading staff data", async () => {
  server.use(http.get(`${origin}/api/auth/me/`, () => HttpResponse.json(user)))
  let ordersRequested = false
  server.use(http.get(`${origin}/api/manager/orders/`, () => {
    ordersRequested = true
    return HttpResponse.json({ count: 0, results: [], next: null, previous: null })
  }))
  const router = open("/manager/orders")
  expect(await screen.findByRole("heading", { name: "Нет доступа" })).toBeInTheDocument()
  expect(Object.values(router.state.errors ?? {}).some((error) => isRouteErrorResponse(error) && error.status === 403)).toBe(true)
  expect(ordersRequested).toBe(false)
})

it("allows a manager and filters the order queue by status stored in the URL", async () => {
  const router = open("/manager/orders")
  expect(await screen.findByRole("heading", { name: "Очередь заказов" })).toBeInTheDocument()
  expect(await screen.findByRole("link", { name: "Заказ №101" })).toBeInTheDocument()
  expect(screen.getByRole("navigation", { name: "Разделы персонала" })).toBeInTheDocument()
  const person = userEvent.setup()
  await person.selectOptions(screen.getByLabelText("Статус заказа"), "delivered")
  await waitFor(() => expect(screen.queryByRole("link", { name: "Заказ №101" })).not.toBeInTheDocument())
  expect(await screen.findByRole("link", { name: "Заказ №102" })).toBeInTheDocument()
  expect(new URLSearchParams(router.state.location.search).get("status")).toBe("delivered")
})

it("changes an order only using transitions supplied by the API and refreshes the queue", async () => {
  const received: unknown[] = []
  let getCalls = 0
  server.use(
    http.get(`${origin}/api/manager/orders/`, () => {
      getCalls += 1
      return HttpResponse.json({ count: orders.length, results: orders, next: null, previous: null })
    }),
    http.post(`${origin}/api/manager/orders/101/status/`, async ({ request }) => {
      received.push(await request.json())
      const updated: ManagerOrder = { ...initialOrder, status: "confirmed", allowed_transitions: ["shipped", "cancelled"] }
      orders[0] = updated
      return HttpResponse.json(updated)
    }),
  )
  open("/manager/orders")
  const person = userEvent.setup()
  const row = await screen.findByRole("row", { name: /Заказ №101/ })
  expect(within(row).getByRole("button", { name: "Подтвердить" })).toBeInTheDocument()
  expect(within(row).queryByRole("button", { name: "Отправить" })).not.toBeInTheDocument()
  await person.click(within(row).getByRole("button", { name: "Подтвердить" }))
  expect(await screen.findByRole("button", { name: "Отправить" })).toBeInTheDocument()
  expect(received).toEqual([{ status: "confirmed", reason: "" }])
  expect(getCalls).toBeGreaterThanOrEqual(2)
})

it("opens the cancellation dialog, focuses its field and restores focus after Escape", async () => {
  open("/manager/orders")
  const person = userEvent.setup()
  const button = await screen.findByRole("button", { name: "Отменить заказ" })
  await person.click(button)
  const dialog = await screen.findByRole("dialog", { name: "Отменить заказ?" })
  expect(within(dialog).getByLabelText("Причина отмены")).toHaveFocus()
  await person.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  expect(button).toHaveFocus()
})

it("sends the cancellation reason and displays it in the manager order history", async () => {
  const received: unknown[] = []
  server.use(http.post(`${origin}/api/manager/orders/101/status/`, async ({ request }) => {
    received.push(await request.json())
    const updated: ManagerOrder = {
      ...initialOrder, status: "cancelled", allowed_transitions: [],
      status_history: [...initialOrder.status_history, { status: "cancelled", created_at: "2026-12-02T10:00:00Z", reason: "Ошибка комплектации" }],
    }
    orders[0] = updated
    return HttpResponse.json(updated)
  }))
  open("/manager/orders")
  const person = userEvent.setup()
  await person.click(await screen.findByRole("button", { name: "Отменить заказ" }))
  await person.type(screen.getByLabelText("Причина отмены"), "Ошибка комплектации")
  await person.click(screen.getByRole("button", { name: "Подтвердить отмену" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  expect(received).toEqual([{ status: "cancelled", reason: "Ошибка комплектации" }])
  await person.click(screen.getByRole("link", { name: "Заказ №101" }))
  expect(await screen.findByText("Причина отмены: Ошибка комплектации")).toBeInTheDocument()
})

it("shows unpublished products and searches them by the manager query", async () => {
  const requests: string[] = []
  server.use(http.get(`${origin}/api/manager/products/`, ({ request }) => {
    const q = new URL(request.url).searchParams.get("q") ?? ""
    requests.push(q)
    return HttpResponse.json(products)
  }))
  open("/manager/products")
  expect(await screen.findByText("Скрыт")).toBeInTheDocument()
  await userEvent.setup().type(screen.getByRole("searchbox", { name: "Поиск по каталогу персонала" }), "Палатка")
  await waitFor(() => expect(requests).toContain("Палатка"))
})

function objectURLMocks() {
  const beforeCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL")
  const beforeRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL")
  const create = vi.fn().mockReturnValueOnce("blob:test-preview-1").mockReturnValue("blob:test-preview-2")
  const revoke = vi.fn()
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create })
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke })
  return {
    create, revoke,
    restore() {
      cleanup()
      if (beforeCreate) Object.defineProperty(URL, "createObjectURL", beforeCreate)
      else Reflect.deleteProperty(URL, "createObjectURL")
      if (beforeRevoke) Object.defineProperty(URL, "revokeObjectURL", beforeRevoke)
      else Reflect.deleteProperty(URL, "revokeObjectURL")
    },
  }
}

it("creates a product using multipart FormData and cleans up replaced and unmounted previews", async () => {
  const urls = objectURLMocks()
  const previousFile = globalThis.File
  const previousFormData = globalThis.FormData
  // Keep the file and multipart body in Node's fetch realm in the jsdom test.
  const nativeFormData = await new Response("", { headers: { "Content-Type": "application/x-www-form-urlencoded" } }).formData()
  vi.stubGlobal("File", NodeFile)
  vi.stubGlobal("FormData", nativeFormData.constructor)
  const received: { contentType: string | null; fields: FormData }[] = []
  server.use(http.post(`${origin}/api/manager/products/`, async ({ request }) => {
    received.push({ contentType: request.headers.get("content-type"), fields: await request.formData() })
    const created = { ...initialProduct, id: 2, name: "Новый рюкзак", slug: "new-pack", sku: "NEW-1", is_active: true }
    products.push(created)
    return HttpResponse.json(created, { status: 201 })
  }))
  try {
    open("/manager/products")
    const person = userEvent.setup()
    await person.click(await screen.findByRole("link", { name: "Добавить товар" }))
    await person.selectOptions(await screen.findByLabelText("Категория"), "1")
    await person.type(screen.getByLabelText("Название"), "Новый рюкзак")
    await person.type(screen.getByLabelText("Slug"), "new-pack")
    await person.type(screen.getByLabelText("Артикул"), "NEW-1")
    await person.type(screen.getByLabelText("Описание"), "Демо снаряжение")
    await person.type(screen.getByLabelText("Цена, ₽", { exact: true }), "2490")
    await person.type(screen.getByLabelText("Вес, кг"), "1,50")
    const upload = screen.getByLabelText("Выбрать фото")
    const first = new File(["demo"], "first.png", { type: "image/png" })
    const second = new File(["demo"], "second.jpg", { type: "image/jpeg" })
    await person.upload(upload, first)
    expect(await screen.findByRole("img", { name: "Предпросмотр выбранного фото" })).toHaveAttribute("src", "blob:test-preview-1")
    await person.upload(upload, second)
    expect(await screen.findByRole("img", { name: "Предпросмотр выбранного фото" })).toHaveAttribute("src", "blob:test-preview-2")
    expect(urls.revoke).toHaveBeenCalledWith("blob:test-preview-1")
    await person.click(screen.getByRole("button", { name: "Сохранить товар" }))
    expect(await screen.findByText("Новый рюкзак")).toBeInTheDocument()
    expect(received[0]?.contentType).toMatch(/^multipart\/form-data; boundary=/)
    expect(received[0]?.fields.get("name")).toBe("Новый рюкзак")
    expect(received[0]?.fields.get("weight_kg")).toBe("1.50")
    const image = received[0]?.fields.get("image")
    expect(image && typeof image !== "string" ? image.name : undefined).toBe("second.jpg")
    expect(urls.revoke).toHaveBeenCalledWith("blob:test-preview-2")
  } finally {
    vi.stubGlobal("File", previousFile)
    vi.stubGlobal("FormData", previousFormData)
    urls.restore()
  }
})

it("edits the actual product, displays DRF field errors and sends no image if unchanged", async () => {
  const received: FormData[] = []
  server.use(http.patch(`${origin}/api/manager/products/1/`, async ({ request }) => {
    received.push(await request.formData())
    if (received.length === 1) return HttpResponse.json({ sku: ["Артикул уже занят."] }, { status: 400 })
    const edited = { ...initialProduct, name: "Палатка обновлённая", old_price: null, is_active: true }
    products[0] = edited
    return HttpResponse.json(edited)
  }))
  open("/manager/products")
  const person = userEvent.setup()
  await person.click(await screen.findByRole("link", { name: "Редактировать Палатка Альпина" }))
  const name = await screen.findByLabelText("Название")
  expect(name).toHaveValue(initialProduct.name)
  await person.clear(name)
  await person.type(name, "Палатка обновлённая")
  await person.clear(screen.getByLabelText("Старая цена, ₽"))
  await person.click(screen.getByLabelText("Опубликовать на витрине"))
  await person.click(screen.getByRole("button", { name: "Сохранить товар" }))
  expect(await screen.findByText("Артикул уже занят.")).toBeInTheDocument()
  await person.click(screen.getByRole("button", { name: "Сохранить товар" }))
  expect(await screen.findByText("Палатка обновлённая")).toBeInTheDocument()
  expect(received).toHaveLength(2)
  expect(received[1].get("old_price")).toBe("")
  expect(received[1].get("is_active")).toBe("true")
  expect(received[1].has("image")).toBe(false)
})

for (const action of ["approve", "reject"] as const) {
  it(`optimistically removes a review on ${action} and invalidates the product rating`, async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const epoch = sessionStore.getSnapshot().epoch
    const catalogKey = catalogQuery({}).queryKey
    const detailKey = productQuery(product.slug, epoch).queryKey
    queryClient.setQueryData(catalogKey, { count: 1, results: [product], next: null, previous: null, suggestions: [] })
    queryClient.setQueryData(detailKey, product)
    queryClient.setQueryData(reviewsQuery(product.slug).queryKey, {
      pages: [{ count: 0, results: [], next: null, previous: null }], pageParams: [1],
    })
    server.use(http.post(`${origin}/api/manager/reviews/8/${action}/`, async () => {
      await gate
      queue = queue.filter((review) => review.id !== 8)
      return HttpResponse.json({ ...initialReviews[0], status: action === "approve" ? "approved" : "rejected" })
    }))
    try {
      open("/manager/reviews")
      const card = await screen.findByRole("article", { name: "Отзыв №8" })
      await userEvent.setup().click(within(card).getByRole("button", { name: action === "approve" ? "Одобрить" : "Отклонить" }))
      expect(screen.queryByText("Тестовый отзыв на палатке")).not.toBeInTheDocument()
      expect(screen.getByText("В очереди: 1")).toBeInTheDocument()
      await waitFor(() => expect(queryClient.getQueryData(managerReviewsQuery(epoch).queryKey)?.map((review) => review.id)).toEqual([9]))
      expect(queue).toHaveLength(2)
      release()
      await waitFor(() => expect(queryClient.getQueryState(catalogKey)?.isInvalidated).toBe(true))
      expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true)
      expect(queryClient.getQueryState(reviewsQuery(product.slug).queryKey)?.isInvalidated).toBe(true)
    } finally {
      release()
    }
  })
}

it("rolls back a failed moderation and shows the server message", async () => {
  server.use(http.post(`${origin}/api/manager/reviews/8/approve/`, async () => {
    await delay(150)
    return HttpResponse.json({ detail: "Отзыв не удалось обработать." }, { status: 400 })
  }))
  open("/manager/reviews")
  const card = await screen.findByRole("article", { name: "Отзыв №8" })
  await userEvent.setup().click(within(card).getByRole("button", { name: "Одобрить" }))
  expect(screen.queryByText("Тестовый отзыв на палатке")).not.toBeInTheDocument()
  expect(await screen.findByText("Отзыв не удалось обработать.")).toBeInTheDocument()
  expect(screen.getByText("Тестовый отзыв на палатке")).toBeInTheDocument()
  expect(screen.getByText("В очереди: 2")).toBeInTheDocument()
})
