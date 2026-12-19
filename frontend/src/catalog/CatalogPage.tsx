import { useCallback, useEffect, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { categoriesQuery, catalogQuery, productQuery, queryClient, type Category, type Product } from "../api/queries"
import { useSession } from "../api/session"
import { errorText } from "../api/errors"
import { useCart } from "../cart/useCart"
import { EmptyState, ErrorNotice, Icon, ProductImage, RatingDisplay, Skeletons } from "../components/Ui"
import { Hero } from "../components/Hero"
import { useDebounce } from "../hooks/useDebounce"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { money, seasons, weight } from "../lib/format"
import { orderings, parseFilters } from "./filters"
import { AboutBrand, QuickCategories, StoreBenefits } from "./StoreEditorial"

type SetFilter = (key: string, value: string, replace?: boolean) => void

function SearchBox({ value, change }: { value: string; change: SetFilter }) {
  const [draft, setDraft] = useState(value)
  const lastValue = useRef(value)
  const debounced = useDebounce(draft, 300)
  useEffect(() => {
    if (lastValue.current !== value) {
      lastValue.current = value
      setDraft(value)
    } else if (debounced === draft && debounced.trim() !== value) {
      change("q", debounced.trim(), true)
    }
  }, [value, draft, debounced, change])

  return <div className="search-box"><Icon name="search"/>
    <input value={draft} maxLength={200} placeholder="Палатки, рюкзаки, горелки…"
      aria-label="Поиск товаров" onChange={(event) => setDraft(event.target.value)}/>
    {draft && <button className="text-button clear-search" type="button" aria-label="Очистить поиск"
      onClick={() => { setDraft(""); change("q", "") }}>×</button>}
  </div>
}

function CategoryTree({ categories, active, change }: { categories: Category[]; active: string; change: SetFilter }) {
  function branch(parent: number | null, visited: Set<number>) {
    const children = categories.filter((category) => category.parent === parent && !visited.has(category.id))
    return children.length ? <ul className="category-tree">{children.map((category) =>
      <li key={category.id}>
        <button type="button" className={active === category.slug ? "category-active" : ""}
          aria-pressed={active === category.slug} onClick={() => change("category", category.slug)}>{category.name}</button>
        {branch(category.id, new Set([...visited, category.id]))}
      </li>,
    )}</ul> : null
  }
  return <>
    <button type="button" className={active ? "category-all" : "category-all category-active"}
      aria-pressed={!active} onClick={() => change("category", "")}>Все товары</button>
    {branch(null, new Set())}
  </>
}

function ProductCard({ product, add, disabled, epoch, eager }: {
  product: Product; add: () => void; disabled: boolean; epoch: number; eager: boolean
}) {
  const prefetch = () => { void queryClient.prefetchQuery(productQuery(product.slug, epoch)) }
  return <article className="surface product-card" onMouseEnter={prefetch}>
    <Link className="product-photo" to={`/products/${product.slug}`} onFocus={prefetch} aria-label={product.name}>
      <ProductImage image={product.image} name={product.name} eager={eager}/>
      {product.old_price && <span className="sale-tag">Скидка</span>}
    </Link>
    <div className="product-info">
      <div className="product-meta"><span>{seasons[product.season]}</span><span>{weight(product.weight_kg)}</span></div>
      <Link className="product-name" to={`/products/${product.slug}`} onFocus={prefetch}>{product.name}</Link>
      <RatingDisplay rating={product.rating} count={product.reviews_count}/>
      {product.is_hazardous && <span className="small-badge">Только самовывоз</span>}
      <div className="card-bottom">
        <div className="price-group"><strong>{money(product.price)}</strong>{product.old_price && <del>{money(product.old_price)}</del>}</div>
        <button className="button primary compact" type="button" aria-label={`В корзину: ${product.name}`}
          disabled={disabled || product.stock === 0} onClick={add}><Icon name="cart" size={18}/></button>
      </div>
      <span className={product.stock ? "availability" : "muted"}>{product.stock ? `В наличии: ${product.stock}` : "Нет в наличии"}</span>
    </div>
  </article>
}

export function CatalogPage() {
  useDocumentTitle("Каталог")
  const [params, setParams] = useSearchParams()
  const [showFilters, setShowFilters] = useState(false)
  const filters = parseFilters(params)
  const { epoch } = useSession()
  const catalog = useQuery(catalogQuery(filters))
  const categories = useQuery(categoriesQuery())
  const cart = useCart()

  const change = useCallback<SetFilter>((key, value, replace = false) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value === "") next.delete(key)
      else next.set(key, value)
      if (key !== "page") next.delete("page")
      return next
    }, { replace, preventScrollReset: true })
  }, [setParams])

  return <>
    <Hero/>
    <StoreBenefits/>
    <QuickCategories active={filters.category} onSelect={(slug) => change("category", slug)}/>
    <section id="catalog" className="catalog-section" tabIndex={-1}>
      <div className="section-heading"><div><p className="section-kicker">Каталог снаряжения</p><h2>Подготовьтесь к маршруту</h2></div>
        <SearchBox value={filters.q ?? ""} change={change}/></div>
      <div className="catalog-layout">
        <aside className="catalog-sidebar surface" aria-label="Категории и фильтры">
          <button type="button" className="mobile-filter-toggle button secondary" aria-expanded={showFilters}
            aria-controls="catalog-sidebar-content" onClick={() => setShowFilters((shown) => !shown)}>
            Категории и фильтры <span aria-hidden="true">{showFilters ? "−" : "+"}</span>
          </button>
          <div id="catalog-sidebar-content" className={`sidebar-content${showFilters ? " is-open" : ""}`}>
          <h3>Категории</h3>
          {categories.isPending ? <p className="muted">Загрузка категорий…</p> : categories.isError ?
            <ErrorNotice error={categories.error} retry={() => { void categories.refetch() }}/> :
            <CategoryTree categories={categories.data} active={filters.category ?? ""} change={change}/>}
          <div className="filters">
            <div className="filter-title"><h3>Фильтры</h3><button type="button" className="text-button" onClick={() => setParams({})}>Сбросить</button></div>
            <label>Сезон<select value={filters.season ?? ""} onChange={(event) => change("season", event.target.value)}>
              <option value="">Любой</option>{Object.entries(seasons).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
            </select></label>
            <label>Вес не более, кг<input type="number" min="0" step=".1" placeholder="Например, 3" value={filters.weight_max ?? ""} onChange={(event) => change("weight_max", event.target.value)}/></label>
            <div className="filter-price"><label>Цена от, ₽<input type="number" min="0" value={filters.price_min ?? ""} placeholder="0" onChange={(event) => change("price_min", event.target.value)}/></label>
              <label>Цена до, ₽<input type="number" min="0" value={filters.price_max ?? ""} placeholder="Любая" onChange={(event) => change("price_max", event.target.value)}/></label></div>
            <label className="checkbox"><input type="checkbox" checked={filters.in_stock === true} onChange={(event) => change("in_stock", event.target.checked ? "true" : "")}/> Только в наличии</label>
            <label className="checkbox"><input type="checkbox" checked={filters.on_sale === true} onChange={(event) => change("on_sale", event.target.checked ? "true" : "")}/> Со скидкой</label>
          </div>
          </div>
        </aside>
        <div className="catalog-content">
          <div className="catalog-toolbar"><span className="muted">{catalog.data ? `Найдено: ${catalog.data.count}` : "Товары"}</span>
            <label className="sort-label"><span>Сортировка</span><select value={filters.ordering ?? "-created_at"} onChange={(event) => change("ordering", event.target.value)}>
              {orderings.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></label></div>
          {cart.actionError && <p className="notice error" role="alert">{typeof cart.actionError === "string" ? cart.actionError : errorText(cart.actionError)}</p>}
          {catalog.isPending ? <Skeletons/> : catalog.isError ? <ErrorNotice error={catalog.error} retry={() => { void catalog.refetch() }}/> :
            <>
              {catalog.data.results.length === 0 ? <EmptyState title="Товары не найдены">
                <p>Попробуйте изменить запрос или фильтры.</p>
                {catalog.data.suggestions.length > 0 && <div className="suggestions"><p>Возможно, вы искали...</p>
                  {catalog.data.suggestions.map((item) => <Link key={item.slug} to={`/products/${item.slug}`}>{item.name}</Link>)}
                </div>}
                <button className="button secondary" onClick={() => setParams({})}>Сбросить фильтры</button>
              </EmptyState> : <div className="product-grid">{catalog.data.results.map((product, index) =>
                <ProductCard key={product.id} product={product} epoch={epoch} eager={index < 3} add={() => cart.add(product)}
                  disabled={cart.loading || cart.pending || (cart.cart.items.find((line) => line.product_id === product.id)?.quantity ?? 0) >= product.stock}/>,
              )}</div>}
              {(catalog.data.next || catalog.data.previous) && <nav className="pagination" aria-label="Страницы каталога">
                <button className="button secondary" disabled={!catalog.data.previous} onClick={() => change("page", String(Math.max(1, (filters.page ?? 1) - 1)))}>Назад</button>
                <span>Страница {filters.page ?? 1}</span>
                <button className="button secondary" disabled={!catalog.data.next} onClick={() => change("page", String((filters.page ?? 1) + 1))}>Далее</button>
              </nav>}
            </>}
        </div>
      </div>
    </section>
    <AboutBrand/>
  </>
}
