import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router"
import { useEffect } from "react"
import { loginPath, logout, useUser } from "../auth/auth"
import { useCart } from "../cart/useCart"
import { useTheme } from "../hooks/useTheme"
import { Icon } from "./Ui"

export function StoreLayout() {
  const { theme, toggle } = useTheme()
  const { authenticated, user } = useUser()
  const { count } = useCart()
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => { document.scrollingElement?.scrollTo({ top: 0 }) }, [location.pathname])

  return <>
    <a className="skip-link" href="#main">К содержимому</a>
    <header className="site-header">
      <div className="header-inner page-width">
        <Link to="/" className="brand" aria-label="Тропа, главная"><span className="brand-mark"><Icon name="mountain" size={25}/></span><span>ТРОПА<small>МАГАЗИН СНАРЯЖЕНИЯ</small></span></Link>
        <nav aria-label="Основная навигация" className="header-nav">
          <NavLink to="/" end>Каталог</NavLink>
          <NavLink to="/orders">Мои заказы</NavLink>
        </nav>
        <div className="header-actions">
          <button className="icon-button" type="button" onClick={toggle}
            title={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
            aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}>
            <Icon name={theme === "dark" ? "sun" : "moon"}/>
            <span className="theme-label">{theme === "dark" ? "Светлая тема" : "Тёмная тема"}</span>
          </button>
          {authenticated ? <div className="account"><span className="account-name">{user?.username ?? "Аккаунт"}</span>
            <button className="text-button" type="button" onClick={() => {
              logout()
              void navigate("/")
            }}>Выйти</button>
          </div> : <Link to={location.pathname === "/login" || location.pathname === "/register"
            ? "/login" + location.search : loginPath(location.pathname + location.search)} className="login-link">Войти</Link>}
          <NavLink to="/cart" className="cart-link" aria-label={`Корзина, товаров: ${count}`}>
            <Icon name="cart"/><span className="cart-word">Корзина</span><span className="cart-count">{count}</span>
          </NavLink>
        </div>
      </div>
    </header>
    <main id="main" className="page-width site-main" tabIndex={-1}><Outlet/></main>
    <footer className="site-footer"><div className="page-width footer-inner">
      <div><Link to="/" className="footer-brand">Тропа</Link><p>Демонстрационный магазин снаряжения. Оплата при получении, банковские карты не запрашиваются.</p></div>
      <span className="version">Версия {import.meta.env.VITE_APP_VERSION ?? "dev"}</span>
    </div></footer>
  </>
}
