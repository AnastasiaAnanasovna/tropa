import { createBrowserRouter, Navigate, Outlet, useLocation, type RouteObject } from "react-router"
import { catalogQuery, categoriesQuery, orderQuery, productQuery, queryClient, cartQuery, ordersQuery } from "./api/queries"
import { sessionStore, useSession } from "./api/session"
import { loginPath, requireManager, requireUser } from "./auth/auth"
import { parseFilters } from "./catalog/filters"
import { StoreLayout } from "./components/StoreLayout"
import { Loading, NotFound, StoreErrorBoundary } from "./components/Ui"
import { ManagerErrorBoundary, ManagerLayout } from "./manager/ManagerLayout"
import { ManagerOrderPage, ManagerOrdersPage } from "./manager/ManagerOrdersPage"
import { ManagerProductFormPage, ManagerProductsPage } from "./manager/ManagerProductsPage"
import { ManagerReviewsPage } from "./manager/ManagerReviewsPage"

function ProtectedOutlet() {
  const { tokens } = useSession()
  const location = useLocation()
  return tokens ? <Outlet/> : <Navigate to={loginPath(location.pathname + location.search)} replace/>
}

export const routes: RouteObject[] = [{
  path: "/",
  Component: StoreLayout,
  ErrorBoundary: StoreErrorBoundary,
  HydrateFallback: Loading,
  children: [
    {
      index: true,
      lazy: async () => ({ Component: (await import("./catalog/CatalogPage")).CatalogPage }),
      loader: ({ request }) => {
        void queryClient.prefetchQuery(categoriesQuery())
        void queryClient.prefetchQuery(catalogQuery(parseFilters(new URL(request.url).searchParams)))
        return null
      },
    },
    {
      path: "products/:slug",
      lazy: async () => ({ Component: (await import("./catalog/ProductPage")).ProductPage }),
      loader: ({ params }) => {
        if (params.slug) void queryClient.prefetchQuery(productQuery(params.slug))
        void queryClient.prefetchQuery(categoriesQuery())
        return null
      },
    },
    { path: "cart", lazy: async () => ({ Component: (await import("./cart/CartPage")).CartPage }) },
    { path: "login", lazy: async () => {
      const { AuthPage } = await import("./auth/AuthPage")
      return { Component: () => <AuthPage key="login" mode="login"/> }
    } },
    { path: "register", lazy: async () => {
      const { AuthPage } = await import("./auth/AuthPage")
      return { Component: () => <AuthPage key="register" mode="register"/> }
    } },
    {
      loader: requireUser,
      Component: ProtectedOutlet,
      ErrorBoundary: StoreErrorBoundary,
      children: [
        { path: "checkout", lazy: async () => ({ Component: (await import("./orders/CheckoutPage")).CheckoutPage }), loader: () => {
          const session = sessionStore.getSnapshot()
          if (session.tokens) void queryClient.prefetchQuery(cartQuery(session.epoch))
          return null
        } },
        { path: "orders", lazy: async () => ({ Component: (await import("./orders/OrdersPage")).OrdersPage }), loader: () => {
          const session = sessionStore.getSnapshot()
          if (session.tokens) void queryClient.prefetchQuery(ordersQuery(session.epoch))
          return null
        } },
        { path: "orders/:orderId", lazy: async () => ({ Component: (await import("./orders/OrdersPage")).OrderPage }), loader: ({ params }) => {
          const session = sessionStore.getSnapshot()
          const id = Number(params.orderId)
          if (session.tokens && Number.isSafeInteger(id) && id > 0) {
            void queryClient.prefetchQuery(orderQuery(session.epoch, id))
          }
          return null
        } },
      ],
    },
    { path: "*", Component: NotFound },
  ],
}, {
  path: "/manager",
  loader: requireManager,
  Component: ManagerLayout,
  ErrorBoundary: ManagerErrorBoundary,
  HydrateFallback: Loading,
  children: [
    { index: true, element: <Navigate to="orders" replace/> },
    { path: "orders", Component: ManagerOrdersPage },
    { path: "orders/:orderId", Component: ManagerOrderPage },
    { path: "products", Component: ManagerProductsPage },
    { path: "products/new", Component: ManagerProductFormPage },
    { path: "products/:productId/edit", Component: ManagerProductFormPage },
    { path: "reviews", Component: ManagerReviewsPage },
    { path: "*", Component: NotFound },
  ],
}]

export function createStoreRouter() {
  return createBrowserRouter(routes)
}
