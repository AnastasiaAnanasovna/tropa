import { useEffect } from "react"
import { Link, Navigate, NavLink, Outlet, isRouteErrorResponse, useLocation, useNavigate, useRouteError } from "react-router"
import { ApiError } from "../api/errors"
import { loginPath, logout, useUser } from "../auth/auth"
import { Brand } from "../components/Brand"
import { EmptyState, Icon, StoreErrorBoundary } from "../components/Ui"
import { useTheme } from "../hooks/useTheme"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import "./manager.css"

function AccessDenied() {
  useDocumentTitle("Нет доступа")
  return <main className="page-width manager-denied">
    <Brand/>
    <EmptyState title="Нет доступа">
      <p>Раздел доступен только сотрудникам с правами менеджера.</p>
      <Link to="/" className="button primary">Вернуться на витрину</Link>
    </EmptyState>
  </main>
}

export function ManagerErrorBoundary() {
  const error = useRouteError()
  if ((isRouteErrorResponse(error) && error.status === 403)
    || (error instanceof ApiError && error.status === 403)) return <AccessDenied/>
  return <StoreErrorBoundary/>
}

export function ManagerLayout() {
  const { theme, toggle } = useTheme()
  const { authenticated, user } = useUser()
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => { document.scrollingElement?.scrollTo({ top: 0 }) }, [location.pathname])

  if (!authenticated) return <Navigate to={loginPath(location.pathname + location.search)} replace/>
  if (user && !user.is_manager) return <AccessDenied/>

  return <>
    <a className="skip-link" href="#manager-main">К содержимому</a>
    <header className="site-header manager-header">
      <div className="page-width manager-header-inner">
        <Brand/>
        <div className="manager-header-actions">
          <span className="manager-account muted">{user?.username ?? "Менеджер"}</span>
          <Link to="/" className="manager-return">← Вернуться на витрину</Link>
          <button className="icon-button" type="button" onClick={toggle}
            aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
            title={theme === "dark" ? "Светлая тема" : "Тёмная тема"}>
            <Icon name={theme === "dark" ? "sun" : "moon"}/>
            <span className="theme-label">{theme === "dark" ? "Светлая тема" : "Тёмная тема"}</span>
          </button>
          <button className="text-button" type="button" onClick={() => { logout(); void navigate("/") }}>Выйти</button>
        </div>
      </div>
    </header>
    <div className="page-width manager-shell">
      <aside className="surface manager-sidebar">
        <p className="section-kicker">Рабочее место</p>
        <nav aria-label="Разделы персонала" className="manager-nav">
          <NavLink to="/manager/orders"><Icon name="cart"/> Заказы</NavLink>
          <NavLink to="/manager/products"><Icon name="mountain"/> Товары</NavLink>
          <NavLink to="/manager/reviews"><span className="manager-nav-star" aria-hidden="true">★</span> Отзывы</NavLink>
        </nav>
      </aside>
      <main id="manager-main" className="manager-content" tabIndex={-1}><Outlet/></main>
    </div>
    <footer className="site-footer manager-footer"><div className="page-width">
      <Brand footer/><span className="version">Версия {import.meta.env.VITE_APP_VERSION ?? "dev"}</span>
    </div></footer>
  </>
}
