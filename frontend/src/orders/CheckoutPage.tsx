import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link, useNavigate } from "react-router"
import { api } from "../api/client"
import { fieldError, formError, unwrap } from "../api/errors"
import { cartQuery, orderQuery } from "../api/queries"
import { useSession } from "../api/session"
import type { components } from "../api/schema"
import { PickupWarning } from "../cart/CartPage"
import { emptyCart, pickupOnly } from "../cart/guestCart"
import { useCart } from "../cart/useCart"
import { EmptyState, ErrorNotice, FieldMessage, Loading } from "../components/Ui"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { money, weight } from "../lib/format"
import { z } from "../lib/zod"

function checkoutSchema(restricted: boolean) {
  return z.object({
    recipient_name: z.string().trim().min(1, "Укажите имя получателя.").max(150),
    contact_email: z.string().trim().email("Введите корректный email.").max(254),
    phone: z.string().trim().max(40).refine((value) => {
      const compact = value.replace(/[\s().-]/g, "")
      return !value || /^(?:(?:\+7|7|8)?[0-9]{10})$/.test(compact)
    }, "Укажите российский номер телефона."),
    delivery_method: z.enum(["pickup", "courier"]),
    address: z.string().trim().max(350),
    comment: z.string().trim().max(1000),
  }).superRefine((values, context) => {
    if (values.delivery_method === "courier") {
      if (restricted) context.addIssue({ code: "custom", path: ["delivery_method"], message: "Доступен только самовывоз." })
      if (!values.address) context.addIssue({ code: "custom", path: ["address"], message: "Укажите адрес доставки." })
    }
  })
}
type CheckoutValues = z.infer<ReturnType<typeof checkoutSchema>>

export function CheckoutPage() {
  useDocumentTitle("Оформление заказа")
  const state = useCart()
  const { cart } = state
  const { epoch } = useSession()
  const client = useQueryClient()
  const navigate = useNavigate()
  const restricted = pickupOnly(cart)
  const { register, handleSubmit, control, formState: { errors } } = useForm<CheckoutValues>({
    resolver: zodResolver(checkoutSchema(restricted)),
    defaultValues: { recipient_name: "", contact_email: "", phone: "", delivery_method: "pickup", address: "", comment: "" },
  })
  const method = useWatch({ control, name: "delivery_method" })
  const mutation = useMutation({
    mutationFn: async (values: CheckoutValues) => {
      const body = { ...values, address: values.delivery_method === "courier" ? values.address : "" } satisfies components["schemas"]["PlaceOrderInputRequest"]
      return unwrap(await api.POST("/api/orders/", { body }))
    },
    onSuccess: (order) => {
      client.setQueryData(cartQuery(epoch).queryKey, emptyCart)
      client.setQueryData(orderQuery(epoch, order.id).queryKey, order)
      void client.invalidateQueries({ queryKey: ["private", epoch, "orders"] })
      void client.invalidateQueries({ queryKey: ["products"] })
      void client.invalidateQueries({ queryKey: ["private", epoch, "product"] })
      void navigate(`/orders/${order.id}`, { replace: true })
    },
  })
  const fields = ["recipient_name", "contact_email", "phone", "delivery_method", "address", "comment"] as const
  const general = formError(mutation.error, fields)
  const errorFor = (name: typeof fields[number]) => errors[name]?.message || fieldError(mutation.error, name)
  const fee = method === "courier" && Number(cart.total) < 5000 ? 500 : 0

  if (state.loading) return <Loading/>
  if (state.queryError) return <ErrorNotice error={state.queryError} retry={() => { void state.retry() }}/>
  if (state.guestPending) return <EmptyState title="Объедините гостевую корзину">
    <p>Чтобы оформить все выбранные товары, завершите объединение корзин.</p>
    <Link className="button primary" to="/cart">К корзине</Link>
  </EmptyState>
  if (!cart.items.length && !mutation.isSuccess) return <EmptyState title="Корзина пуста"><Link className="button primary" to="/">В каталог</Link></EmptyState>
  return <section className="content-page">
    <div className="page-heading"><Link to="/cart" className="back-link">← К корзине</Link><h1>Оформление заказа</h1></div>
    <form className="checkout-grid" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <div className="surface form-card checkout-form">
        <h2>Получатель</h2>
        {general && <p className="notice error" role="alert">{general}</p>}
        <label htmlFor="recipient_name">Имя получателя</label><input id="recipient_name" autoComplete="name" {...register("recipient_name")} aria-invalid={!!errorFor("recipient_name")}
          aria-describedby="recipient-error"/><FieldMessage id="recipient-error" error={errorFor("recipient_name")}/>
        <label htmlFor="contact_email">Email для уведомлений</label><input id="contact_email" type="email" autoComplete="email" {...register("contact_email")}
          aria-invalid={!!errorFor("contact_email")} aria-describedby="email-error"/><FieldMessage id="email-error" error={errorFor("contact_email")}/>
        <label htmlFor="phone">Телефон <span className="muted">(необязательно)</span></label><input id="phone" type="tel" autoComplete="tel" placeholder="+7" {...register("phone")}
          aria-invalid={!!errorFor("phone")} aria-describedby="phone-error"/><FieldMessage id="phone-error" error={errorFor("phone")}/>
        <h2>Способ получения</h2>
        {restricted && <PickupWarning/>}
        <fieldset className="delivery-methods"><legend className="sr-only">Способ получения</legend>
          <label className="radio-card"><input type="radio" value="pickup" {...register("delivery_method")}/><span><strong>Самовывоз</strong><small>Бесплатно</small></span></label>
          <label className="radio-card"><input type="radio" value="courier" disabled={restricted} {...register("delivery_method")}/><span><strong>Курьер</strong><small>500 ₽, бесплатно от 5000 ₽</small></span></label>
        </fieldset>
        <FieldMessage id="delivery-error" error={errorFor("delivery_method") || (restricted && method === "courier" ? "Выберите самовывоз." : "")}/>
        {method === "courier" && !restricted && <><label htmlFor="address">Адрес доставки</label><input id="address" autoComplete="street-address" {...register("address")}
          aria-invalid={!!errorFor("address")} aria-describedby="address-error"/><FieldMessage id="address-error" error={errorFor("address")}/></>}
        <label htmlFor="comment">Комментарий к заказу <span className="muted">(необязательно)</span></label>
        <textarea id="comment" rows={3} maxLength={1000} {...register("comment")} aria-invalid={!!errorFor("comment")}
          aria-describedby="comment-error"/><FieldMessage id="comment-error" error={errorFor("comment")}/>
      </div>
      <aside className="surface summary-card"><h2>Итоги заказа</h2>
        <dl><div><dt>Товары</dt><dd>{money(cart.total)}</dd></div><div><dt>Общий вес</dt><dd>{weight(cart.total_weight_kg)}</dd></div>
          <div><dt>Доставка</dt><dd>{money(fee)}</dd></div><div className="summary-total"><dt>К оплате</dt><dd>{money(Number(cart.total) + fee)}</dd></div></dl>
        <div className="notice">Оплата при получении. Данные карты не нужны.</div>
        <button className="button primary" type="submit" disabled={mutation.isPending || (restricted && method === "courier") || !cart.items.length}>
          {mutation.isPending ? "Оформляем…" : "Подтвердить заказ"}</button>
      </aside>
    </form>
  </section>
}
