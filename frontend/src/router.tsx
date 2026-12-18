import { createBrowserRouter, Navigate, Outlet, useLocation, type RouteObject } from "react-router"
import { catalogQuery, categoriesQuery, orderQuery, productQuery, queryClient, cartQuery, ordersQuery } from "./api/queries"
import { sessionStore, useSession } from "./api/session"
import { loginPath, requireUser } from "./auth/auth"
import { AuthPage } from "./auth/AuthPage"
import { CartPage } from "./cart/CartPage"
import { CatalogPage } from "./catalog/CatalogPage"
import { parseFilters } from "./catalog/filters"
import { ProductPage } from "./catalog/ProductPage"
import { StoreLayout } from "./components/StoreLayout"
import { Loading, NotFound, StoreErrorBoundary } from "./components/Ui"
import { CheckoutPage } from "./orders/CheckoutPage"
import { OrderPage, OrdersPage } from "./orders/OrdersPage"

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
      Component: CatalogPage,
      loader: ({ request }) => {
        void queryClient.prefetchQuery(categoriesQuery())
        void queryClient.prefetchQuery(catalogQuery(parseFilters(new URL(request.url).searchParams)))
        return null
      },
    },
    {
      path: "products/:slug",
      Component: ProductPage,
      loader: ({ params }) => {
        if (params.slug) void queryClient.prefetchQuery(productQuery(params.slug))
        void queryClient.prefetchQuery(categoriesQuery())
        return null
      },
    },
    { path: "cart", Component: CartPage },
    { path: "login", element: <AuthPage key="login" mode="login"/> },
    { path: "register", element: <AuthPage key="register" mode="register"/> },
    {
      loader: requireUser,
      Component: ProtectedOutlet,
      ErrorBoundary: StoreErrorBoundary,
      children: [
        { path: "checkout", Component: CheckoutPage, loader: () => {
          const session = sessionStore.getSnapshot()
          if (session.tokens) void queryClient.prefetchQuery(cartQuery(session.epoch))
          return null
        } },
        { path: "orders", Component: OrdersPage, loader: () => {
          const session = sessionStore.getSnapshot()
          if (session.tokens) void queryClient.prefetchQuery(ordersQuery(session.epoch))
          return null
        } },
        { path: "orders/:orderId", Component: OrderPage, loader: ({ params }) => {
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
}]

export function createStoreRouter() {
  return createBrowserRouter(routes)
}
