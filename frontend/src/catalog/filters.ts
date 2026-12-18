import type { CatalogFilters } from "../api/queries"

export const orderings = [
  ["-created_at", "Сначала новые"], ["price", "Цена по возрастанию"], ["-price", "Цена по убыванию"],
  ["-rating", "По рейтингу"], ["weight_kg", "Сначала лёгкие"], ["name", "По названию"],
] as const satisfies readonly [NonNullable<CatalogFilters["ordering"]>, string][]

export function parseFilters(params: URLSearchParams): CatalogFilters {
  const filters: CatalogFilters = {}
  const q = params.get("q")?.trim()
  const category = params.get("category")
  const season = params.get("season")
  const ordering = params.get("ordering")
  if (q) filters.q = q.slice(0, 200)
  if (category) filters.category = category
  if (season === "summer" || season === "winter" || season === "all_season") filters.season = season
  const choice = orderings.find(([key]) => key === ordering)
  if (choice) filters.ordering = choice[0]
  for (const key of ["weight_max", "price_min", "price_max", "page"] as const) {
    const raw = params.get(key)
    if (!raw?.trim()) continue
    const value = Number(raw)
    if (Number.isFinite(value) && (key === "page" ? Number.isInteger(value) && value >= 1 : value >= 0)) {
      filters[key] = value
    }
  }
  for (const key of ["in_stock", "on_sale"] as const) {
    const value = params.get(key)
    if (value === "true" || value === "false") filters[key] = value === "true"
  }
  return filters
}
