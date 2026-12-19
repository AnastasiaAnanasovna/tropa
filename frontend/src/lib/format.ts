import type { components } from "../api/schema"

export const money = (value: string | number) => new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "RUB", maximumFractionDigits: 2, minimumFractionDigits: 0,
}).format(Number(value))

export const weight = (value: string | number) => `${new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 2,
}).format(Number(value))} кг`

export const date = (value: string) => new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium", timeStyle: "short",
}).format(new Date(value))

export const seasons: Record<components["schemas"]["SeasonEnum"], string> = {
  summer: "Лето", winter: "Зима", all_season: "Всесезон",
}
export const statuses: Record<components["schemas"]["OrderStatusEnum"], string> = {
  new: "Новый", confirmed: "Подтверждён", shipped: "Отправлен", delivered: "Доставлен", cancelled: "Отменён",
}

// Media belongs to the storefront origin, even when Django generates an absolute URL.
export function mediaUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value, window.location.origin)
    return url.pathname.startsWith("/media/") ? url.pathname : undefined
  } catch { return undefined }
}
