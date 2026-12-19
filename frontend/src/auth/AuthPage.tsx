import { useMutation } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link, useNavigate, useSearchParams } from "react-router"
import { api } from "../api/client"
import { fieldError, formError, unwrap } from "../api/errors"
import { FieldMessage } from "../components/Ui"
import { useDocumentTitle } from "../hooks/useDocumentTitle"
import { z } from "../lib/zod"
import { login, safeNext } from "./auth"

const baseSchema = z.object({
  username: z.string().trim().min(1, "Введите имя пользователя.").max(150, "Не более 150 символов."),
  password: z.string().min(1, "Введите пароль.").max(128, "Не более 128 символов."),
})
type Credentials = z.infer<typeof baseSchema>

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const registering = mode === "register"
  useDocumentTitle(registering ? "Регистрация" : "Вход")
  const [params] = useSearchParams()
  const next = safeNext(params.get("next"))
  const navigate = useNavigate()
  const schema = registering ? baseSchema.extend({
    password: z.string().min(8, "Не менее 8 символов.").max(128, "Не более 128 символов."),
  }) : baseSchema
  const { register, handleSubmit, formState: { errors } } = useForm<Credentials>({
    resolver: zodResolver(schema), defaultValues: { username: "", password: "" },
  })
  const mutation = useMutation({
    mutationFn: async (credentials: Credentials) => {
      if (registering) {
        unwrap(await api.POST("/api/auth/register/", { body: credentials }))
      }
      await login(credentials)
    },
    onSuccess: () => { void navigate(next, { replace: true }) },
  })
  const usernameError = errors.username?.message || fieldError(mutation.error, "username")
  const passwordError = errors.password?.message || fieldError(mutation.error, "password")
  const general = formError(mutation.error, ["username", "password"])

  return <section className="surface auth-page">
    <div className="auth-art">
      <img src="/images/auth-art.jpg" alt="" width={1728} height={2304} fetchPriority="high"/>
      <div className="auth-welcome"><h2>Добро пожаловать на Тропу</h2><p>Новые маршруты начинаются здесь.</p></div>
    </div>
    <div className="auth-panel"><form className="form-card auth-form" onSubmit={handleSubmit((value) => mutation.mutate(value))} noValidate>
      <Link to="/" className="back-link">← В каталог</Link>
      <h1>{registering ? "Создать аккаунт" : "Войти в Тропу"}</h1>
      <p className="muted">{registering ? "Сохраняйте корзину, оформляйте заказы и делитесь отзывами." : "Войдите, чтобы открыть свою корзину и заказы."}</p>
      {general && <p className="notice error" role="alert">{general}</p>}
      <label htmlFor="username">Имя пользователя</label>
      <input id="username" autoComplete="username" {...register("username")} aria-invalid={!!usernameError} aria-describedby="username-error"/>
      <FieldMessage id="username-error" error={usernameError}/>
      <label htmlFor="password">Пароль</label>
      <input id="password" type="password" autoComplete={registering ? "new-password" : "current-password"} {...register("password")}
        aria-invalid={!!passwordError} aria-describedby="password-error"/>
      <FieldMessage id="password-error" error={passwordError}/>
      <button type="submit" className="button primary" disabled={mutation.isPending}>{mutation.isPending ? "Подождите…" : registering ? "Зарегистрироваться" : "Войти"}</button>
      <p className="auth-switch">{registering ? "Уже есть аккаунт?" : "Впервые в Тропе?"} <Link to={`${registering ? "/login" : "/register"}?next=${encodeURIComponent(next)}`}>{registering ? "Войти" : "Зарегистрироваться"}</Link></p>
    </form></div>
  </section>
}
