import { Link } from "react-router"

export function Brand({ footer = false }: { footer?: boolean }) {
  return <Link to="/" className={footer ? "brand footer-brand" : "brand"} aria-label="Тропа, главная">
    <img className="brand-mark" src="/images/logo.png" srcSet="/favicon.png 128w, /images/logo.png 2048w"
      sizes="56px" width={56} height={56} alt=""/>
    <span>ТРОПА<small>МАГАЗИН СНАРЯЖЕНИЯ</small></span>
  </Link>
}
