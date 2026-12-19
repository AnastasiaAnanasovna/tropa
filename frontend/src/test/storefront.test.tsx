import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClientProvider } from "@tanstack/react-query"
import { createMemoryRouter } from "react-router"
import { RouterProvider } from "react-router/dom"
import { beforeEach, expect, it } from "vitest"
import { http, HttpResponse } from "msw"
import { server } from "./setup"
import { cart, category, product, reviews, user } from "./fixtures"
import { queryClient } from "../api/queries"
import { sessionStore } from "../api/session"
import { guestCart } from "../cart/guestCart"
import { routes } from "../router"

const origin = "http://localhost:5173"

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router}/></QueryClientProvider>)
  return router
}

beforeEach(() => {
  sessionStore.clear()
  queryClient.clear()
  guestCart.clear()
  server.use(
    http.get(`${origin}/api/catalog/categories/`, () => HttpResponse.json([category])),
    http.get(`${origin}/api/auth/me/`, () => HttpResponse.json(user)),
    http.get(`${origin}/api/cart/`, () => HttpResponse.json(cart)),
    http.get(`${origin}/api/catalog/products/:slug/reviews/`, ({ request }) => {
      const page = new URL(request.url).searchParams.get("page")
      return HttpResponse.json(page === "2" ? { count: 7, next: null, previous: "http://test/api?page=1", results: reviews(6, 7) } :
        { count: 7, next: "http://test/api?page=2", previous: null, results: reviews() })
    }),
    http.get(`${origin}/api/catalog/products/:slug/`, () => HttpResponse.json(product)),
    http.get(`${origin}/api/catalog/products/`, () => HttpResponse.json({ count: 1, results: [product], next: null, previous: null, suggestions: [] })),
  )
})

it("debounces search into the URL and renders suggestions", async () => {
  let searches = 0
  server.use(http.get(`${origin}/api/catalog/products/`, ({ request }) => {
    const q = new URL(request.url).searchParams.get("q")
    if (q) searches += 1
    return HttpResponse.json(q ? { count: 0, results: [], next: null, previous: null, suggestions: [{ slug: product.slug, name: product.name }] } :
      { count: 1, results: [product], next: null, previous: null, suggestions: [] })
  }))
  const router = open("/")
  await screen.findByRole("button", { name: "В корзину: Палатка Альпина" })
  const person = userEvent.setup()
  await person.type(screen.getByRole("textbox", { name: "Поиск товаров" }), "палаткка")
  expect(router.state.location.search).toBe("")
  expect(await screen.findByText("Возможно, вы искали...")).toBeInTheDocument()
  expect(new URLSearchParams(router.state.location.search).get("q")).toBe("палаткка")
  expect(searches).toBe(1)
})

it("appends five-review pages and hides the button at the end", async () => {
  open("/products/alpina")
  const person = userEvent.setup()
  expect(await screen.findByText("Отзыв номер 5")).toBeInTheDocument()
  expect(screen.queryByText("Отзыв номер 6")).not.toBeInTheDocument()
  expect(screen.getByText("Войдите, чтобы оставить отзыв")).toHaveAttribute("href", "/login?next=%2Fproducts%2Falpina")
  await person.click(screen.getByRole("button", { name: "Показать ещё" }))
  expect(await screen.findByText("Отзыв номер 7")).toBeInTheDocument()
  expect(screen.getByText("Отзыв номер 1")).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "Показать ещё" })).not.toBeInTheDocument()
})

it("filters the catalog from a visual category tile", async () => {
  const router = open("/")
  const tile = await screen.findByRole("button", { name: "Категория: Палатки" })
  await userEvent.setup().click(tile)
  await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("category")).toBe("tents"))
  await waitFor(() => expect(tile).toHaveAttribute("aria-pressed", "true"))
})

it("submits pending review, updates can_review, and hides the form", async () => {
  sessionStore.login({ access: "token", refresh: "refresh" })
  let submitted = false
  let detailCalls = 0
  server.use(
    http.get(`${origin}/api/catalog/products/:slug/`, () => {
      detailCalls += 1
      return HttpResponse.json({ ...product, can_review: !submitted })
    }),
    http.post(`${origin}/api/catalog/products/:slug/reviews/`, async ({ request }) => {
      expect(await request.json()).toEqual({ rating: 4, text: "Удобная палатка" })
      submitted = true
      return HttpResponse.json({ id: 8, rating: 4, text: "Удобная палатка", status: "pending", created_at: product.created_at }, { status: 201 })
    }),
  )
  open("/products/alpina")
  const person = userEvent.setup()
  await person.click(await screen.findByRole("radio", { name: "Оценка 4 из 5" }))
  await person.type(screen.getByLabelText("Ваш отзыв"), "Удобная палатка")
  await person.click(screen.getByRole("button", { name: "Отправить на модерацию" }))
  expect(await screen.findByText("Спасибо! Ваш отзыв отправлен на модерацию")).toBeInTheDocument()
  expect(screen.queryByLabelText("Ваш отзыв")).not.toBeInTheDocument()
  await waitFor(() => expect(detailCalls).toBeGreaterThanOrEqual(2))
})

it("renders DRF field error arrays in the review form", async () => {
  sessionStore.login({ access: "token", refresh: "refresh" })
  server.use(
    http.get(`${origin}/api/catalog/products/:slug/`, () => HttpResponse.json({ ...product, can_review: true })),
    http.post(`${origin}/api/catalog/products/:slug/reviews/`, () =>
      HttpResponse.json({ text: ["Проверьте текст.", "Повторите попытку."] }, { status: 400 })),
  )
  open("/products/alpina")
  const person = userEvent.setup()
  await person.click(await screen.findByRole("radio", { name: "Оценка 4 из 5" }))
  await person.type(screen.getByLabelText("Ваш отзыв"), "Тест")
  await person.click(screen.getByRole("button", { name: "Отправить на модерацию" }))
  expect(await screen.findByText("Проверьте текст. Повторите попытку.")).toBeInTheDocument()
})

it("redirects a guest from checkout to login with a safe next", async () => {
  const router = open("/checkout")
  expect(await screen.findByRole("heading", { name: "Войти в Тропу" })).toBeInTheDocument()
  expect(router.state.location.pathname).toBe("/login")
  expect(new URLSearchParams(router.state.location.search).get("next")).toBe("/checkout")
})

it("shows pickup restriction before checkout and disables courier", async () => {
  sessionStore.login({ access: "token", refresh: "refresh" })
  server.use(http.get(`${origin}/api/cart/`, () => HttpResponse.json({ ...cart, has_hazardous: true })))
  open("/checkout")
  expect(await screen.findByText("Доступен только самовывоз")).toBeInTheDocument()
  expect(screen.getByRole("radio", { name: /Курьер/ })).toBeDisabled()
})

it("requires an address for courier and blocks submitting an invalid form", async () => {
  sessionStore.login({ access: "token", refresh: "refresh" })
  open("/checkout")
  const person = userEvent.setup()
  await person.click(await screen.findByRole("radio", { name: /Курьер/ }))
  await person.type(screen.getByLabelText("Имя получателя"), "Тест")
  await person.type(screen.getByLabelText("Email для уведомлений"), "test@example.test")
  await person.click(screen.getByRole("button", { name: "Подтвердить заказ" }))
  expect(await screen.findByText("Укажите адрес доставки.")).toBeInTheDocument()
})

it("persists theme choice and renders page title", async () => {
  open("/")
  const toggle = await screen.findByRole("button", { name: /тема/i })
  const initial = document.documentElement.dataset.theme
  await userEvent.setup().click(toggle)
  expect(document.documentElement.dataset.theme).not.toBe(initial)
  expect(localStorage.getItem("tropa.theme")).toBe(document.documentElement.dataset.theme)
  await waitFor(() => expect(document.title).toBe("Каталог — Тропа"))
})
