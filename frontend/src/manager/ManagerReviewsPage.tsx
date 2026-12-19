import { useRef, useState } from "react"
import { Link } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "../api/client"
import { unwrap } from "../api/errors"
import { invalidateProducts } from "../api/queries"
import { sessionStore, useSession } from "../api/session"
import { EmptyState, ErrorNotice, Loading } from "../components/Ui"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { date } from "../lib/format"
import { managerKey, managerReviewsQuery, type ManagerReview } from "./queries"

type Moderation = { review: ManagerReview; action: "approve" | "reject"; operation: symbol }

export function ManagerReviewsPage() {
  useDocumentTitle("Модерация отзывов · Персонал")
  const { epoch } = useSession()
  const client = useQueryClient()
  const query = useQuery(managerReviewsQuery(epoch))
  const key = managerReviewsQuery(epoch).queryKey
  const mutationKey = [...managerKey(epoch), "moderation"]
  const [failure, setFailure] = useState<unknown>(null)
  const inFlight = useRef(new Map<number, symbol>())
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(new Set())

  function release(id: number, operation: symbol) {
    if (inFlight.current.get(id) !== operation) return
    inFlight.current.delete(id)
    setPendingIds(new Set(inFlight.current.keys()))
  }

  const mutation = useMutation({
    mutationKey,
    mutationFn: async ({ review, action }: Moderation) => {
      const params = { path: { id: review.id } }
      return action === "approve"
        ? unwrap(await api.POST("/api/manager/reviews/{id}/approve/", { params }))
        : unwrap(await api.POST("/api/manager/reviews/{id}/reject/", { params }))
    },
    onMutate: async ({ review }) => {
      setFailure(null)
      await client.cancelQueries({ queryKey: key, exact: true })
      if (sessionStore.getSnapshot().epoch !== epoch) return
      const removed = client.getQueryData(key)?.find((item) => item.id === review.id)
      client.setQueryData(key, (current) => current?.filter((item) => item.id !== review.id))
      return { removed }
    },
    onError: (error, { review, operation }, context) => {
      if (sessionStore.getSnapshot().epoch !== epoch) return
      setFailure(error)
      if (context?.removed) {
        const removed = context.removed
        client.setQueryData(key, (current) => {
          if (current?.some((item) => item.id === removed.id)) return current
          return [...(current ?? []), removed].sort((a, b) =>
            b.created_at.localeCompare(a.created_at) || b.id - a.id,
          )
        })
      }
      release(review.id, operation)
    },
    onSettled: async (_data, _error, { review, operation }) => {
      if (sessionStore.getSnapshot().epoch !== epoch) return
      await Promise.all([
        client.invalidateQueries({ queryKey: key, exact: true }),
        invalidateProducts(client, epoch, review.product_slug),
      ])
      release(review.id, operation)
    },
  })

  function moderate(review: ManagerReview, action: Moderation["action"]) {
    if (inFlight.current.has(review.id)) return
    const operation = Symbol()
    inFlight.current.set(review.id, operation)
    setPendingIds(new Set(inFlight.current.keys()))
    mutation.mutate({ review, action, operation })
  }

  const queue = query.data?.filter((review) => !pendingIds.has(review.id)) ?? []
  return <section className="manager-reviews">
    <div className="manager-heading">
      <div><h1>Модерация отзывов</h1><p className="muted">Отзывы, ожидающие решения о публикации.</p></div>
      {query.data && <span className="manager-count" role="status">В очереди: {queue.length}</span>}
    </div>
    {failure ? <ErrorNotice error={failure}/> : null}
    {query.isPending ? <Loading/> : query.isError ? <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/> :
      queue.length === 0 ? <EmptyState title="Очередь модерации пуста"><p>Все отзывы обработаны.</p></EmptyState> :
        <div className="manager-review-list">
          {queue.map((review) => <article className="surface manager-review-card" key={review.id} aria-label={`Отзыв №${review.id}`}>
            <div className="manager-review-top">
              <div>
                <Link className="product-name" to={`/products/${review.product_slug}`}>{review.product_name}</Link>
                <p className="muted">Автор: {review.author_username} · <time dateTime={review.created_at}>{date(review.created_at)}</time></p>
              </div>
              <span className="review-stars" role="img" aria-label={`Оценка ${review.rating} из 5`}>
                {"★".repeat(review.rating)}<span className="unselected">{"☆".repeat(5 - review.rating)}</span>
              </span>
            </div>
            <p className="manager-review-text">{review.text}</p>
            <div className="manager-actions">
              <button type="button" className="button primary" onClick={() => moderate(review, "approve")}>Одобрить</button>
              <button type="button" className="button danger" onClick={() => moderate(review, "reject")}>Отклонить</button>
            </div>
          </article>)}
        </div>}
  </section>
}
