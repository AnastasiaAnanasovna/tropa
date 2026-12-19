import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useParams, useSearchParams } from "react-router"
import { api } from "../api/client"
import { ApiError, unwrap } from "../api/errors"
import { orderQuery, ordersQuery, type Order } from "../api/queries"
import { useSession } from "../api/session"
import { EmptyState, ErrorNotice, Loading, NotFound } from "../components/Ui"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { date, money, statuses, weight } from "../lib/format"

function OrderBadge({ status }: { status: Order["status"] }) {
  return <span className={`status-badge status-${status}`}>{statuses[status]}</span>
}

export function OrdersPage() {
  useDocumentTitle("Мои заказы")
  const { epoch } = useSession()
  const [params, setParams] = useSearchParams()
  const raw = Number(params.get("page") ?? 1)
  const page = Number.isInteger(raw) && raw >= 1 ? raw : 1
  const query = useQuery(ordersQuery(epoch, page))
  return <section className="content-page">
    <div className="page-heading"><Link to="/" className="back-link">← В каталог</Link><h1>Мои заказы</h1><p className="muted">Отслеживайте состояние своих заказов.</p></div>
    {query.isPending ? <Loading/> : query.isError ? <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/> :
      query.data.results.length === 0 ? <EmptyState title="Заказов пока нет"><Link to="/" className="button primary">Выбрать снаряжение</Link></EmptyState> :
        <><div className="order-list">{query.data.results.map((order) => <Link className="surface order-list-card" key={order.id} to={`/orders/${order.id}`}>
          <div><h2>Заказ №{order.id}</h2><p className="muted">{date(order.created_at)}</p><p>{order.items.length} поз. · {order.delivery_method === "pickup" ? "Самовывоз" : "Курьер"}</p></div>
          <div className="order-list-right"><OrderBadge status={order.status}/><strong>{money(order.total)}</strong><span className="text-link">Подробнее →</span></div>
        </Link>)}</div>
        {(query.data.previous || query.data.next) && <nav className="pagination" aria-label="Страницы заказов">
          <button className="button secondary" disabled={!query.data.previous} onClick={() => setParams({ page: String(page - 1) })}>Назад</button>
          <span>Страница {page}</span><button className="button secondary" disabled={!query.data.next} onClick={() => setParams({ page: String(page + 1) })}>Далее</button>
        </nav>}</>}
  </section>
}

function OrderDetails({ order, epoch }: { order: Order; epoch: number }) {
  const client = useQueryClient()
  const cancel = useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/orders/{id}/cancel/", { params: { path: { id: order.id } } })),
    onSuccess: (result) => {
      client.setQueryData(orderQuery(epoch, order.id).queryKey, result)
      void client.invalidateQueries({ queryKey: ["private", epoch, "orders"] })
      void client.invalidateQueries({ queryKey: ["products"] })
      void client.invalidateQueries({ queryKey: ["private", epoch, "product"] })
    },
  })
  return <section className="content-page"><div className="page-heading"><Link to="/orders" className="back-link">← Мои заказы</Link>
    <div className="order-heading"><h1>Заказ №{order.id}</h1><OrderBadge status={order.status}/></div>
    <p className="muted">{date(order.created_at)}</p></div>
    {cancel.isError && <ErrorNotice error={cancel.error}/>}
    <div className="checkout-grid">
      <div className="order-details"><section className="surface form-card"><h2>Состав заказа</h2>
        {order.items.map((item) => <div className="order-item" key={item.product_id}><div><strong>{item.product_name}</strong><p className="muted">{item.quantity} шт. × {money(item.price)}</p></div><strong>{money(item.total)}</strong></div>)}
      </section>
      <section className="surface form-card"><h2>Получение заказа</h2><dl className="order-data">
        <div><dt>Получатель</dt><dd>{order.recipient_name}</dd></div><div><dt>Email</dt><dd>{order.contact_email}</dd></div>
        {order.phone && <div><dt>Телефон</dt><dd>{order.phone}</dd></div>}
        <div><dt>Способ получения</dt><dd>{order.delivery_method === "pickup" ? "Самовывоз" : "Курьер"}</dd></div>
        {order.address && <div><dt>Адрес</dt><dd>{order.address}</dd></div>}{order.comment && <div><dt>Комментарий</dt><dd>{order.comment}</dd></div>}
      </dl></section>
      <section className="surface form-card"><h2>История статусов</h2><ol className="timeline">
        {order.status_history.map((entry, index) => <li key={`${entry.created_at}-${index}`}><strong>{statuses[entry.status]}</strong><time dateTime={entry.created_at}>{date(entry.created_at)}</time></li>)}
      </ol></section></div>
      <aside className="surface summary-card"><h2>Оплата</h2><dl><div><dt>Товары</dt><dd>{money(order.subtotal)}</dd></div><div><dt>Доставка</dt><dd>{money(order.delivery_fee)}</dd></div>
        <div><dt>Вес</dt><dd>{weight(order.total_weight_kg)}</dd></div><div className="summary-total"><dt>Итого</dt><dd>{money(order.total)}</dd></div></dl>
        <p className="muted">Оплата при получении</p>
        {order.can_cancel && <button type="button" className="button danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {cancel.isPending ? "Отменяем…" : "Отменить заказ"}</button>}
      </aside>
    </div>
  </section>
}

export function OrderPage() {
  const { orderId } = useParams()
  const id = Number(orderId)
  const valid = Number.isSafeInteger(id) && id > 0
  const { epoch } = useSession()
  const query = useQuery({ ...orderQuery(epoch, id), enabled: valid })
  useDocumentTitle(valid ? `Заказ №${id}` : "Заказ")
  if (!valid) return <NotFound/>
  if (query.isPending) return <Loading/>
  if (query.isError) return query.error instanceof ApiError && query.error.status === 404 ? <NotFound/> :
    <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/>
  return <OrderDetails order={query.data} epoch={epoch}/>
}
