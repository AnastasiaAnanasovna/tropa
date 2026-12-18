import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useParams } from "react-router"
import { api } from "../api/client"
import { ApiError, errorText, fieldError, formError, unwrap } from "../api/errors"
import { categoriesQuery, productQuery, reviewsQuery, type ProductDetail } from "../api/queries"
import { useSession } from "../api/session"
import { loginPath } from "../auth/auth"
import { useCart } from "../cart/useCart"
import { StarRating } from "../components/StarRating"
import { ErrorNotice, FieldMessage, Icon, Loading, NotFound, ProductImage, RatingDisplay } from "../components/Ui"
import { date, money, seasons, weight } from "../lib/format"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { z } from "../lib/zod"

const reviewSchema = z.object({
  rating: z.number().int().min(1, "Поставьте оценку от 1 до 5.").max(5),
  text: z.string().trim().min(1, "Напишите отзыв.").max(3000, "Не более 3000 символов."),
})
type ReviewInput = z.infer<typeof reviewSchema>

function ReviewForm({ slug, epoch, onSent }: { slug: string; epoch: number; onSent: () => void }) {
  const client = useQueryClient()
  const { control, register, handleSubmit, formState: { errors } } = useForm<ReviewInput>({
    resolver: zodResolver(reviewSchema), defaultValues: { rating: 0, text: "" },
  })
  const mutation = useMutation({
    mutationFn: async (values: ReviewInput) => unwrap(await api.POST("/api/catalog/products/{slug}/reviews/", {
      params: { path: { slug } }, body: values,
    })),
    onSuccess: () => {
      onSent()
      const key = productQuery(slug, epoch).queryKey
      client.setQueryData(key, (product) => product ? { ...product, can_review: false } : product)
      void client.invalidateQueries({ queryKey: key, exact: true })
    },
  })
  const ratingError = errors.rating?.message || fieldError(mutation.error, "rating")
  const textError = errors.text?.message || fieldError(mutation.error, "text")
  const general = formError(mutation.error, ["rating", "text"])

  return <form className="surface review-form" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
    <h3>Оставить отзыв</h3>
    {general && <p role="alert" className="field-error">{general}</p>}
    <Controller name="rating" control={control} render={({ field }) =>
      <StarRating value={field.value} onChange={field.onChange} describedBy="rating-error" invalid={!!ratingError}/>}
    />
    <FieldMessage id="rating-error" error={ratingError}/>
    <label htmlFor="review-text">Ваш отзыв</label>
    <textarea id="review-text" rows={4} maxLength={3000} placeholder="Расскажите о своём опыте" {...register("text")}
      aria-invalid={!!textError} aria-describedby="review-text-error"/>
    <FieldMessage id="review-text-error" error={textError}/>
    <button className="button primary" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Отправляем…" : "Отправить на модерацию"}</button>
  </form>
}

function Reviews({ product, epoch, authenticated }: { product: ProductDetail; epoch: number; authenticated: boolean }) {
  const [sent, setSent] = useState(false)
  const reviews = useInfiniteQuery(reviewsQuery(product.slug))
  return <section className="reviews-section" aria-labelledby="reviews-heading">
    <div className="section-heading"><div><h2 id="reviews-heading">Отзывы покупателей</h2><RatingDisplay rating={product.rating} count={product.reviews_count}/></div></div>
    {sent && <p className="notice success" role="status">Спасибо! Ваш отзыв отправлен на модерацию</p>}
    {product.can_review && !sent ? <ReviewForm slug={product.slug} epoch={epoch} onSent={() => setSent(true)}/> :
      !authenticated ? <p className="surface review-login"><Link to={loginPath(`/products/${product.slug}`)}>Войдите, чтобы оставить отзыв</Link></p> : null}
    {reviews.isPending ? <Loading/> : reviews.isError && !reviews.data ? <ErrorNotice error={reviews.error} retry={() => { void reviews.refetch() }}/> :
      <>
        {reviews.data?.pages[0]?.count === 0 ? <p className="surface empty-review">Пока нет одобренных отзывов.</p> :
          <div className="review-list">{reviews.data?.pages.flatMap((page) => page.results).map((review) =>
            <article className="surface review-card" key={review.id}>
              <div className="review-top"><span className="review-stars" aria-label={`Оценка ${review.rating} из 5`}>{"★".repeat(review.rating)}<span className="unselected">{"★".repeat(5 - review.rating)}</span></span>
                <time className="muted" dateTime={review.created_at}>{date(review.created_at)}</time></div>
              <p>{review.text}</p>
            </article>,
          )}</div>}
        {reviews.isFetchNextPageError && <ErrorNotice error={reviews.error} retry={() => { void reviews.fetchNextPage() }}/>}
        {reviews.hasNextPage && <button type="button" className="button secondary more-reviews" disabled={reviews.isFetchingNextPage}
          onClick={() => { void reviews.fetchNextPage() }}>{reviews.isFetchingNextPage ? "Загружаем…" : "Показать ещё"}</button>}
      </>}
  </section>
}

function ProductDetails({ product, epoch, authenticated }: { product: ProductDetail; epoch: number; authenticated: boolean }) {
  const cart = useCart()
  const categories = useQuery(categoriesQuery())
  const category = categories.data?.find((item) => item.id === product.category)
  const already = cart.cart.items.find((line) => line.product_id === product.id)?.quantity ?? 0

  return <>
    <nav className="breadcrumbs" aria-label="Хлебные крошки"><Link to="/">Каталог</Link><span>/</span>
      {category && <><Link to={`/?category=${encodeURIComponent(category.slug)}`}>{category.name}</Link><span>/</span></>}
      <span>{product.name}</span></nav>
    <section className="product-detail surface">
      <div className="detail-photo"><ProductImage image={product.image} name={product.name} eager/></div>
      <div className="detail-content"><span className="muted sku">Артикул {product.sku}</span><h1>{product.name}</h1>
        <RatingDisplay rating={product.rating} count={product.reviews_count}/>
        <p className="detail-description">{product.description}</p>
        <dl className="specs"><div><dt>Сезон</dt><dd>{seasons[product.season]}</dd></div><div><dt>Вес</dt><dd>{weight(product.weight_kg)}</dd></div></dl>
        {product.is_hazardous && <p className="notice warning"><Icon name="pin"/> Только самовывоз (опасный груз)</p>}
        <div className="detail-price"><strong>{money(product.price)}</strong>{product.old_price && <del>{money(product.old_price)}</del>}</div>
        <p className={product.stock > 0 ? "availability" : "muted"}>{product.stock > 0 ? `В наличии: ${product.stock} шт.` : "Нет в наличии"}</p>
        {cart.actionError && <p role="alert" className="field-error">{typeof cart.actionError === "string" ? cart.actionError : errorText(cart.actionError)}</p>}
        <button type="button" className="button primary add-button" disabled={cart.loading || cart.pending || already >= product.stock}
          onClick={() => cart.add(product)}><Icon name="cart"/> {already >= product.stock && product.stock > 0 ? "Весь остаток в корзине" : "В корзину"}</button>
        {already > 0 && <Link to="/cart" className="in-cart">В корзине: {already} шт. →</Link>}
      </div>
    </section>
    <Reviews key={`${product.slug}-${epoch}`} product={product} epoch={epoch} authenticated={authenticated}/>
  </>
}

export function ProductPage() {
  const { slug = "" } = useParams()
  const { tokens, epoch } = useSession()
  const query = useQuery(productQuery(slug, epoch))
  useDocumentTitle(query.data?.name ?? "Товар")
  if (query.isPending) return <Loading/>
  if (query.isError) return query.error instanceof ApiError && query.error.status === 404 ? <NotFound/> :
    <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/>
  return <ProductDetails product={query.data} epoch={epoch} authenticated={!!tokens}/>
}
