import { useEffect, useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useParams, useSearchParams } from "react-router"
import { api } from "../api/client"
import { ApiError, fieldError, formError, unwrap } from "../api/errors"
import { invalidateProducts } from "../api/queries"
import { sessionStore, useSession } from "../api/session"
import type { components } from "../api/schema"
import { EmptyState, ErrorNotice, FieldMessage, Loading, NotFound } from "../components/Ui"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { date, money, statuses, weight } from "../lib/format"
import { managerKey, managerOrderQuery, managerOrdersQuery, type ManagerOrder, type OrderStatus } from "./queries"

function OrderBadge({ status }: { status: OrderStatus }) {
  return <span className={`status-badge status-${status}`}>{statuses[status]}</span>
}

const actionLabels: Record<OrderStatus, string> = {
  new: "Новый", confirmed: "Подтвердить", shipped: "Отправить",
  delivered: "Отметить доставку", cancelled: "Отменить заказ",
}

const deliveryLabel = (method: ManagerOrder["delivery_method"]) => method === "pickup" ? "Самовывоз" : "Курьер"

type CancelDialogProps = {
  opener: HTMLButtonElement | null
  pending: boolean
  error: unknown
  onClose: () => void
  onConfirm: (reason: string) => void
}

function CancelOrderDialog({ opener, pending, error, onClose, onConfirm }: CancelDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const [reason, setReason] = useState("")
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (typeof element.showModal === "function") element.showModal()
    else element.setAttribute("open", "")
    textarea.current?.focus()
    return () => {
      if (typeof element.close === "function" && element.open) element.close()
      else element.removeAttribute("open")
      if (opener?.isConnected) opener.focus()
    }
  }, [opener])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reason.trim()) {
      setInvalid(true)
      textarea.current?.focus()
      return
    }
    onConfirm(reason.trim())
  }

  const reasonError = invalid ? "Укажите причину отмены." : fieldError(error, "reason")
  const generalError = formError(error, ["reason"])
  return <dialog ref={dialog} className="manager-dialog" aria-modal="true" aria-labelledby="cancel-order-title"
    onCancel={(event) => { event.preventDefault(); onClose() }}
    onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onClose() } }}>
    <form onSubmit={submit} noValidate>
      <h2 id="cancel-order-title">Отменить заказ?</h2>
      <p className="muted">Товары будут возвращены на склад. Укажите причину для истории заказа персонала.</p>
      {generalError && <p className="notice error" role="alert">{generalError}</p>}
      <label htmlFor="cancellation-reason">Причина отмены</label>
      <textarea id="cancellation-reason" rows={4} maxLength={500} ref={textarea}
        value={reason} onChange={(event) => { setReason(event.target.value); setInvalid(false) }}
        aria-invalid={!!reasonError} aria-describedby="cancellation-reason-error" required/>
      <FieldMessage id="cancellation-reason-error" error={reasonError}/>
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={onClose}>Закрыть</button>
        <button type="submit" className="button danger" disabled={pending}>{pending ? "Отменяем…" : "Подтвердить отмену"}</button>
      </div>
    </form>
  </dialog>
}

function OrderActions({ order }: { order: ManagerOrder }) {
  const { epoch } = useSession()
  const client = useQueryClient()
  const [cancelOpen, setCancelOpen] = useState(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  const mutation = useMutation({
    mutationFn: async (body: components["schemas"]["ChangeStatusInputRequest"]) => unwrap(await api.POST(
      "/api/manager/orders/{id}/status/", { params: { path: { id: order.id } }, body },
    )),
    onSuccess: (updated) => {
      if (sessionStore.getSnapshot().epoch !== epoch) return
      client.setQueryData(managerOrderQuery(epoch, updated.id).queryKey, updated)
      setCancelOpen(false)
    },
    onSettled: (_data, _error, variables) => {
      if (sessionStore.getSnapshot().epoch !== epoch) return
      return Promise.all([
        client.invalidateQueries({ queryKey: [...managerKey(epoch), "orders"] }),
        client.invalidateQueries({ queryKey: managerOrderQuery(epoch, order.id).queryKey }),
        client.invalidateQueries({ queryKey: ["private", epoch, "orders"] }),
        client.invalidateQueries({ queryKey: ["private", epoch, "order", order.id] }),
        ...(variables.status === "cancelled" ? [invalidateProducts(client, epoch)] : []),
      ])
    },
  })

  return <>
    <div className="manager-actions">
      {order.allowed_transitions.length === 0 && <span className="muted">Нет доступных действий</span>}
      {order.allowed_transitions.map((status) => <button key={status} type="button"
        className={status === "cancelled" ? "button danger" : "button primary"}
        disabled={mutation.isPending}
        onClick={(event) => {
          if (status === "cancelled") {
            mutation.reset()
            opener.current = event.currentTarget
            setCancelOpen(true)
          } else mutation.mutate({ status, reason: "" })
        }}>{actionLabels[status]}</button>)}
    </div>
    {!cancelOpen && mutation.isError && <ErrorNotice error={mutation.error}/>}
    {cancelOpen && <CancelOrderDialog opener={opener.current} pending={mutation.isPending} error={mutation.error}
      onClose={() => setCancelOpen(false)} onConfirm={(reason) => mutation.mutate({ status: "cancelled", reason })}/>}
  </>
}

function isOrderStatus(value: string | null): value is OrderStatus {
  return value !== null && Object.hasOwn(statuses, value)
}

export function ManagerOrdersPage() {
  useDocumentTitle("Заказы · Персонал")
  const { epoch } = useSession()
  const [params, setParams] = useSearchParams()
  const rawStatus = params.get("status")
  const status = isOrderStatus(rawStatus) ? rawStatus : undefined
  const rawPage = Number(params.get("page") ?? 1)
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const query = useQuery(managerOrdersQuery(epoch, status, page))

  const updatePage = (next: number) => setParams((previous) => {
    const updated = new URLSearchParams(previous)
    if (next === 1) updated.delete("page")
    else updated.set("page", String(next))
    return updated
  })

  return <section>
    <div className="manager-heading">
      <div><h1>Очередь заказов</h1><p className="muted">Обработка заказов и контроль статуса получения.</p></div>
      {query.data && <span className="manager-count">Заказов: {query.data.count}</span>}
    </div>
    <div className="manager-toolbar">
      <label>Статус заказа<select value={status ?? ""} onChange={(event) => setParams((previous) => {
        const next = new URLSearchParams(previous)
        if (event.target.value) next.set("status", event.target.value)
        else next.delete("status")
        next.delete("page")
        return next
      })}>
        <option value="">Все статусы</option>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {query.isPending ? <Loading/> : query.isError ? <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/> :
      query.data.results.length === 0 ? <EmptyState title="Заказов с таким статусом нет"/> :
        <>
          <table className="surface manager-table" role="table">
            <thead><tr><th scope="col">Заказ</th><th scope="col">Получатель</th><th scope="col">Сумма</th>
              <th scope="col">Статус</th><th scope="col">Действия</th></tr></thead>
            <tbody>{query.data.results.map((order) => <tr key={order.id}>
              <td data-label="Заказ"><div><Link to={`/manager/orders/${order.id}`} className="manager-order-number">Заказ №{order.id}</Link>
                <p className="muted">{date(order.created_at)}</p></div></td>
              <td data-label="Получатель"><div>{order.recipient_name}<p className="muted">{deliveryLabel(order.delivery_method)}</p></div></td>
              <td data-label="Сумма"><strong>{money(order.total)}</strong></td>
              <td data-label="Статус"><div><OrderBadge status={order.status}/></div></td>
              <td data-label="Действия" className="manager-action-cell"><OrderActions order={order}/></td>
            </tr>)}</tbody>
          </table>
          {(query.data.previous || query.data.next) && <nav className="pagination" aria-label="Страницы заказов">
            <button className="button secondary" disabled={!query.data.previous} onClick={() => updatePage(Math.max(1, page - 1))}>Назад</button>
            <span>Страница {page}</span><button className="button secondary" disabled={!query.data.next} onClick={() => updatePage(page + 1)}>Далее</button>
          </nav>}
        </>}
  </section>
}

export function ManagerOrderPage() {
  const { orderId } = useParams()
  const id = Number(orderId)
  const valid = Number.isSafeInteger(id) && id > 0
  const { epoch } = useSession()
  const query = useQuery({ ...managerOrderQuery(epoch, id), enabled: valid })
  useDocumentTitle(valid ? `Заказ №${id} · Персонал` : "Заказ · Персонал")
  if (!valid) return <NotFound/>
  if (query.isPending) return <Loading/>
  if (query.isError) return query.error instanceof ApiError && query.error.status === 404 ? <NotFound/> :
    <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/>
  const order = query.data
  return <section>
    <div className="page-heading"><Link to="/manager/orders" className="back-link">← Очередь заказов</Link>
      <div className="order-heading"><h1>Заказ №{order.id}</h1><OrderBadge status={order.status}/></div>
      <p className="muted">{date(order.created_at)}</p></div>
    <div className="manager-order-layout">
      <div className="manager-order-info">
        <section className="surface form-card"><h2>Состав заказа</h2>
          {order.items.map((item) => <div className="order-item" key={item.product_id}>
            <div><strong>{item.product_name}</strong><p className="muted">{item.quantity} шт. × {money(item.price)}</p></div>
            <strong>{money(item.total)}</strong></div>)}
        </section>
        <section className="surface form-card"><h2>Получение</h2><dl className="order-data">
          <div><dt>Получатель</dt><dd>{order.recipient_name}</dd></div><div><dt>Email</dt><dd>{order.contact_email}</dd></div>
          {order.phone && <div><dt>Телефон</dt><dd>{order.phone}</dd></div>}
          <div><dt>Способ получения</dt><dd>{deliveryLabel(order.delivery_method)}</dd></div>
          {order.address && <div><dt>Адрес</dt><dd>{order.address}</dd></div>}
          {order.comment && <div><dt>Комментарий</dt><dd>{order.comment}</dd></div>}
        </dl></section>
        <section className="surface form-card"><h2>История статусов</h2><ol className="timeline">
          {order.status_history.map((entry, index) => <li key={`${entry.created_at}-${index}`}>
            <strong>{statuses[entry.status]}</strong><time dateTime={entry.created_at}>{date(entry.created_at)}</time>
            {entry.reason && <p className="muted">Причина отмены: {entry.reason}</p>}
          </li>)}
        </ol></section>
      </div>
      <aside className="surface summary-card"><h2>Итоги и действия</h2>
        <dl><div><dt>Товары</dt><dd>{money(order.subtotal)}</dd></div><div><dt>Доставка</dt><dd>{money(order.delivery_fee)}</dd></div>
          <div><dt>Вес</dt><dd>{weight(order.total_weight_kg)}</dd></div><div className="summary-total"><dt>Итого</dt><dd>{money(order.total)}</dd></div></dl>
        <OrderActions order={order}/>
      </aside>
    </div>
  </section>
}
