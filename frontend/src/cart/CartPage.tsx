import { Link } from "react-router"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { money, weight } from "../lib/format"
import { ErrorNotice, EmptyState, Icon, Loading, ProductImage } from "../components/Ui"
import { errorText } from "../api/errors"
import { useSession } from "../api/session"
import { loginPath } from "../auth/auth"
import { pickupOnly } from "./guestCart"
import { useCart } from "./useCart"

export function PickupWarning() {
  return <div className="notice warning pickup-warning" role="status"><Icon name="pin"/><div><strong>Доступен только самовывоз</strong><p>Для опасного груза или заказа тяжелее 20 кг курьерская доставка недоступна.</p></div></div>
}

export function CartPage() {
  useDocumentTitle("Корзина")
  const { tokens } = useSession()
  const state = useCart()
  const { cart } = state
  if (state.loading) return <Loading/>
  if (state.queryError) return <ErrorNotice error={state.queryError} retry={() => { void state.retry() }}/>
  return <section className="content-page">
    <div className="page-heading"><Link to="/" className="back-link">← В каталог</Link><h1>Корзина</h1><p className="muted">Снаряжение для вашего следующего путешествия.</p></div>
    {state.guestPending && <div className="notice warning"><p>Гостевая корзина ещё не объединена с аккаунтом.</p>
      <button className="button secondary" type="button" disabled={state.pending} onClick={state.retryMerge}>Повторить объединение</button></div>}
    {state.actionError && <p className="notice error" role="alert">{typeof state.actionError === "string" ? state.actionError : errorText(state.actionError)}</p>}
    {cart.items.length === 0 ? <EmptyState title="Ваша корзина пока пуста"><p>Загляните в каталог, чтобы выбрать снаряжение.</p><Link className="button primary" to="/">Перейти в каталог</Link></EmptyState> :
      <div className="checkout-grid">
        <div className="cart-lines">
          {pickupOnly(cart) && <PickupWarning/>}
          {cart.items.map((line) => <article key={line.product_id} className="surface cart-line">
            <Link to={`/products/${line.slug}`} className="cart-photo"><ProductImage image={line.image} name={line.name}/></Link>
            <div className="cart-info"><Link to={`/products/${line.slug}`} className="product-name">{line.name}</Link>
              <p className="muted">{money(line.price)} · {weight(line.weight_kg)} за шт.</p>
              {line.is_hazardous && <span className="small-badge">Только самовывоз</span>}
              {line.stock < line.quantity && <p className="field-error">Остаток изменился: {line.stock} шт.</p>}
              <div className="quantity-row">
                <div className="quantity" aria-label={`Количество: ${line.name}`}>
                  <button type="button" aria-label={`Уменьшить количество: ${line.name}`} disabled={state.pending || line.quantity <= 1 || line.stock === 0}
                    onClick={() => state.setQuantity(line, Math.max(1, Math.min(line.stock, line.quantity - 1)))}>−</button>
                  <output aria-live="polite">{line.quantity}</output>
                  <button type="button" aria-label={`Увеличить количество: ${line.name}`} disabled={state.pending || line.quantity >= line.stock}
                    onClick={() => state.setQuantity(line, line.quantity + 1)}>+</button>
                </div>
                <button type="button" className="text-button" disabled={state.pending}
                  aria-label={`Удалить ${line.name}`} onClick={() => state.remove(line)}>Удалить</button>
              </div>
            </div>
            <strong className="line-total">{money(line.total)}</strong>
          </article>)}
        </div>
        <aside className="surface summary-card"><h2>Ваш заказ</h2>
          <dl><div><dt>Товаров</dt><dd>{state.count} шт.</dd></div>
            <div><dt>Общий вес</dt><dd>{weight(cart.total_weight_kg)}</dd></div>
            <div className="summary-total"><dt>Итого</dt><dd>{money(cart.total)}</dd></div></dl>
          {cart.items.some((line) => line.quantity > line.stock) ? <p className="field-error">Уточните количество товаров.</p> :
            <Link className="button primary" to={tokens ? "/checkout" : loginPath("/checkout")}>Оформить заказ <Icon name="arrow" size={18}/></Link>}
          <p className="muted">Оплата при получении.</p>
        </aside>
      </div>}
  </section>
}
