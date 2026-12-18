export class ApiError extends Error {
  constructor(public status: number, public details: unknown) {
    super(status >= 500 ? "Сервис временно недоступен. Повторите попытку."
      : status === 401 ? "Войдите в аккаунт, чтобы продолжить."
      : status === 404 ? "Страница или данные не найдены."
      : "Проверьте введённые данные.")
    this.name = "ApiError"
  }
}

export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (!result.response.ok || result.data === undefined) {
    throw new ApiError(result.response.status, result.error)
  }
  return result.data
}

function messages(value: unknown): string[] {
  if (typeof value === "string") return [value]
  if (Array.isArray(value)) return value.flatMap(messages)
  if (value && typeof value === "object") return Object.values(value).flatMap(messages)
  return []
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status >= 500) return error.message
    return messages(error.details).join(" ") || error.message
  }
  return "Не удалось выполнить запрос. Проверьте соединение и повторите попытку."
}

export function fieldError(error: unknown, name: string): string {
  if (!(error instanceof ApiError) || !error.details || typeof error.details !== "object") return ""
  return messages(Object.entries(error.details).find(([key]) => key === name)?.[1]).join(" ")
}

export function formError(error: unknown, fields: readonly string[]): string {
  if (error instanceof ApiError && error.status >= 500) return error.message
  if (error instanceof ApiError && error.details && typeof error.details === "object"
    && !Array.isArray(error.details)) {
    const unknown = Object.entries(error.details).filter(([key]) => !fields.includes(key))
    return unknown.flatMap(([, value]) => messages(value)).join(" ")
      || (Object.keys(error.details).some((key) => fields.includes(key)) ? "" : error.message)
  }
  return error ? errorText(error) : ""
}
