import type { Cart, ProductDetail } from "../api/queries"
import type { components } from "../api/schema"

export const product: ProductDetail = {
  id: 1, category: 1, name: "Палатка Альпина", slug: "alpina", sku: "T-01",
  description: "Удобная палатка для походов", price: "8990.00", old_price: null,
  stock: 6, image: null, season: "summer", weight_kg: "2.40", is_hazardous: false,
  created_at: "2026-12-01T10:00:00Z", rating: 4.5, reviews_count: 7, can_review: false,
}
export const category: components["schemas"]["Category"] = {
  id: 1, parent: null, name: "Палатки", slug: "tents",
}
export const cart: Cart = {
  items: [{
    product_id: product.id, name: product.name, slug: product.slug, image: null, stock: product.stock,
    price: product.price, weight_kg: product.weight_kg, is_hazardous: false, quantity: 1, total: product.price,
  }],
  total: product.price, total_weight_kg: product.weight_kg, has_hazardous: false,
}
export const user: components["schemas"]["Me"] = { id: 1, username: "buyer-test", is_manager: false }

export function reviews(first = 1, last = 5): components["schemas"]["PublicReview"][] {
  return Array.from({ length: last - first + 1 }, (_, index) => ({
    id: first + index, text: `Отзыв номер ${first + index}`, rating: 5, created_at: "2026-12-01T10:00:00Z",
  }))
}
