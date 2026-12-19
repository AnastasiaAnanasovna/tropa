import { Link, useRouteError } from "react-router"
import { useState, type ReactNode } from "react"
import { ApiError, errorText } from "../api/errors"
import { mediaUrl } from "../lib/format"
import { useDocumentTitle } from "../hooks/useDocumentTitle"

export function Icon({ name, size = 22 }: { name: "mountain" | "cart" | "sun" | "moon" | "search" | "arrow" | "pin" | "weight" | "wallet"; size?: number }) {
  const paths = {
    mountain: <><path d="M2 19 9 6l4 7 3-4 6 10Z"/><path d="m7 10 2 2 2-2"/></>,
    cart: <><path d="M3 4h2l2.5 12h12l2-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
    moon: <path d="M20.7 15.3A9 9 0 0 1 8.7 3.3a9.1 9.1 0 1 0 12 12Z"/>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/></>,
    weight: <><path d="M7 8h10l3 12H4L7 8Z"/><circle cx="12" cy="6" r="3"/></>,
    wallet: <><rect x="3" y="6" width="18" height="13" rx="3"/><path d="m5 6 12-3 1 3M21 11h-5a2 2 0 0 0 0 4h5"/><path d="M17 13h.01"/></>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

export function ErrorNotice({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="notice error" role="alert">
    <p>{errorText(error)}</p>
    {retry && <button type="button" className="button secondary" onClick={retry}>Повторить</button>}
  </div>
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="surface empty-state"><Icon name="mountain" size={40}/><h2>{title}</h2>{children}</div>
}

export function Skeletons({ count = 6 }: { count?: number }) {
  return <div className="product-grid" role="status" aria-label="Загрузка товаров">
    {Array.from({ length: count }, (_, i) => <div aria-hidden="true" className="surface skeleton-card" key={i}>
      <div className="skeleton skeleton-photo"/><div className="skeleton skeleton-line"/><div className="skeleton skeleton-line short"/>
    </div>)}
  </div>
}

export function Loading() {
  return <div className="surface loading" role="status"><span className="skeleton skeleton-line"/>Загрузка…</div>
}

export function ProductImage({ image, name, eager = false }: { image: string | null | undefined; name: string; eager?: boolean }) {
  const [failed, setFailed] = useState<string | undefined>()
  const src = mediaUrl(image)
  return src && src !== failed ? <img src={src} alt={name} loading={eager ? "eager" : "lazy"} onError={() => setFailed(src)}/> :
    <div className="image-placeholder" role="img" aria-label={`Фото недоступно: ${name}`}><Icon name="mountain" size={54}/></div>
}

export function RatingDisplay({ rating, count }: { rating: number | null; count: number }) {
  return <div className="rating-display" role="img" aria-label={rating === null ? "Нет оценок" : `Средний рейтинг ${rating.toFixed(1)} из 5, отзывов: ${count}`}>
    <span className="rating-star" aria-hidden="true">★</span>
    <span>{rating === null ? "Нет оценок" : rating.toFixed(1).replace(".", ",")}</span>
    <span className="muted">({count})</span>
  </div>
}

export function FieldMessage({ id, error }: { id: string; error?: string }) {
  return error ? <span id={id} className="field-error" role="alert">{error}</span> : null
}

export function NotFound() {
  useDocumentTitle("Страница не найдена")
  return <EmptyState title="404 · Страница не найдена"><p>Похоже, эта тропа закончилась.</p><Link to="/" className="button primary">Вернуться в каталог</Link></EmptyState>
}

export function StoreErrorBoundary() {
  const error = useRouteError()
  useDocumentTitle("Ошибка")
  if (error instanceof ApiError && error.status === 404) return <NotFound/>
  return <div className="page-width error-page"><h1>Не удалось открыть страницу</h1>
    <ErrorNotice error={error} retry={() => window.location.reload()}/>
    <Link to="/">В каталог</Link>
  </div>
}
