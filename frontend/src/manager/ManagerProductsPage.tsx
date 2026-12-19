import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { api } from "../api/client"
import { ApiError, fieldError, formError, unwrap } from "../api/errors"
import { categoriesQuery, invalidateProducts, type Category } from "../api/queries"
import { sessionStore, useSession } from "../api/session"
import type { components } from "../api/schema"
import { EmptyState, ErrorNotice, FieldMessage, Icon, Loading, NotFound, ProductImage } from "../components/Ui"
import { useDebounce } from "../hooks/useDebounce"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { mediaUrl, money, seasons, weight } from "../lib/format"
import { z } from "../lib/zod"
import { managerKey, managerProductQuery, managerProductsQuery, type ManagerProduct } from "./queries"

export function ManagerProductsPage() {
  useDocumentTitle("Товары · Персонал")
  const { epoch } = useSession()
  const [search, setSearch] = useState("")
  const q = useDebounce(search.trim(), 300)
  const query = useQuery(managerProductsQuery(epoch, q))

  return <section>
    <div className="manager-heading"><div><h1>Управление каталогом</h1><p className="muted">Опубликованные и скрытые товары магазина.</p></div>
      <Link to="/manager/products/new" className="button primary">Добавить товар</Link></div>
    <div className="manager-toolbar">
      <div className="search-box"><Icon name="search"/><input type="search" maxLength={200}
        aria-label="Поиск по каталогу персонала" placeholder="Название, артикул, описание"
        value={search} onChange={(event) => setSearch(event.target.value)}/></div>
      {query.data && <span className="manager-count">Товаров: {query.data.length}</span>}
    </div>
    {query.isPending ? <Loading/> : query.isError ? <ErrorNotice error={query.error} retry={() => { void query.refetch() }}/> :
      query.data.length === 0 ? <EmptyState title="Товары не найдены"/> :
        <table className="surface manager-table manager-products-table" role="table">
          <thead><tr><th scope="col">Товар</th><th scope="col">Цена и вес</th><th scope="col">Остаток</th><th scope="col">Публикация</th><th scope="col">Действия</th></tr></thead>
          <tbody>{query.data.map((product) => <tr key={product.id}>
            <td data-label="Товар"><div className="manager-product-cell"><div className="manager-product-thumb">
              <ProductImage image={product.image} name={product.name}/>
            </div><div><strong>{product.name}</strong><p className="muted">{product.sku}</p>
              {product.is_hazardous && <span className="small-badge">Только самовывоз</span>}</div></div></td>
            <td data-label="Цена и вес"><div><strong>{money(product.price)}</strong>
              {product.old_price && <p className="muted"><del>{money(product.old_price)}</del></p>}
              <p className="muted">{weight(product.weight_kg)} · {seasons[product.season]}</p></div></td>
            <td data-label="Остаток">{product.stock ?? 0} шт.</td>
            <td data-label="Публикация"><div><span className={`status-badge ${product.is_active ? "status-delivered" : "status-cancelled"}`}>
              {product.is_active ? "На витрине" : "Скрыт"}</span></div></td>
            <td data-label="Действия" className="manager-action-cell"><div className="manager-actions">
              <Link className="button secondary" to={`/manager/products/${product.id}/edit`} aria-label={`Редактировать ${product.name}`}>Редактировать</Link>
            </div></td>
          </tr>)}</tbody>
        </table>}
  </section>
}

const decimalPattern = (integerDigits: number) => new RegExp(`^[0-9]{1,${integerDigits}}(?:\\.[0-9]{1,2})?$`)
const normalizeDecimal = (value: string) => value.replace(",", ".")
const positiveDecimal = (digits: number, label: string) => z.string().trim().transform(normalizeDecimal)
  .refine((value) => decimalPattern(digits).test(value) && Number(value) > 0, `${label}: укажите положительное число с точностью до 2 знаков.`)

const productSchema = z.object({
  category: z.number().int().positive("Выберите категорию."),
  name: z.string().trim().min(1, "Введите название.").max(200),
  slug: z.string().trim().min(1, "Введите slug.").max(120).regex(/^[-a-zA-Z0-9_]+$/, "Используйте латинские буквы, цифры, дефис и подчёркивание."),
  sku: z.string().trim().min(1, "Введите артикул.").max(64),
  description: z.string().trim().min(1, "Введите описание."),
  price: positiveDecimal(10, "Цена"),
  old_price: z.string().trim().transform(normalizeDecimal).refine(
    (value) => !value || (decimalPattern(10).test(value) && Number(value) > 0),
    "Укажите положительную старую цену с точностью до 2 знаков.",
  ),
  stock: z.number().int("Укажите целое число.").min(0, "Остаток не может быть отрицательным.").max(2_147_483_647),
  season: z.enum(["summer", "winter", "all_season"]),
  weight_kg: positiveDecimal(6, "Вес"),
  is_hazardous: z.boolean(),
  is_active: z.boolean(),
}).superRefine((values, context) => {
  if (values.old_price && Number(values.old_price) <= Number(values.price)) {
    context.addIssue({ code: "custom", path: ["old_price"], message: "Старая цена должна быть выше текущей." })
  }
})

type ProductValues = z.infer<typeof productSchema>
type ProductRequest = components["schemas"]["ManagerProductRequest"]
const imageField: keyof ProductRequest = "image"

function productFormData(payload: ProductRequest, file: File | null): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && key !== imageField) data.append(key, value === null ? "" : String(value))
  }
  if (file) data.append(imageField, file, file.name)
  return data
}

function defaults(product?: ManagerProduct): ProductValues {
  return {
    category: product?.category ?? 0, name: product?.name ?? "", slug: product?.slug ?? "",
    sku: product?.sku ?? "", description: product?.description ?? "", price: product?.price ?? "",
    old_price: product?.old_price ?? "", stock: product?.stock ?? 0,
    season: product?.season ?? "all_season", weight_kg: product?.weight_kg ?? "",
    is_hazardous: product?.is_hazardous ?? false, is_active: product?.is_active ?? true,
  }
}

function ProductEditor({ product, categories }: { product?: ManagerProduct; categories: Category[] }) {
  const { epoch } = useSession()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | undefined>()
  const [fileError, setFileError] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const { register, handleSubmit, formState: { errors } } = useForm<ProductValues>({
    resolver: zodResolver(productSchema), defaultValues: defaults(product),
  })

  useEffect(() => {
    if (!file) { setPreview(undefined); return }
    const objectUrl = URL.createObjectURL(file)
    setPreview(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  const mutation = useMutation({
    mutationFn: async (values: ProductValues) => {
      const body = { ...values, old_price: values.old_price || null } satisfies ProductRequest
      const bodySerializer = () => productFormData(body, file)
      if (product) return unwrap(await api.PATCH("/api/manager/products/{id}/", {
        params: { path: { id: product.id } }, body, bodySerializer,
      }))
      return unwrap(await api.POST("/api/manager/products/", { body, bodySerializer }))
    },
    onSuccess: (saved) => {
      if (sessionStore.getSnapshot().epoch !== epoch) return
      client.setQueryData(managerProductQuery(epoch, saved.id).queryKey, saved)
      void client.invalidateQueries({ queryKey: [...managerKey(epoch), "products"] })
      void invalidateProducts(client, epoch)
      void navigate("/manager/products", { replace: true })
    },
  })

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null
    setFileError("")
    if (selected && (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size > 5 * 1024 * 1024)) {
      setFile(null)
      setFileError("Выберите PNG, JPEG или WebP не больше 5 МБ.")
      return
    }
    setFile(selected)
  }

  function clearFile() {
    setFile(null)
    setFileError("")
    if (input.current) input.current.value = ""
  }

  const fields = ["category", "name", "slug", "sku", "description", "price", "old_price", "stock", "season",
    "weight_kg", "is_hazardous", "is_active", "image"] as const
  const message = (name: keyof ProductValues) => errors[name]?.message || fieldError(mutation.error, name)
  const general = formError(mutation.error, fields)
  const imageError = fileError || fieldError(mutation.error, imageField)
  const imageSource = preview ?? mediaUrl(product?.image)

  return <form className="surface form-card manager-product-form" noValidate onSubmit={handleSubmit((values) => {
    if (!fileError) mutation.mutate(values)
  })}>
    {general && <p className="notice error" role="alert">{general}</p>}
    <section className="manager-editor-photo">
      <div className="manager-upload-preview">
        {imageSource ? <img src={imageSource} alt={preview ? "Предпросмотр выбранного фото" : "Текущее фото товара"}/> :
          <div className="image-placeholder"><Icon name="mountain" size={48}/><span>Фото товара</span></div>}
      </div>
      <div className="manager-upload-fields">
        <h2>Фотография</h2><label htmlFor="product-image">Выбрать фото</label>
        <input id="product-image" type="file" accept="image/png,image/jpeg,image/webp" ref={input}
          onChange={chooseFile} disabled={mutation.isPending} aria-describedby="product-image-error" aria-invalid={!!imageError}/>
        <p className="muted">PNG, JPEG или WebP до 5 МБ.</p>
        <FieldMessage id="product-image-error" error={imageError}/>
        {(file || fileError) && <button type="button" className="text-button" onClick={clearFile}
          disabled={mutation.isPending}>Убрать выбранное фото</button>}
      </div>
    </section>
    <h2>Основная информация</h2>
    <div className="manager-form-grid">
      <div className="manager-field manager-span-two"><label htmlFor="category">Категория</label>
        <select id="category" {...register("category", { valueAsNumber: true })} aria-invalid={!!message("category")} aria-describedby="category-error">
          <option value={0}>Выберите категорию</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select><FieldMessage id="category-error" error={message("category")}/></div>
      <div className="manager-field manager-span-two"><label htmlFor="name">Название</label><input id="name" {...register("name")}
        aria-invalid={!!message("name")} aria-describedby="name-error"/><FieldMessage id="name-error" error={message("name")}/></div>
      <div className="manager-field"><label htmlFor="slug">Slug</label><input id="slug" {...register("slug")}
        aria-invalid={!!message("slug")} aria-describedby="slug-error"/><FieldMessage id="slug-error" error={message("slug")}/></div>
      <div className="manager-field"><label htmlFor="sku">Артикул</label><input id="sku" {...register("sku")}
        aria-invalid={!!message("sku")} aria-describedby="sku-error"/><FieldMessage id="sku-error" error={message("sku")}/></div>
      <div className="manager-field manager-span-two"><label htmlFor="description">Описание</label><textarea id="description" rows={4} {...register("description")}
        aria-invalid={!!message("description")} aria-describedby="description-error"/><FieldMessage id="description-error" error={message("description")}/></div>
      <div className="manager-field"><label htmlFor="price">Цена, ₽</label><input id="price" inputMode="decimal" {...register("price")}
        aria-invalid={!!message("price")} aria-describedby="price-error"/><FieldMessage id="price-error" error={message("price")}/></div>
      <div className="manager-field"><label htmlFor="old_price">Старая цена, ₽</label><input id="old_price" inputMode="decimal" {...register("old_price")}
        aria-invalid={!!message("old_price")} aria-describedby="old_price-error"/><FieldMessage id="old_price-error" error={message("old_price")}/></div>
      <div className="manager-field"><label htmlFor="stock">Остаток, шт.</label><input id="stock" type="number" min="0" step="1" {...register("stock", { valueAsNumber: true })}
        aria-invalid={!!message("stock")} aria-describedby="stock-error"/><FieldMessage id="stock-error" error={message("stock")}/></div>
      <div className="manager-field"><label htmlFor="weight_kg">Вес, кг</label><input id="weight_kg" inputMode="decimal" {...register("weight_kg")}
        aria-invalid={!!message("weight_kg")} aria-describedby="weight_kg-error"/><FieldMessage id="weight_kg-error" error={message("weight_kg")}/></div>
      <div className="manager-field manager-span-two"><label htmlFor="season">Сезон</label><select id="season" {...register("season")}
        aria-invalid={!!message("season")} aria-describedby="season-error">{Object.entries(seasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <FieldMessage id="season-error" error={message("season")}/></div>
      <div className="manager-field"><label className="manager-check"><input type="checkbox" {...register("is_hazardous")} aria-describedby="is_hazardous-error"/> Опасный груз (самовывоз)</label>
        <FieldMessage id="is_hazardous-error" error={message("is_hazardous")}/></div>
      <div className="manager-field"><label className="manager-check"><input type="checkbox" {...register("is_active")} aria-describedby="is_active-error"/> Опубликовать на витрине</label>
        <FieldMessage id="is_active-error" error={message("is_active")}/></div>
    </div>
    <div className="manager-form-actions">
      <Link className="button secondary" to="/manager/products">Отмена</Link>
      <button className="button primary" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Сохраняем…" : "Сохранить товар"}</button>
    </div>
  </form>
}

export function ManagerProductFormPage() {
  const { productId } = useParams()
  const editing = productId !== undefined
  const id = Number(productId)
  const valid = Number.isSafeInteger(id) && id > 0
  const { epoch } = useSession()
  const productQuery = useQuery({ ...managerProductQuery(epoch, id), enabled: editing && valid })
  const categories = useQuery(categoriesQuery())
  useDocumentTitle(editing ? "Редактирование товара · Персонал" : "Добавить товар · Персонал")

  if (editing && !valid) return <NotFound/>
  if (editing && productQuery.isPending || categories.isPending) return <Loading/>
  if (editing && productQuery.isError) return productQuery.error instanceof ApiError && productQuery.error.status === 404 ? <NotFound/> :
    <ErrorNotice error={productQuery.error} retry={() => { void productQuery.refetch() }}/>
  if (categories.isError) return <ErrorNotice error={categories.error} retry={() => { void categories.refetch() }}/>
  return <section><div className="page-heading">
    <Link to="/manager/products" className="back-link">← Управление каталогом</Link>
    <h1>{editing ? "Редактирование товара" : "Добавить товар"}</h1>
  </div>
    <ProductEditor key={productQuery.data?.id ?? "new"} product={editing ? productQuery.data : undefined} categories={categories.data}/>
  </section>
}
